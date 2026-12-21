import { actions } from "../actions.ts";
import { DeepMergeMaxDepthError } from "../errors.ts";
import type {
  DeepMergeArraysDefaultHKT,
  DeepMergeBuiltInMetaData,
  DeepMergeFunctionsURIs,
  DeepMergeIntoUtils,
  DeepMergeMergeInfo,
  DeepMergeMetaData,
  DeepMergeSetsDefaultHKT,
  DeepMergeUtils,
  DeepMergeValueReference,
  MetaDataUpdater,
} from "../types/index.ts";
import { DEFAULT_MAX_DEPTH, getMetaDataHierarchy } from "../utils.ts";

/**
 * Returns an empty container of the same outward type as `value`. Used when
 * `deepmergeInto` recurses through a property the target does not have, so
 * the recursion has a place to write its result without aliasing any source's
 * nested array/set/map.
 *
 * @param value - A representative value (the kind to copy structurally).
 * @returns A fresh `Array` / `Set` / `Map` / `Record` (`{}` for any other
 * object), or `value` itself for non-objects.
 */
export function emptyLike(value: unknown): unknown {
  if (Array.isArray(value)) {
    return [];
  }
  if (value instanceof Set) {
    return new Set();
  }
  if (value instanceof Map) {
    return new Map();
  }
  if (typeof value === "object" && value !== null) {
    return {};
  }
  return value;
}

/**
 * Update the built-in meta data from the previous hierarchy.
 *
 * @param prevHierarchy - The hierarchy of the previous meta data, if any.
 * @param mergeInfo - Meta information about the current merge state.
 * @returns The updated meta data.
 */
function updateHierarchyMeta(
  prevHierarchy: ReadonlyArray<DeepMergeMergeInfo> | undefined,
  mergeInfo: Readonly<Partial<DeepMergeMergeInfo>>,
): DeepMergeBuiltInMetaData {
  // Partial merge info (e.g. from user code calling `utils.metaDataUpdater`)
  // describes no new level: keep the hierarchy (never a fabricated one, or the
  // depth limit could be defeated) and leave custom fields to the custom updater.
  if (mergeInfo.parents === undefined) {
    return {
      key: mergeInfo.key,
      values: mergeInfo.values ?? [],
      result: mergeInfo.result,
      hierarchy: prevHierarchy ?? [],
    };
  }

  const ancestor: DeepMergeMergeInfo = {
    key: mergeInfo.key,
    parents: mergeInfo.parents,
    values: mergeInfo.values ?? [],
    result: mergeInfo.result,
  };
  return {
    ...ancestor,
    hierarchy: prevHierarchy === undefined ? [ancestor] : [...prevHierarchy, ancestor],
  };
}

/**
 * The default function to update meta data.
 *
 * It builds and updates the hierarchy tree.
 *
 * @param previousMeta - The previous meta data.
 * @param mergeInfo - Meta information about the current merge state.
 * @returns The updated meta data.
 */
export function defaultMetaDataUpdater(
  previousMeta: DeepMergeBuiltInMetaData | undefined,
  mergeInfo: Readonly<Partial<DeepMergeMergeInfo>>,
): DeepMergeBuiltInMetaData {
  return updateHierarchyMeta(getMetaDataHierarchy(previousMeta), mergeInfo);
}

/**
 * Compose a custom meta data updater with the default one.
 *
 * The built-in fields (including `hierarchy`) are computed first and then
 * overlaid on the custom updater's result. This keeps cycle detection and
 * depth limits working even when the custom updater discards meta data.
 *
 * @param customUpdater - The custom updater, if one was provided.
 * @returns The meta data updater to use.
 */
