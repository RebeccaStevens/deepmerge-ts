import { actionsInto as actions } from "./actions.ts";
import {
  composeMetaDataUpdater,
  defaultFilterValues,
  mergeAtMaxDepthInto,
  resolveCustomMergeFunctions,
} from "./defaults/general.ts";
import { type MergeFunctions, mergeIntoFunctions as defaultMergeIntoFunctions } from "./defaults/into.ts";
import type {
  DeepMergeBuiltInMetaData,
  DeepMergeFunctionsDefaultURIs,
  DeepMergeHKT,
  DeepMergeIntoOptions,
  DeepMergeIntoUtils,
  DeepMergeMergeInfo,
  DeepMergeMetaData,
  DeepMergeValueReference,
} from "./types/index.ts";
import type { SimplifyObject } from "./types/utils.ts";
import {
  DEFAULT_MAX_DEPTH,
  ObjectType,
  getCyclicReferenceDepth,
  getKeysOfObject,
  getMetaDataHierarchy,
  getMetaDataNestedDepth,
  getObjectType,
} from "./utils.ts";

const defaultDeepmergeInto = /* #__PURE__ */ deepmergeIntoCustom();

/**
 * Deeply merge objects into a target.
 *
 * @param target - This object will be mutated with the merge result.
 * @param objects - The objects to merge into the target.
 */
export function deepmergeInto<T extends object>(target: T, ...objects: ReadonlyArray<T>): void;

/**
 * Deeply merge objects into a target.
 *
 * @param target - This object will be mutated with the merge result.
 * @param objects - The objects to merge into the target.
 */
export function deepmergeInto<Target extends object, Ts extends ReadonlyArray<unknown>>(
  target: Target,
  ...objects: Ts
): asserts target is SimplifyObject<
  Target & DeepMergeHKT<[Target, ...Ts], DeepMergeFunctionsDefaultURIs, DeepMergeBuiltInMetaData>
>;

export function deepmergeInto<Target extends object, Ts extends ReadonlyArray<unknown>>(
  target: Target,
  ...objects: Ts
): asserts target is SimplifyObject<
  Target & DeepMergeHKT<[Target, ...Ts], DeepMergeFunctionsDefaultURIs, DeepMergeBuiltInMetaData>
> {
  return void defaultDeepmergeInto(target, ...objects);
}

/**
 * Used by the default `deepmergeInto` function.
 *
 * @internal
 * @returns A customized deepmergeInto function.
 */
export function deepmergeIntoCustom(): <Target extends object, Ts extends ReadonlyArray<unknown>>(
  target: Target,
  ...objects: Ts
) => void;

/**
 * Deeply merge two or more objects using the given options.
 *
 * @param options - The options on how to customize the merge function.
 * @returns A customized deepmergeInto function.
 */
export function deepmergeIntoCustom<BaseTs = unknown>(
  options: DeepMergeIntoOptions<DeepMergeBuiltInMetaData, DeepMergeMergeInfo>,
): <Target extends object, Ts extends ReadonlyArray<BaseTs>>(target: Target, ...objects: Ts) => void;

/**
 * Deeply merge two or more objects into a target using the given options and meta data.
 *
 * @param options - The options on how to customize the merge function.
 * @param rootMetaData - The meta data passed to the root items being merged.
 * @returns A customized deepmergeInto function.
 * @example
 * ```ts
 * import { deepmergeIntoCustom } from "deepmerge-ts";
 *
 * // Merge arrays by union instead of by concatenation.
 * const mergeInto = deepmergeIntoCustom({
 *   mergeArrays: (target, values) => {
 *     const set = new Set(target.value);
 *     for (const arr of values.slice(1)) {
 *       for (const item of arr) {
 *         set.add(item);
 *       }
 *     }
 *     target.value = [...set];
 *   },
 * });
 *
 * const target = { tags: ["a"] };
 * mergeInto(target, { tags: ["a", "b"] });
 * // => { tags: ["a", "b"] }
 * ```
 */
