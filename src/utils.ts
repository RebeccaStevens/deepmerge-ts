import type { DeepMergeMergeInfo } from "./types/merging.ts";

/**
 * The different types of objects deepmerge-ts support.
 */
export const enum ObjectType {
  NOT,
  RECORD,
  ARRAY,
  SET,
  MAP,
  OTHER,
}

/**
 * Get the type of the given object.
 *
 * @param object - The object to get the type of.
 * @returns The type of the given object.
 */
export function getObjectType(object: unknown): ObjectType {
  if (typeof object !== "object" || object === null) {
    return ObjectType.NOT;
  }

  if (Array.isArray(object)) {
    return ObjectType.ARRAY;
  }

  if (isRecord(object)) {
    return ObjectType.RECORD;
  }

  if (object instanceof Set) {
    return ObjectType.SET;
  }

  if (object instanceof Map) {
    return ObjectType.MAP;
  }

  return ObjectType.OTHER;
}

/**
 * Get the keys of the given objects including symbol keys.
 *
 * Note: Only keys to enumerable properties are returned.
 *
 * @deprecated Use `getKeysOfObjects` instead.
 * @param objects - An array of objects to get the keys of.
 * @returns A set containing all the keys of all the given objects.
 */
export const getKeys = getKeysOfObjects;

/**
 * Get the keys of the given objects including symbol keys.
 *
 * Note: Only keys to enumerable properties are returned.
 *
 * @param objects - An array of objects to get the keys of.
 * @returns A set containing all the keys of all the given objects.
 */
export function getKeysOfObjects(objects: ReadonlyArray<object>): Set<PropertyKey> {
  const keys = new Set<PropertyKey>();

  for (const currentObject of objects) {
    const stringKeys = Object.keys(currentObject);
    for (const stringKey of stringKeys) {
      keys.add(stringKey);
    }
    const symbols = Object.getOwnPropertySymbols(currentObject);
    // Fast path: skip symbol iteration when the object has no own symbols.
    if (symbols.length > 0) {
      for (const symbol of symbols) {
        if (Object.prototype.propertyIsEnumerable.call(currentObject, symbol)) {
          keys.add(symbol);
        }
      }
    }
  }

  return keys;
}

/**
 * Get the keys of the given object.
 *
 * Note: Only keys to enumerable properties are returned.
 *
 * @param object - The object to get the keys of.
 * @returns The keys of the given object.
 */
export function getKeysOfObject(object: object): PropertyKey[] {
  const keys: PropertyKey[] = Object.keys(object);
  for (const symbol of Object.getOwnPropertySymbols(object)) {
    if (Object.prototype.propertyIsEnumerable.call(object, symbol)) {
      keys.push(symbol);
    }
  }
  return keys;
}

/**
 * Does the given object have the given own enumerable property.
 *
 * @param object - The object to test.
 * @param property - The property to test.
 * @returns Whether the object has the own enumerable property.
 */
export function objectHasProperty(object: object, property: PropertyKey): boolean {
  return typeof object === "object" && Object.prototype.propertyIsEnumerable.call(object, property);
}

/**
 * Does the given object appear to be a record.
 *
 * @param value - The object to check.
 * @returns Whether the object is a record.
 */
function isRecord(value: object): value is Record<PropertyKey, unknown> {
  // Fast path: Objects created via `{}` (whose prototype is `Object.prototype`)
  // or `Object.create(null)` (whose prototype is `null`) are plain records.
  // Assumes that standard plain objects do not have modified prototypes.
  const prototype: unknown = Object.getPrototypeOf(value);

  if (prototype === null || prototype === Object.prototype) {
    return true;
  }

  // All records are objects.
  const objectToString = Object.prototype.toString.call(value);
  if (objectToString !== "[object Object]" && objectToString !== "[object Module]") {
    return false;
  }

  const { constructor } = value;

  // If has modified constructor.
  // eslint-disable-next-line ts/no-unnecessary-condition
  if (constructor === undefined) {
    return true;
  }

  const constructorPrototype: unknown = constructor.prototype;

  // If has modified prototype.
  if (constructorPrototype === null || typeof constructorPrototype !== "object") {
    return false;
  }

  const constructorToString = Object.prototype.toString.call(constructorPrototype);
  if (constructorToString !== "[object Object]" && constructorToString !== "[object Module]") {
    return false;
  }

  // If constructor does not have an Object-specific method.
  if (!Object.hasOwn(constructorPrototype, "isPrototypeOf")) {
    return false;
  }

  // Most likely a record.
  return true;
}

/**
 * If the given object is a cyclic reference in its ancestor tree, return how far down the ancestor tree the object is from its first occurrence. Otherwise, return 0.
 *
 * @param object - The object to check.
 * @param hierarchy - The hierarchy of the object.
 * @param index - The index of the object (or ancestor of) within the original values passed to the merge function.
 * @returns The cyclic reference depth of the object if it is a cyclic reference, or 0 if it is not.
 */
export function getCyclicReferenceDepth(
  object: unknown,
  hierarchy: ReadonlyArray<DeepMergeMergeInfo> | undefined,
  index: number,
): number {
  // If there is no hierarchy, then there can be no cyclic reference.
  if (hierarchy === undefined || hierarchy.length === 0) {
    return 0;
  }

  // Only objects can be cyclic: a primitive never equals an ancestor container.
  if (typeof object !== "object" || object === null) {
    return 0;
  }

  let mut_depth = 1;

  // Check if the child is an ancestor of itself.
  // Hierarchy entries are trusted here: root meta data is validated once at
  // setup and updaters must return well-formed entries.
  for (let mut_index = hierarchy.length - 1; mut_index >= 0; mut_index--) {
    const { parents } = hierarchy[mut_index]!;
    if (parents[index] === object || parents.includes(object)) {
      return mut_depth;
    }
    mut_depth += 1;
  }

  return 0;
}

/**
 * Get the hierarchy array from the given meta data if present.
 *
 * @param meta - The meta data.
 * @returns The hierarchy array or undefined.
 */
export function getMetaDataHierarchy(meta: unknown): ReadonlyArray<DeepMergeMergeInfo> | undefined {
  const hierarchy = (meta as { hierarchy?: unknown } | undefined)?.hierarchy;
  return Array.isArray(hierarchy) ? hierarchy : undefined;
}

/**
 * The default maximum recursion depth.
 */
export const DEFAULT_MAX_DEPTH = 1000;

/**
 * Whether the current nested depth has reached the configured maximum.
 *
 * The hierarchy is the single source of truth for depth. The default updater
 * always rebuilds it, even over a custom updater's result, so its depth is
 * authoritative regardless of what a custom updater returns.
 *
 * @param maxDepth - The configured maximum depth (`Infinity` disables the cap).
 * @param hierarchy - The hierarchy read from the meta data, if available.
 * @returns Whether the cap applies.
 */
export function isMaxDepthReached(maxDepth: number, hierarchy: ReadonlyArray<DeepMergeMergeInfo> | undefined): boolean {
  return (hierarchy?.length ?? 0) >= maxDepth;
}