export function composeMetaDataUpdater<M extends DeepMergeMetaData, MI extends DeepMergeMergeInfo>(
  customUpdater: MetaDataUpdater<M, MI> | undefined,
): MetaDataUpdater<M, MI> {
  const defaultUpdater = defaultMetaDataUpdater as MetaDataUpdater<DeepMergeBuiltInMetaData, MI>;

  if (typeof customUpdater !== "function") {
    return defaultUpdater as MetaDataUpdater<M, MI>;
  }

  return (previousMeta, mergeInfo) => {
    // Compute the authoritative built-in meta data before the custom updater
    // runs: it may mutate `previousMeta` or `mergeInfo`, and the depth guard
    // must not depend on that.
    const prevHierarchy = getMetaDataHierarchy(previousMeta);
    const builtIn = updateHierarchyMeta(prevHierarchy, mergeInfo);
    const prevHierarchyLength = prevHierarchy?.length;
    const customResult = customUpdater(previousMeta, mergeInfo);
    // O(1) tamper check instead of an O(depth) defensive copy per step: the
    // live hierarchy is shared with later siblings, so a mutation must be
    // reported rather than silently weaken the depth guard.
    const nextHierarchy = getMetaDataHierarchy(previousMeta);
    if (nextHierarchy !== prevHierarchy || nextHierarchy?.length !== prevHierarchyLength) {
      throw new TypeError("A custom metaDataUpdater must not mutate the meta data it receives.");
    }
    return {
      ...customResult,
      ...builtIn,
    };
  };
}

/**
 * The default function to update meta data in fast mode.
 *
 * It doesn't track any meta data.
 *
 * @param previousMeta - The previous meta data.
 * @param mergeInfo - Meta information about the current merge state.
 * @returns The updated meta data (undefined).
 */
export function defaultMetaDataUpdaterFast(previousMeta: undefined, mergeInfo: DeepMergeMergeInfo): undefined {
  return undefined;
}

/**
 * The default function to filter values.
 *
 * It filters out undefined values.
 *
 * @param values - The values to filter.
 * @param meta - The meta data.
 * @returns The filtered values.
 */
export function defaultFilterValues<Ts extends ReadonlyArray<unknown>, M>(
  values: Ts,
  meta: M | undefined,
): ReadonlyArray<unknown> {
  // Fast path: avoid allocating a new array when no undefined values exist.
  return values.includes(undefined) ? values.filter((value) => value !== undefined) : values;
}

/**
 * Check if the custom merge result should fall back to the default merge function.
 *
 * @param utils - The utils.
 * @param fallback - The name of the fallback merge function.
 * @param result - The result of the custom merge function.
 * @returns Whether to use the default merge function.
 */
export function shouldFallbackToDefault<M extends DeepMergeMetaData, MI extends DeepMergeMergeInfo>(
  utils: DeepMergeUtils<M, MI>,
  fallback: keyof DeepMergeUtils<M, MI>["mergeFunctions"],
  result: unknown,
): boolean {
  return (
    result === actions.defaultMerge ||
    (utils.useImplicitDefaultMerging &&
      result === undefined &&
      utils.mergeFunctions[fallback] !== utils.defaultMergeFunctions[fallback])
  );
}

/**
 * Get the configured cap handler, or throw when there is none.
 *
 * @param utils - The merge utils.
 * @param utils.onMaxDepth - The configured cap handler, if any.
 * @param utils.maxDepth - The configured maximum depth.
 * @returns The `onMaxDepth` handler.
 * @throws {DeepMergeMaxDepthError} When no `onMaxDepth` handler is configured.
 */
function resolveMaxDepthHandler<H>(utils: { readonly onMaxDepth: H | undefined; readonly maxDepth: number }): H {
  if (utils.onMaxDepth === undefined) {
    throw new DeepMergeMaxDepthError(utils.maxDepth);
  }
  return utils.onMaxDepth;
}

/**
 * Merge values when the maximum depth has been reached.
 *
 * @param values - The values that were not merged deeply.
 * @param utils - The merge utils.
 * @param meta - The meta data.
 * @returns The replacement value.
 * @throws {DeepMergeMaxDepthError} When no `onMaxDepth` handler is configured.
 */
export function mergeAtMaxDepth<
  U extends DeepMergeUtils<M, MI>,
  M extends DeepMergeMetaData,
  MI extends DeepMergeMergeInfo = DeepMergeMergeInfo,
>(values: ReadonlyArray<unknown>, utils: U, meta: M | undefined): unknown {
  const onMaxDepth = resolveMaxDepthHandler(utils);

  const result = onMaxDepth(values, utils, meta);
  const shouldFallback = result === actions.defaultMerge || (utils.useImplicitDefaultMerging && result === undefined);
  // `skip` must not drop data at the cap; callers rely on this normalization.
  return shouldFallback || result === actions.skip ? utils.defaultMergeFunctions.mergeOthers(values) : result;
}

/**
 * Whether a cap result requests the default merge.
 *
 * @param action - The value returned by the cap handler.
 * @param mut_target - The target written by the cap handler.
 * @returns Whether the default merge should run.
 */