export function deepmergeIntoCustom<
  BaseTs = unknown,
  MetaData extends DeepMergeMetaData = DeepMergeBuiltInMetaData,
  MetaMetaData extends DeepMergeMergeInfo = DeepMergeMergeInfo,
>(
  options: DeepMergeIntoOptions<MetaData, MetaMetaData>,
  rootMetaData?: MetaData,
): <Target extends object, Ts extends ReadonlyArray<BaseTs>>(target: Target, ...objects: Ts) => void;

export function deepmergeIntoCustom<
  BaseTs,
  MetaData extends DeepMergeMetaData,
  MetaMetaData extends DeepMergeMergeInfo,
>(
  options: DeepMergeIntoOptions<MetaData, MetaMetaData> = {},
  rootMetaData?: MetaData,
): <Target extends object, Ts extends ReadonlyArray<BaseTs>>(target: Target, ...objects: Ts) => void {
  const utils: DeepMergeIntoUtils<MetaData, MetaMetaData> = getUtils(options, customizedDeepmergeInto);

  /**
   * The customized deepmergeInto function.
   *
   * @param target - The target object to merge into.
   * @param objects - The objects to merge into the target.
   */
  function customizedDeepmergeInto<Target extends object, Ts extends ReadonlyArray<unknown>>(
    target: Target,
    ...objects: Ts
  ): void {
    const root: DeepMergeValueReference<unknown> = { value: target };
    mergeUnknownsInto<ReadonlyArray<unknown>, typeof utils, MetaData, MetaMetaData>(
      root,
      [target, ...objects],
      utils,
      rootMetaData,
    );

    // A merge step (e.g. the max-depth cap) can replace the root wrapper's
    // value instead of mutating the target. Write that result back so the
    // caller's target reflects it, like the nested references already do.
    applyRootResult(target, root.value);
  }

  return customizedDeepmergeInto;
}

/**
 * Write a replaced root merge result back into the caller's target object.
 *
 * The target keeps its identity, but its contents become the result's
 * contents: arrays, maps and sets are refilled in place and record keys that
 * the result does not have are removed.
 *
 * @param target - The caller's target object.
 * @param result - The root merge result.
 */
function applyRootResult(target: object, result: unknown): void {
  if (result === target || typeof result !== "object" || result === null) {
    return;
  }

  // The target keeps its identity, so its container kind cannot change.
  // A different kind leaves it untouched, matching the non-capped behavior
  // for mismatched types at the root.
  const type = getObjectType(target);
  if (type !== getObjectType(result)) {
    return;
  }

  switch (type) {
    case ObjectType.ARRAY: {
      const mut_target = target as unknown[];
      // Avoid spreading: the result can be arbitrarily large.
      mut_target.length = 0;
      for (const value of result as ReadonlyArray<unknown>) {
        mut_target.push(value);
      }
      return;
    }

    case ObjectType.MAP: {
      const mut_target = target as Map<unknown, unknown>;
      mut_target.clear();
      for (const [key, value] of result as ReadonlyMap<unknown, unknown>) {
        mut_target.set(key, value);
      }
      return;
    }

    case ObjectType.SET: {
      const mut_target = target as Set<unknown>;
      mut_target.clear();
      for (const value of result as ReadonlySet<unknown>) {
        mut_target.add(value);
      }
      return;
    }

    case ObjectType.RECORD: {
      const record = result as Record<PropertyKey, unknown>;
      const mut_target = target as Record<PropertyKey, unknown>;
      // Remove every own key first so the target also takes the result's
      // property order, not just its values.
      for (const key of getKeysOfObject(target)) {
        Reflect.deleteProperty(mut_target, key);
      }
      for (const key of getKeysOfObject(record)) {
        if (key === "__proto__") {
          Object.defineProperty(target, key, {
            value: record[key],
            configurable: true,
            enumerable: true,
            writable: true,
          });
        } else {
          mut_target[key] = record[key];
        }
      }
      break;
    }

    default:
    // OTHER (Date, class instances, ...): there is no meaningful in-place
    // replacement, so the target is left unchanged.
  }
}

