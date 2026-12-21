import { ObjectType, getObjectType } from "./utils.ts";

/**
 * A normalized descriptor: always a writable, configurable data property.
 */
type WritableDataDescriptor = {
  value: unknown;
  enumerable: boolean;
  configurable: true;
  writable: true;
};

/**
 * Whether the given property key is an array index (as opposed to an extra property).
 *
 * @param key - The property key.
 * @returns Whether it is an array index.
 */
function isArrayIndex(key: PropertyKey): boolean {
  if (typeof key !== "string") {
    return false;
  }
  const index = Number(key);
  return Number.isSafeInteger(index) && index >= 0 && index < 2 ** 32 - 1 && String(index) === key;
}

/**
 * Build a writable data descriptor mirroring the given property.
 *
 * The value is copied, `enumerable` is kept, and the property is always made
 * configurable and writable so the caller's target does not inherit locked
 * descriptors (or accessors) from the merge result.
 *
 * @param source - The object owning the property.
 * @param key - The property key.
 * @returns The normalized descriptor.
 */
function toWritableDescriptor(source: object, key: PropertyKey): WritableDataDescriptor {
  const descriptor = Object.getOwnPropertyDescriptor(source, key);
  if (descriptor === undefined) {
    return { value: undefined, enumerable: true, configurable: true, writable: true };
  }
  const value: unknown = Object.hasOwn(descriptor, "value") ? descriptor.value : Reflect.get(source, key);
  return {
    value,
    enumerable: descriptor.enumerable ?? true,
    configurable: true,
    writable: true,
  };
}

/**
 * Write a replaced root merge result back into the caller's target object.
 *
 * The target keeps its identity, but its contents become the result's
 * contents: arrays, maps and sets are refilled in place and record keys that
 * the result does not have are removed. Copied record and array properties are
 * always writable data properties, keeping only the result's `enumerable`
 * flag.
 *
 * Every write uses `Object.defineProperty`: this function removes the target's
 * contents before rewriting them, so an interceptable write (an inherited
 * setter or a non-writable property) would leave the target emptier than
 * before. The incremental merge paths can assign instead because they never
 * clear their target first. Deleting and re-defining every key normally moves
 * the target to dictionary mode in V8; do not swap the definitions for
 * assignment.
 *
 * @param target - The caller's target object.
 * @param result - The root merge result.
 */
export function applyRootResult(target: object, result: unknown): void {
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
    case ObjectType.NOT:
    case ObjectType.OTHER: {
      // Functions, primitives and non-container objects (Date, class
      // instances, ...) have no replaceable contents.
      return;
    }

    case ObjectType.ARRAY: {
      // A non-extensible array, or one with a locked length or own key,
      // cannot be refilled; leave it unchanged.
      if (
        !Object.isExtensible(target) ||
        Object.getOwnPropertyDescriptor(target, "length")?.writable !== true ||
        Reflect.ownKeys(target).some(
          (key) => key !== "length" && Object.getOwnPropertyDescriptor(target, key)?.configurable === false,
        )
      ) {
        return;
      }
      const mut_target = target as unknown[];
      const resultArray = result as ReadonlyArray<unknown>;
      // Snapshot first: `result` may alias the target (or read through it).
      // Only own index keys are copied, so holes in a sparse array stay holes.
      const nextLength = resultArray.length;
      const nextElements: Array<[number, WritableDataDescriptor]> = [];
      const nextProperties: Array<[PropertyKey, WritableDataDescriptor]> = [];
      for (const key of Reflect.ownKeys(resultArray)) {
        if (key === "length") {
          continue;
        }
        const descriptor = toWritableDescriptor(resultArray, key);
        if (isArrayIndex(key)) {
          nextElements.push([Number(key), descriptor]);
        } else {
          nextProperties.push([key, descriptor]);
        }
      }
      mut_target.length = 0;
      // Drop any remaining own properties (extra strings, symbols) for a complete refill.
      for (const key of Reflect.ownKeys(mut_target)) {
        if (key !== "length") {
          Reflect.deleteProperty(mut_target, key);
        }
      }
      for (const [index, descriptor] of nextElements) {
        // Define instead of assign: an inherited setter or non-writable
        // property on the prototype chain must not intercept the write.
        Object.defineProperty(mut_target, index, descriptor);
      }
      mut_target.length = nextLength;
      for (const [key, descriptor] of nextProperties) {
        Object.defineProperty(mut_target, key, descriptor);
      }
      return;
    }

    case ObjectType.MAP: {
      const mut_target = target as Map<unknown, unknown>;
      const nextEntries = [...(result as ReadonlyMap<unknown, unknown>)];
      mut_target.clear();
      for (const [key, value] of nextEntries) {
        mut_target.set(key, value);
      }
      return;
    }

    case ObjectType.SET: {
      const mut_target = target as Set<unknown>;
      const nextValues = [...(result as ReadonlySet<unknown>)];
      mut_target.clear();
      for (const value of nextValues) {
        mut_target.add(value);
      }
      return;
    }

    case ObjectType.RECORD: {
      const record = result as Record<PropertyKey, unknown>;
      const mut_target = target as Record<PropertyKey, unknown>;
      // Every own key counts, enumerable or not.
      const targetKeys = Reflect.ownKeys(target);
      // Refuse to start unless the replacement can be applied completely:
      // a non-extensible target cannot take new keys, and a non-configurable
      // key can neither be removed nor reordered.
      if (
        !Object.isExtensible(target) ||
        targetKeys.some((key) => Object.getOwnPropertyDescriptor(target, key)?.configurable === false)
      ) {
        return;
      }
      // Snapshot first: the result may alias the target (or read through it).
      const nextDescriptors = Reflect.ownKeys(record).map((key) => [key, toWritableDescriptor(record, key)] as const);
      // Remove every own key first so the target also takes the result's
      // property order, not just its values.
      for (const key of targetKeys) {
        Reflect.deleteProperty(mut_target, key);
      }
      for (const [key, descriptor] of nextDescriptors) {
        // Define instead of assign: it keeps `__proto__` an own property,
        // preserves non-enumerability, and cannot be intercepted by an
        // inherited setter or non-writable property.
        Object.defineProperty(mut_target, key, descriptor);
      }
    }
  }
}