export function isDefaultMergeSignal(action: unknown, mut_target: DeepMergeValueReference<unknown>): boolean {
  return action === actions.defaultMerge || mut_target.value === actions.defaultMerge;
}

/**
 * Merge values into a target when the maximum depth has been reached.
 *
 * @param mut_target - The target to write the replacement value to.
 * @param values - The values that were not merged deeply.
 * @param utils - The merge utils.
 * @param meta - The meta data.
 * @throws {DeepMergeMaxDepthError} When no `onMaxDepth` handler is configured.
 */
export function mergeAtMaxDepthInto<
  U extends DeepMergeIntoUtils<M, MI>,
  M extends DeepMergeMetaData,
  MI extends DeepMergeMergeInfo = DeepMergeMergeInfo,
>(mut_target: DeepMergeValueReference<unknown>, values: ReadonlyArray<unknown>, utils: U, meta: M | undefined): void {
  const onMaxDepth = resolveMaxDepthHandler(utils);

  const action = onMaxDepth(mut_target, values, utils, meta);
  if (isDefaultMergeSignal(action, mut_target)) {
    utils.defaultMergeFunctions.mergeOthers(mut_target, values);
  }
}

/**
 * Validate the hierarchy of root meta data once, before merging.
 *
 * The per-level hierarchy walk trusts its entries, so a malformed root
 * hierarchy must fail here instead of silently weakening the depth guard.
 *
 * @param rootMetaData - The root meta data.
 * @throws {TypeError} When the hierarchy is malformed.
 */
export function validateRootHierarchy(rootMetaData: unknown): void {
  const hierarchy = (rootMetaData as { hierarchy?: unknown } | undefined)?.hierarchy;
  if (hierarchy === undefined) {
    return;
  }
  if (!Array.isArray(hierarchy)) {
    throw new TypeError("rootMetaData.hierarchy must be an array of entries that each have a parents array.");
  }
  // Index rather than `some`/`every`: they skip holes in sparse arrays.
  for (const element of hierarchy) {
    const entry = element as { parents?: unknown } | undefined;
    if (!Array.isArray(entry?.parents)) {
      throw new TypeError("rootMetaData.hierarchy must be an array of entries that each have a parents array.");
    }
  }
}

/**
 * Resolve the depth-related options.
 *
 * @param options - The options the user specified.
 * @param options.maxDepth - The configured maximum merge depth, if any.
 * @param options.onMaxDepth - The configured cap handler, if any.
 * @returns The resolved maximum depth and cap handler.
 */
export function resolveMaxDepthOptions<H>(options: {
  readonly maxDepth?: number | undefined;
  readonly onMaxDepth?: H | undefined;
}): { maxDepth: number; onMaxDepth: H | undefined } {
  return {
    // NaN and negative values fall back to the default; Infinity is kept to disable the cap.
    maxDepth: typeof options.maxDepth === "number" && options.maxDepth >= 0 ? options.maxDepth : DEFAULT_MAX_DEPTH,
    onMaxDepth: typeof options.onMaxDepth === "function" ? options.onMaxDepth : undefined,
  };
}

/**
 * Resolve custom merge functions from user options.
 *
 * @param options - The options passed by the user.
 * @param defaultMergeFunctions - The default merge functions.
 * @returns The resolved merge functions.
 */
export function resolveCustomMergeFunctions<Fns extends { mergeOthers: unknown } & Record<PropertyKey, unknown>>(
  options: Record<PropertyKey, unknown>,
  defaultMergeFunctions: Fns,
): Fns {
  return {
    ...defaultMergeFunctions,
    ...Object.fromEntries(
      Object.entries(options)
        .filter(([key]) => Object.hasOwn(defaultMergeFunctions, key))
        .map(([key, option]) =>
          option === false
            ? [key, defaultMergeFunctions.mergeOthers]
            : typeof option === "function"
              ? [key, option]
              : [key, defaultMergeFunctions[key]],
        ),
    ),
  };
}

/**
 * The default strategy to merge arrays.
 *
 * @param values - The arrays.
 * @param utils - The utils.
 * @param meta - The meta data.
 * @returns The merged array.
 */