/**
 * Get the utils that are available to the merge functions.
 *
 * @param options - The options the user specified.
 * @param customizedDeepmergeInto - The customized deepmergeInto function.
 * @returns The merge into utils.
 */
function getUtils<M extends DeepMergeMetaData, MI extends DeepMergeMergeInfo = DeepMergeMergeInfo>(
  options: DeepMergeIntoOptions<M, MI>,
  customizedDeepmergeInto: DeepMergeIntoUtils<M, MI>["deepmergeInto"],
): DeepMergeIntoUtils<M, MI> {
  const defaultMergeFns = defaultMergeIntoFunctions as MergeFunctions<M, MI>;

  return {
    defaultMergeFunctions: defaultMergeFns,
    mergeFunctions: resolveCustomMergeFunctions(options, defaultMergeFns),
    metaDataUpdater: composeMetaDataUpdater<M, MI>(options.metaDataUpdater),
    deepmergeInto: customizedDeepmergeInto,
    filterValues:
      options.filterValues === false
        ? undefined
        : typeof options.filterValues === "function"
          ? options.filterValues
          : defaultFilterValues,
    maxDepth:
      typeof options.maxDepth === "number" && !Number.isNaN(options.maxDepth) && options.maxDepth >= 0
        ? options.maxDepth
        : DEFAULT_MAX_DEPTH,
    ...(typeof options.onMaxDepth === "function" ? { onMaxDepth: options.onMaxDepth } : {}),
    actions,
  };
}

/**
 * Whether all values share one merge kind (leaves included).
 *
 * @param values - The values.
 * @returns Whether they are all the same kind.
 */
function isSameValueKind(values: ReadonlyArray<unknown>): boolean {
  const first = getObjectType(values[0]);
  if (first === ObjectType.NOT || first === ObjectType.OTHER) {
    return true;
  }
  return values.every((value) => getObjectType(value) === first);
}

/**
 * Merge unknown things into a target.
 *
 * @param mut_target - The target to merge into.
 * @param values - The values.
 * @param utils - The utils.
 * @param meta - The meta data.
 */
export function mergeUnknownsInto<
  Ts extends ReadonlyArray<unknown>,
  U extends DeepMergeIntoUtils<M, MI>,
  M extends DeepMergeMetaData,
  MI extends DeepMergeMergeInfo = DeepMergeMergeInfo,