export function mergeArrays<
  Ts extends ReadonlyArray<ReadonlyArray<unknown>>,
  U extends DeepMergeUtils<M, MI>,
  Fs extends DeepMergeFunctionsURIs,
  M extends DeepMergeMetaData,
  MI extends DeepMergeMergeInfo = DeepMergeMergeInfo,
>(values: Ts, utils?: U, meta?: M): DeepMergeArraysDefaultHKT<Ts, Fs, M> {
  return values.flat() as DeepMergeArraysDefaultHKT<Ts, Fs, M>;
}

/**
 * The default strategy to merge sets.
 *
 * @param values - The sets.
 * @param utils - The utils.
 * @param meta - The meta data.
 * @returns The merged set.
 */
export function mergeSets<
  Ts extends ReadonlyArray<Readonly<ReadonlySet<unknown>>>,
  U extends DeepMergeUtils<M, MI>,
  // eslint-disable-next-line ts/no-unused-vars
  Fs extends DeepMergeFunctionsURIs,
  M extends DeepMergeMetaData,
  MI extends DeepMergeMergeInfo = DeepMergeMergeInfo,
>(values: Ts, utils?: U, meta?: M): DeepMergeSetsDefaultHKT<Ts> {
  const result = new Set<unknown>();
  for (const set of values) {
    for (const element of set) {
      result.add(element);
    }
  }
  return result as DeepMergeSetsDefaultHKT<Ts>;
}

/**
 * The default strategy to merge other things.
 *
 * @param values - The other things.
 * @param utils - The utils.
 * @param meta - The meta data.
 * @returns The merged value.
 */
export function mergeOthers<
  Ts extends ReadonlyArray<unknown>,
  U extends DeepMergeUtils<M, MI>,
  // eslint-disable-next-line ts/no-unused-vars
  Fs extends DeepMergeFunctionsURIs,
  M extends DeepMergeMetaData,
  MI extends DeepMergeMergeInfo = DeepMergeMergeInfo,
>(values: Ts, utils?: U, meta?: M): unknown {
  return values.at(-1);
}

/**
 * The default strategy to merge arrays into a target array.
 *
 * @param mut_target - The target to merge into.
 * @param values - The arrays (including the target's value if there is one).
 */
export function mergeArraysInto<Ts extends ReadonlyArray<ReadonlyArray<unknown>>>(
  mut_target: DeepMergeValueReference<unknown[]>,
  values: Ts,
): void {
  // Build the merged array.
  const result: unknown[] = [];
  for (const value of values) {
    const arr = value;
    for (const element of arr) {
      result.push(element);
    }
  }
  // Mutate the target container in place. At the top level this preserves
  // the user's target reference; in the recursion `mut_target.value` is
  // either the user's target's nested array (so the same in-place semantic
  // applies) or a clone we made ourselves, so the source can never be
  // touched through this assignment.
  const target = mut_target.value;
  target.length = result.length;
  // eslint-disable-next-line unicorn/no-for-loop -- Index assignment avoids push overhead on large arrays.
  for (let mut_index = 0; mut_index < result.length; mut_index++) {
    target[mut_index] = result[mut_index];
  }
}

/**
 * The default strategy to merge sets into a target set.
 *
 * @param mut_target - The target to merge into.
 * @param values - The sets (including the target's value if there is one).
 */
export function mergeSetsInto<Ts extends ReadonlyArray<Readonly<ReadonlySet<unknown>>>>(
  mut_target: DeepMergeValueReference<Set<unknown>>,
  values: Ts,
): void {
  // Build the merged set.
  const result = new Set<unknown>();
  for (const value_ of values) {
    for (const value of value_) {
      result.add(value);
    }
  }
  // Mutate the target set in place. See `mergeArraysInto` for the rationale
  // about why this is safe at recursion (the recursion only runs against
  // the target's nested container or a clone we made, never a source).
  const target = mut_target.value;
  target.clear();
  for (const value of result) {
    target.add(value);
  }
}

/**
 * The default strategy to merge other things into a target.
 *
 * @param mut_target - The target to merge into.
 * @param values - The other things.
 */
export function mergeOthersInto<Ts extends ReadonlyArray<unknown>>(
  mut_target: DeepMergeValueReference<unknown>,
  values: Ts,
): void {
  // Idempotent for non-containers: assigning the leaf value mutates only
  // the wrapper's `.value` slot (a property on our own object), so this is
  // safe at recursion regardless of where the wrapper originated.
  mut_target.value = values.at(-1);
}