>(
  mut_target: DeepMergeValueReference<unknown>,
  values: Ts,
  utils: U,
  meta: M | undefined,
  // eslint-disable-next-line ts/no-invalid-void-type
): void | symbol {
  const filteredValues = utils.filterValues?.(values, meta) ?? values;

  if (filteredValues.length === 0) {
    return;
  }
  const hierarchy = getMetaDataHierarchy(meta);
  const nestedDepth = getMetaDataNestedDepth(hierarchy);

  if (utils.maxDepth !== undefined && nestedDepth >= utils.maxDepth) {
    return void mergeAtMaxDepthInto<U, M, MI>(mut_target, filteredValues, utils, meta);
  }

  if (filteredValues.length === 1) {
    if (hierarchy !== undefined) {
      const depth = getCyclicReferenceDepth(filteredValues[0], hierarchy, 0);
      if (depth > 0) {
        mut_target.value =
          hierarchy[hierarchy.length - depth]?.result ?? hierarchy[hierarchy.length - depth]?.parents[0];
        return;
      }
    }
    return void mergeOthersInto<U, M, MI>(mut_target, filteredValues, utils, meta);
  }

  const type = getObjectType(mut_target.value);

  if (type !== ObjectType.NOT && type !== ObjectType.OTHER) {
    if (filteredValues.length === 2) {
      // Fast path: avoid dynamic array allocations and loop overhead for 2 elements.
      if (getObjectType(filteredValues[1]) !== type) {
        // The slot type can differ from the values (a missing target key gets an
        // empty placeholder): only a genuine mismatch between the values is exempt.
        if (isMaxDepthReached(utils.maxDepth, hierarchy) && isSameValueKind(filteredValues)) {
          return void mergeAtMaxDepthInto<U, M, MI>(mut_target, filteredValues, utils, meta);
        }
        return void mergeOthersInto<U, M, MI>(mut_target, filteredValues, utils, meta);
      }
      const d0 = getCyclicReferenceDepth(filteredValues[0], hierarchy, 0);
      const d1 = getCyclicReferenceDepth(filteredValues[1], hierarchy, 1);
      if (d0 !== 0 || d1 !== 0) {
        return void mergeCircularReferencesInto<U, M, MI>(
          mut_target,
          filteredValues as ReadonlyArray<object>,
          utils,
          meta,
        );
      }
    } else {
      // Slow path: 3 or more elements require dynamic array allocations and full iteration.
      // eslint-disable-next-line unicorn/no-new-array -- We know the final length of the array.
      const cyclicDepths = new Array(filteredValues.length);
      cyclicDepths[0] = getCyclicReferenceDepth(filteredValues[0], hierarchy, 0);

      for (let mut_index = 1; mut_index < filteredValues.length; mut_index++) {
        if (getObjectType(filteredValues[mut_index]) !== type) {
          if (isMaxDepthReached(utils.maxDepth, hierarchy) && isSameValueKind(filteredValues)) {
            return void mergeAtMaxDepthInto<U, M, MI>(mut_target, filteredValues, utils, meta);
          }
          return void mergeOthersInto<U, M, MI>(mut_target, filteredValues, utils, meta);
        }

        cyclicDepths[mut_index] = getCyclicReferenceDepth(filteredValues[mut_index], hierarchy, mut_index);
      }

      if (cyclicDepths.some((depth) => depth !== 0)) {
        return void mergeCircularReferencesInto<U, M, MI>(
          mut_target,
          filteredValues as ReadonlyArray<object>,
          utils,
          meta,
        );
      }
    }
  }

  switch (type) {
    case ObjectType.RECORD: {
      return void mergeRecordsInto<U, M, MI>(
        mut_target as DeepMergeValueReference<Record<PropertyKey, unknown>>,
        filteredValues as ReadonlyArray<Readonly<Record<PropertyKey, unknown>>>,
        utils,
        meta,
      );
    }

    case ObjectType.ARRAY: {
      return void mergeArraysInto<U, M, MI>(
        mut_target as DeepMergeValueReference<unknown[]>,
        filteredValues as ReadonlyArray<ReadonlyArray<unknown>>,
        utils,
        meta,
      );
    }

    case ObjectType.SET: {
      return void mergeSetsInto<U, M, MI>(
        mut_target as DeepMergeValueReference<Set<unknown>>,
        filteredValues as ReadonlyArray<Readonly<ReadonlySet<unknown>>>,
        utils,
        meta,
      );
    }

    case ObjectType.MAP: {
      return void mergeMapsInto<U, M, MI>(
        mut_target as DeepMergeValueReference<Map<unknown, unknown>>,
        filteredValues as ReadonlyArray<Readonly<ReadonlyMap<unknown, unknown>>>,
        utils,
        meta,
      );
    }

    default: {
      return void mergeOthersInto<U, M, MI>(mut_target, filteredValues, utils, meta);
    }
  }
}

/**
 * Merge records into a target record.
 *
 * @param mut_target - The target to merge into.
 * @param values - The records.
 * @param utils - The utils.
 * @param meta - The meta data.
 */
function mergeRecordsInto<
  U extends DeepMergeIntoUtils<M, MI>,
  M extends DeepMergeMetaData,
  MI extends DeepMergeMergeInfo = DeepMergeMergeInfo,
>(
  mut_target: DeepMergeValueReference<Record<PropertyKey, unknown>>,
  values: ReadonlyArray<Readonly<Record<PropertyKey, unknown>>>,
  utils: U,
  meta: M | undefined,
) {
  const action = utils.mergeFunctions.mergeRecords(mut_target, values, utils, meta);

  if (action === actions.defaultMerge) {
    utils.defaultMergeFunctions.mergeRecords(mut_target, values, utils, meta);
  }
}

/**
 * Merge arrays into a target array.
 *
 * @param mut_target - The target to merge into.
 * @param values - The arrays.
 * @param utils - The utils.
 * @param meta - The meta data.
 */
function mergeArraysInto<
  U extends DeepMergeIntoUtils<M, MI>,
  M extends DeepMergeMetaData,
  MI extends DeepMergeMergeInfo = DeepMergeMergeInfo,
>(
  mut_target: DeepMergeValueReference<unknown[]>,
  values: ReadonlyArray<ReadonlyArray<unknown>>,
  utils: U,
  meta: M | undefined,
) {
  const action = utils.mergeFunctions.mergeArrays(mut_target, values, utils, meta);

  if (action === actions.defaultMerge) {
    utils.defaultMergeFunctions.mergeArrays(mut_target, values);
  }
}

/**
 * Merge sets into a target set.
 *
 * @param mut_target - The target to merge into.
 * @param values - The sets.
 * @param utils - The utils.
 * @param meta - The meta data.
 */
function mergeSetsInto<
  U extends DeepMergeIntoUtils<M, MI>,
  M extends DeepMergeMetaData,
  MI extends DeepMergeMergeInfo = DeepMergeMergeInfo,
>(
  mut_target: DeepMergeValueReference<Set<unknown>>,
  values: ReadonlyArray<Readonly<ReadonlySet<unknown>>>,
  utils: U,
  meta: M | undefined,
) {
  const action = utils.mergeFunctions.mergeSets(mut_target, values, utils, meta);

  if (action === actions.defaultMerge) {
    utils.defaultMergeFunctions.mergeSets(mut_target, values);
  }
}

/**
 * Merge maps into a target map.
 *
 * @param mut_target - The target to merge into.
 * @param values - The maps.
 * @param utils - The utils.
 * @param meta - The meta data.
 */
function mergeMapsInto<
  U extends DeepMergeIntoUtils<M, MI>,
  M extends DeepMergeMetaData,
  MI extends DeepMergeMergeInfo = DeepMergeMergeInfo,
>(
  mut_target: DeepMergeValueReference<Map<unknown, unknown>>,
  values: ReadonlyArray<Readonly<ReadonlyMap<unknown, unknown>>>,
  utils: U,
  meta: M | undefined,
) {
  const action = utils.mergeFunctions.mergeMaps(mut_target, values, utils, meta);

  if (action === actions.defaultMerge) {
    utils.defaultMergeFunctions.mergeMaps(mut_target, values, utils, meta);
  }
}

/**
 * Merge circular references into a target.
 *
 * @param mut_target - The target to merge into.
 * @param values - The circular references.
 * @param utils - The utils.
 * @param meta - The meta data.
 */
function mergeCircularReferencesInto<
  U extends DeepMergeIntoUtils<M, MI>,
  M extends DeepMergeMetaData,
  MI extends DeepMergeMergeInfo = DeepMergeMergeInfo,
>(mut_target: DeepMergeValueReference<unknown>, values: ReadonlyArray<object>, utils: U, meta: M | undefined) {
  const action = utils.mergeFunctions.mergeCircularReferences(mut_target, values, utils, meta);

  if (action === actions.defaultMerge || mut_target.value === actions.defaultMerge) {
    utils.defaultMergeFunctions.mergeCircularReferences(mut_target, values, utils, meta);
  }
}

/**
 * Merge other things into a target.
 *
 * @param mut_target - The target to merge into.
 * @param values - The other things.
 * @param utils - The utils.
 * @param meta - The meta data.
 */
function mergeOthersInto<
  U extends DeepMergeIntoUtils<M, MI>,
  M extends DeepMergeMetaData,
  MI extends DeepMergeMergeInfo = DeepMergeMergeInfo,
>(mut_target: DeepMergeValueReference<unknown>, values: ReadonlyArray<unknown>, utils: U, meta: M | undefined) {
  const action = utils.mergeFunctions.mergeOthers(mut_target, values, utils, meta);

  if (action === actions.defaultMerge || mut_target.value === actions.defaultMerge) {
    utils.defaultMergeFunctions.mergeOthers(mut_target, values);
  }
}
