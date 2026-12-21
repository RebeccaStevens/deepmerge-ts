import { describe, expect, it } from "vitest";

import {
  type DeepMergeIntoOptions,
  DeepMergeMaxDepthError,
  type DeepMergeValueReference,
  deepmergeInto,
  deepmergeIntoCustom,
} from "../src/index.ts";
import { getKeysOfObjects } from "../src/utils.ts";

import { areAllNumbers, hasProp, makeDeepChain, makeDeepMapChain } from "./utils.ts";

describe("deepmergeIntoCustom", () => {
  it("works just like non-customized version when no options passed", () => {
    const v = { first: true };
    const x = { second: false };
    const y = { third: 123 };
    const z = { fourth: "abc" };

    const expected = {
      first: true,
      second: false,
      third: 123,
      fourth: "abc",
    };

    deepmergeIntoCustom({})(v, x, y, z);

    expect(v).toStrictEqual(expected);
  });

  it("custom merge strings", () => {
    const v = { foo: { bar: { baz: { qux: "a" } } } };
    const x = { foo: { bar: { baz: { qux: "b" } } } };
    const y = { foo: { bar: { baz: { qux: "c" } } } };
    const z = { foo: { bar: { baz: { qux: "d" } } } };

    const expected = {
      foo: { bar: { baz: { qux: "a b c d" } } },
    };

    const customizedDeepmerge = deepmergeIntoCustom({
      mergeOthers: (mut_target, values, utils) => {
        if (values.every((value) => typeof value === "string")) {
          mut_target.value = values.join(" ");
          return;
        }
        utils.defaultMergeFunctions.mergeOthers(mut_target, values);
      },
    });

    customizedDeepmerge(v, x, y, z);

    expect(v).toStrictEqual(expected);
  });

  it("custom merge arrays", () => {
    const x = { foo: { bar: { baz: { qux: [1, 2, 3] } } } };
    const y = { foo: { bar: { baz: { qux: ["a", "b", "c"] } } } };

    const expected = {
      foo: { bar: { baz: { qux: ["1a", "2b", "3c"] } } },
    };

    const customizedDeepmerge = deepmergeIntoCustom({
      mergeArrays: (mut_target, arrays) => {
        const maxLength = Math.max(...arrays.map((array) => array.length));

        const result = [];

        for (let mut_i = 0; mut_i < maxLength; mut_i++) {
          result[mut_i] = "";

          for (const array of arrays) {
            if (mut_i >= array.length) {
              break;
            }
            result[mut_i] += String(array[mut_i]);
          }
        }

        mut_target.value = result;
      },
    });

    customizedDeepmerge(x, y);

    expect(x).toStrictEqual(expected);
  });

  it("custom merge arrays of records", () => {
    const x = {
      foo: [{ bar: { baz: [{ qux: 35 }] } }, { bar: { baz: [{ qux: 36 }] } }, { bar: { baz: [{ qux: 37 }] } }],
    };
    const y = {
      foo: [{ bar: { baz: [{ qux: 38 }] } }, { bar: { baz: [{ qux: 39 }] } }, { bar: { baz: [{ qux: 40 }] } }],
    };

    const expected = {
      foo: [{ bar: { baz: [{ qux: "I" }] } }, { bar: { baz: [{ qux: "K" }] } }, { bar: { baz: [{ qux: "M" }] } }],
    };

    const customizedDeepmerge = deepmergeIntoCustom({
      mergeArrays: (mut_target, arrays, utils) => {
        const maxLength = Math.max(...arrays.map((array) => array.length));
        const mut_result: unknown[] = [];

        for (let mut_i = 0; mut_i < maxLength; mut_i++) {
          const never = {};
          const s = {};
          utils.deepmergeInto(
            s,
            ...arrays.map((array) => (mut_i < array.length ? array[mut_i] : never)).filter((value) => value !== never),
          );
          mut_result.push(s);
        }

        mut_target.value = mut_result;
      },
      mergeOthers: (mut_target, values) => {
        if (values.every((value) => typeof value === "number")) {
          mut_target.value = String.fromCodePoint(
            values.reduce<number>((carry, value) => carry + (value as number), 0),
          );
          return;
        }
        mut_target.value = "";
      },
    });

    customizedDeepmerge(x, y);

    expect(x).toStrictEqual(expected);
  });

  it("custom merge records", () => {
    const x = {
      foo: {
        bar: 1,
      },
    };
    const y = {
      foo: {
        qux: 4,
      },
    };

    const expected = {
      foo: "foo",
    };

    const customizedDeepmerge = deepmergeIntoCustom({
      mergeRecords: (mut_target, records, utils, meta) => {
        for (const key of getKeysOfObjects(records)) {
          mut_target.value[key] = key;
        }
      },
    });

    customizedDeepmerge(x, y);

    expect(x).toStrictEqual(expected);
  });

  it("custom don't merge arrays", () => {
    const v = { foo: [1, 2] } as const;
    const x = { foo: [3, 4] } as const;
    const y = { foo: [5, 6] } as const;
    const z = { foo: [7, 8] } as const;

    const expected = { foo: [7, 8] } as const;

    const customizedDeepmerge = deepmergeIntoCustom({
      mergeArrays: false,
    });

    customizedDeepmerge(v, x, y, z);

    expect(v).toStrictEqual(expected);
  });

  type EveryIsDate<Ts extends ReadonlyArray<unknown>> =
    Ts extends Readonly<readonly [infer Head, ...infer Rest]> ? (Head extends Date ? EveryIsDate<Rest> : false) : true;

  it("custom merge dates", () => {
    const x = { foo: new Date("2020-01-01") };
    const y = { foo: new Date("2021-02-02") };
    const z = { foo: new Date("2022-03-03") };

    const expected = { foo: [x.foo, y.foo, z.foo] } as const;

    const customizedDeepmerge = deepmergeIntoCustom({
      mergeOthers: (mut_target, values, utils) => {
        if (values.every((value) => value instanceof Date)) {
          mut_target.value = values;
          return;
        }
        utils.defaultMergeFunctions.mergeOthers(mut_target, values);
      },
    });

    customizedDeepmerge(x, y, z);

    expect(x).toStrictEqual(expected);
  });

  it("key based merging", () => {
    const v = { sum: 1, product: 2, mean: 3 };
    const x = { sum: 4, product: 5, mean: 6 };
    const y = { sum: 7, product: 8, mean: 9 };
    const z = { sum: 10, product: 11, mean: 12 };

    const expected = {
      sum: 22,
      product: 880,
      mean: 7.5,
    };

    const customizedDeepmerge = deepmergeIntoCustom({
      mergeOthers: (mut_target, values, utils, meta) => {
        if (meta !== undefined && areAllNumbers(values)) {
          const { key } = meta;
          const numbers: ReadonlyArray<number> = values;

          if (key === "sum") {
            mut_target.value = numbers.reduce((sum, value) => sum + value);
            return;
          }
          if (key === "product") {
            mut_target.value = numbers.reduce((prod, value) => prod * value);
            return;
          }
          if (key === "mean") {
            mut_target.value = numbers.reduce((sum, value) => sum + value) / numbers.length;
            return;
          }
        }

        utils.defaultMergeFunctions.mergeOthers(mut_target, values);
      },
    });

    customizedDeepmerge(v, x, y, z);

    expect(v).toStrictEqual(expected);
  });

  it("key path based merging", () => {
    const x = {
      foo: { bar: { baz: 1, qux: 2 } },
      bar: { baz: 3, qux: 4 },
    };
    const y = {
      foo: { bar: { baz: 5, bar: { baz: 6, qux: 7 } } },
      bar: { baz: 8, qux: 9 },
    };

    const expected = {
      foo: { bar: { baz: "special merge", bar: { baz: 6, qux: 7 }, qux: 2 } },
      bar: { baz: "special merge", qux: 9 },
    };

    const customizedDeepmerge = deepmergeIntoCustom<unknown, { readonly path: ReadonlyArray<unknown> }>({
      metaDataUpdater: (previousMeta, mergeInfo) => ({
        path: [...(previousMeta?.path ?? []), ...(mergeInfo.key === undefined ? [] : [mergeInfo.key])],
      }),
      mergeOthers: (mut_target, values, utils, meta): void => {
        const path = meta?.path ?? [];
        if (path.length >= 2 && path.at(-2) === "bar" && path.at(-1) === "baz") {
          mut_target.value = "special merge";
          return;
        }

        utils.defaultMergeFunctions.mergeOthers(mut_target, values);
      },
    });

    customizedDeepmerge(x, y);

    expect(x).toStrictEqual(expected);
  });

  it("key path based array merging", () => {
    const x = {
      foo: [
        { id: 1, value: ["a"] },
        { id: 2, value: ["b"] },
      ],
      bar: [1, 2, 3],
      baz: {
        qux: [
          { id: 1, value: ["c"] },
          { id: 2, value: ["d"] },
        ],
      },
      qux: [
        { id: 1, value: ["e"] },
        { id: 2, value: ["f"] },
      ],
    };
    const y = {
      foo: [
        { id: 2, value: ["g"] },
        { id: 1, value: ["h"] },
      ],
      bar: [4, 5, 6],
      baz: {
        qux: [
          { id: 2, value: ["i"] },
          { id: 1, value: ["j"] },
        ],
      },
      qux: [
        { id: 2, value: ["k"] },
        { id: 1, value: ["l"] },
      ],
    };

    const expected = {
      foo: [
        { id: 1, value: ["a", "h"] },
        { id: 2, value: ["b", "g"] },
      ],
      bar: [1, 2, 3, 4, 5, 6],
      baz: {
        qux: [
          { id: 1, value: ["c", "j"] },
          { id: 2, value: ["d", "i"] },
        ],
      },
      qux: [
        { id: 1, value: ["e"] },
        { id: 2, value: ["f"] },
        { id: 2, value: ["k"] },
        { id: 1, value: ["l"] },
      ],
    };

    const customizedDeepmergeEntry = <K extends PropertyKey>(...idsPaths: ReadonlyArray<ReadonlyArray<K>>) => {
      const mergeSettings: DeepMergeIntoOptions<
        { readonly path: ReadonlyArray<unknown> },
        Readonly<{ id: unknown }>
      > = {
        metaDataUpdater: (previousMeta, mergeInfo) => ({
          path: [...(previousMeta?.path ?? []), mergeInfo.key ?? mergeInfo.id],
        }),
        mergeArrays: (mut_target, values, utils, meta) => {
          const path = meta?.path ?? [];
          const matchedIdPath = idsPaths.find((candidatePath) => {
            const parentPath = candidatePath.slice(0, -1);
            return parentPath.length === path.length && parentPath.every((part, i) => part === path[i]);
          });
          if (matchedIdPath === undefined) {
            utils.defaultMergeFunctions.mergeArrays(mut_target, values);
            return;
          }

          const id = matchedIdPath.at(-1)!;
          const valuesById = values.reduce<Map<unknown, Array<Record<PropertyKey, unknown>>>>((carry, current) => {
            const currentElementsById = new Map<unknown, unknown>();

            for (const element of current) {
              if (!hasProp(element, id)) {
                throw new Error("Invalid element type");
              }
              if (currentElementsById.has(element[id])) {
                throw new Error("multiple elements with the same id");
              }
              currentElementsById.set(element[id], element);

              const currentList = carry.get(element[id]) ?? [];
              carry.set(element[id], [...currentList, element]);
            }
            return carry;
          }, new Map<unknown, Array<Record<PropertyKey, unknown>>>());

          mut_target.value = [...valuesById].reduce<unknown[]>((carry, [elementId, elementValues]) => {
            const childMeta = utils.metaDataUpdater(meta, { id: elementId });
            const s = {};
            deepmergeIntoCustom(mergeSettings, childMeta)(s, ...elementValues);
            return [...carry, s];
          }, []);
        },
      };

      return deepmergeIntoCustom(mergeSettings, { path: [] });
    };

    customizedDeepmergeEntry(["foo", "id"], ["baz", "qux", "id"])(x, y);

    expect(x).toStrictEqual(expected);
  });

  it("keeps built-in hierarchy with a custom updater that discards meta data", () => {
    let mut_seenHierarchy: unknown;

    const customizedDeepmerge = deepmergeIntoCustom<unknown, Record<string, unknown>>({
      metaDataUpdater: () => ({}),
      mergeOthers: (mut_target, values, utils, meta): void => {
        mut_seenHierarchy = (meta as { readonly hierarchy?: unknown } | undefined)?.hierarchy;
        utils.defaultMergeFunctions.mergeOthers(mut_target, values);
      },
    });

    const target = { a: 1 };
    customizedDeepmerge(target, { a: 2 });

    expect(target).toStrictEqual({ a: 2 });
    expect(mut_seenHierarchy).toHaveLength(1);
  });

  it("custom merge with parents", () => {
    const v = { sum: 1, isBadObject: true };
    const x = { sum: 2, isBadObject: false };
    const y = { sum: 3, isBadObject: true };
    const z = { sum: 4, isBadObject: false };

    const expected = {
      sum: 6,
      isBadObject: false,
    };

    const customizedDeepmerge = deepmergeIntoCustom({
      mergeOthers: (mut_target, values, utils, meta): void => {
        if (meta?.parents !== undefined) {
          const { key, parents } = meta;
          if (key === "isBadObject") {
            mut_target.value = false;
            return;
          }

          const goodValues = values.filter(
            (value, index): value is number =>
              (parents[index] as any)?.isBadObject !== true && typeof value === "number",
          );

          if (key === "sum") {
            mut_target.value = goodValues.reduce((sum, value) => sum + value, 0);
            return;
          }
        }
        utils.defaultMergeFunctions.mergeOthers(mut_target, values);
      },
    });

    customizedDeepmerge(v, x, y, z);

    expect(v).toStrictEqual(expected);
  });

  it("default merging using actions", () => {
    const x = {
      foo: 1,
      bar: { baz: [2], qux: new Set([1]), quux: new Map([[1, 2]]) },
    };

    const y = {
      foo: 3,
      bar: { baz: [4], qux: new Set([2]), quux: new Map([[2, 3]]) },
    };

    const expected = {
      foo: 3,
      bar: {
        baz: [2, 4],
        qux: new Set([1, 2]),
        quux: new Map([
          [1, 2],
          [2, 3],
        ]),
      },
    };

    const customizedDeepmerge = deepmergeIntoCustom({
      mergeRecords: (target, values, utils) => utils.actions.defaultMerge,
      mergeArrays: (target, values, utils) => utils.actions.defaultMerge,
      mergeSets: (target, values, utils) => utils.actions.defaultMerge,
      mergeMaps: (target, values, utils) => utils.actions.defaultMerge,
      mergeOthers: (target, values, utils) => utils.actions.defaultMerge,
    });

    customizedDeepmerge(x, y);

    expect(x).toStrictEqual(expected);
  });

  it("merging class object as record", () => {
    class Klass {
      public readonly prop1 = 1;
      public readonly prop2 = 2;
    }

    const x = new Klass();
    const y = { foo: false };

    const expected = {
      prop1: 1,
      prop2: 2,
      foo: false,
    };

    const customizedDeepmerge = deepmergeIntoCustom({
      mergeOthers: (mut_target, values, utils, meta) => {
        let mut_allRecords = true;
        const records = values.map((v) => {
          if (typeof v === "object" && v !== null) {
            return { ...v };
          }
          mut_allRecords = false;
          return false;
        });
        // eslint-disable-next-line ts/no-unnecessary-condition
        if (mut_allRecords) {
          utils.mergeFunctions.mergeRecords(
            mut_target as DeepMergeValueReference<Record<PropertyKey, unknown>>,
            records,
            utils,
            meta,
          );
          return;
        }
        mut_target.value = utils.actions.defaultMerge;
      },
    });

    customizedDeepmerge(x, y);

    expect({ ...x }).toStrictEqual(expected);
  });

  it("custom mergeCircularReferences function", () => {
    const customizedDeepmerge = deepmergeIntoCustom({
      mergeCircularReferences: (mut_target: DeepMergeValueReference<unknown>) => {
        mut_target.value = "[CUSTOM_CIRCULAR]";
      },
    });

    const target = { foo: 1 } as any;
    target.self = target;

    const source = { bar: 2 } as any;
    source.self = source;

    customizedDeepmerge(target, source);

    expect(target.foo).toBe(1);
    expect(target.bar).toBe(2);
    expect(target.self).toBe("[CUSTOM_CIRCULAR]");
  });

  it("throws for same-kind leaf values at the cap when the target lacks the key", () => {
    expect(() => deepmergeIntoCustom({ maxDepth: 1 })({}, { updated: new Date(1) }, { updated: new Date(2) })).toThrow(
      DeepMergeMaxDepthError,
    );
  });

  it("throws beyond maxDepth by default", () => {
    const customizedDeepmerge = deepmergeIntoCustom({
      maxDepth: 1,
    });

    const target = { a: 1, nested: { x: 1, y: 2 } };
    const source = { b: 2, nested: { y: 3, z: 4 } };

    expect(() => customizedDeepmerge(target, source)).toThrow(DeepMergeMaxDepthError);
  });

  it("stops merging beyond maxDepth with onMaxDepth", () => {
    const customizedDeepmerge = deepmergeIntoCustom({
      maxDepth: 1,
      onMaxDepth: (_mut_target, _values, utils) => utils.actions.defaultMerge,
    });

    const target = { a: 1, nested: { x: 1, y: 2 } };
    const source = { b: 2, nested: { y: 3, z: 4 } };

    customizedDeepmerge(target, source);
    expect(target).toStrictEqual({
      a: 1,
      b: 2,
      nested: { y: 3, z: 4 },
    });
  });

  it("prevents stack overflow on deeply nested object with maxDepth", () => {
    const customizedDeepmerge = deepmergeIntoCustom({
      maxDepth: 50,
    });

    const deepA = makeDeepChain(5000);
    const deepB = makeDeepChain(5000);

    expect(() => customizedDeepmerge(deepA, deepB)).toThrow(DeepMergeMaxDepthError);
  });

  describe("invalid options graceful fallbacks", () => {
    it("rejects malformed root hierarchies at setup", () => {
      const sparse: unknown[] = [];
      sparse.length = 1;

      for (const hierarchy of [{}, [null], [{}], [{ parents: {} }], sparse]) {
        expect(() => deepmergeIntoCustom({}, { hierarchy } as any)).toThrow(TypeError);
      }
      expect(deepmergeIntoCustom({}, { hierarchy: [] } as any)).toBeTypeOf("function");
    });

    it("falls back to default merge functions and maxDepth when invalid values are provided", () => {
      const customized = deepmergeIntoCustom({
        mergeRecords: "invalid",
        maxDepth: -1,
      } as any);

      const target = { a: 1 };
      customized(target, { b: 2 });
      expect(target).toStrictEqual({ a: 1, b: 2 });
    });
  });

  it("deeply merges map values", () => {
    const map1 = new Map([["key1", { a: 1 }]]);
    const map2 = new Map([["key1", { b: 2 }]]);

    const expected = new Map([["key1", { a: 1, b: 2 }]]);

    deepmergeInto(map1, map2);

    expect(map1).toStrictEqual(expected);
  });

  const capMap = (mut_target: any, values: ReadonlyArray<unknown>, utils: any) => {
    if (values[0] instanceof Map && values[0].has("next")) {
      mut_target.value = "capped";
      return;
    }
    return utils.actions.defaultMerge;
  };
  // At maxDepth 0 the cap is hit immediately; keep the old last-wins result for the write-back tests.
  const cappedMerge = deepmergeIntoCustom({
    maxDepth: 0,
    onMaxDepth: (_mut_target, _values, utils) => utils.actions.defaultMerge,
  });

  it("keeps the custom mergeRecords argument count unchanged", () => {
    let mut_argumentCount = 0;
    deepmergeIntoCustom({
      mergeRecords(mut_target, values, utils, meta) {
        mut_argumentCount = arguments.length;
        utils.defaultMergeFunctions.mergeRecords(mut_target, values, utils, meta);
      },
    })({ a: 1 }, { b: 2 });

    expect(mut_argumentCount).toBe(4);
  });

  it("applies the maxDepth 0 boundary result to the target", () => {
    const recordTarget = { a: 0, extra: true };
    cappedMerge(recordTarget, { a: 1 });
    expect(recordTarget).toStrictEqual({ a: 1 });

    const arrayTarget = [0, 0, 0];
    cappedMerge(arrayTarget, [1, 2]);
    expect(arrayTarget).toStrictEqual([1, 2]);

    const mapTarget = new Map([["a", 0]]);
    cappedMerge(mapTarget, new Map([["b", 1]]));
    expect(mapTarget).toStrictEqual(new Map([["b", 1]]));

    const setTarget = new Set(["a"]);
    cappedMerge(setTarget, new Set(["b"]));
    expect(setTarget).toStrictEqual(new Set(["b"]));

    // A replacement of a different container kind cannot be applied to the target's identity.
    const arrayMismatch = [1, 2, 3];
    cappedMerge(arrayMismatch, { b: 2 });
    expect(arrayMismatch).toStrictEqual([1, 2, 3]);

    const recordMismatch = { a: 1 };
    cappedMerge(recordMismatch, [1, 2]);
    expect(recordMismatch).toStrictEqual({ a: 1 });

    // Non-container objects have no meaningful in-place replacement.
    const dateTarget = new Date(0);
    cappedMerge(dateTarget, new Date(1000));
    expect(dateTarget).toStrictEqual(new Date(0));

    // The target also takes the replacement's property order.
    const orderedTarget = { a: 0, b: 0 };
    cappedMerge(orderedTarget, { b: 1, a: 1 });
    expect(Object.keys(orderedTarget)).toStrictEqual(["b", "a"]);

    // Copied properties are normalized to writable data properties.
    const frozenSource: Record<string, number> = Object.freeze({ a: 1 });
    const normalizedTarget: Record<string, number> = {};
    cappedMerge(normalizedTarget, frozenSource);
    expect(Object.getOwnPropertyDescriptor(normalizedTarget, "a")).toMatchObject({
      value: 1,
      writable: true,
      configurable: true,
    });

    // Array indices keep the replacement's enumerability.
    const hiddenIndexSource = [1, 2];
    Object.defineProperty(hiddenIndexSource, "0", { enumerable: false });
    const hiddenIndexTarget: unknown[] = [0, 0];
    cappedMerge(hiddenIndexTarget, hiddenIndexSource);
    expect(Object.getOwnPropertyDescriptor(hiddenIndexTarget, "0")?.enumerable).toBe(false);

    // An inherited setter cannot intercept the write-back.
    const protoTarget: Record<string, number> = Object.create({
      // eslint-disable-next-line accessor-pairs -- Only the setter is needed here.
      set a(_value: number) {
        // Ignore the assignment.
      },
    });
    deepmergeIntoCustom()(protoTarget, 5, { a: 1 });
    expect(Object.hasOwn(protoTarget, "a")).toBe(true);
    expect(protoTarget["a"]).toBe(1);

    // A target that cannot take the replacement completely is left unchanged.
    const sealedTarget = Object.seal({ a: 1 });
    cappedMerge(sealedTarget, { b: 2 });
    expect(sealedTarget).toStrictEqual({ a: 1 });

    const frozenArray = Object.freeze([1, 2]);
    cappedMerge(frozenArray, [3]);
    expect(frozenArray).toStrictEqual([1, 2]);

    const lockedTarget: Record<string, number> = {};
    Object.defineProperty(lockedTarget, "locked", { value: 1, configurable: false, enumerable: true, writable: true });
    cappedMerge(lockedTarget, { b: 2 });
    expect(lockedTarget).toStrictEqual({ locked: 1 });

    // A non-configurable key cannot be replaced or reordered either, even when it is writable.
    const lockedPresent: Record<string, number> = {};
    Object.defineProperty(lockedPresent, "a", { value: 1, configurable: false, enumerable: true, writable: true });
    cappedMerge(lockedPresent, { a: 2 });
    expect(lockedPresent).toStrictEqual({ a: 1 });

    const lockedLength = [1, 2];
    Object.defineProperty(lockedLength, "length", { writable: false });
    cappedMerge(lockedLength, [3]);
    expect(lockedLength).toStrictEqual([1, 2]);

    const lockedIndex = [1, 2];
    Object.defineProperty(lockedIndex, "0", { configurable: false });
    cappedMerge(lockedIndex, [3]);
    expect(lockedIndex).toStrictEqual([1, 2]);

    // Non-enumerable and symbol keys count for completeness too.
    const hiddenLocked: Record<string, number> = { a: 1 };
    Object.defineProperty(hiddenLocked, "hidden", { value: 2, enumerable: false, configurable: false });
    cappedMerge(hiddenLocked, { b: 3 });
    expect(hiddenLocked).toStrictEqual({ a: 1 });
    expect(hiddenLocked["hidden"]).toBe(2);

    const hiddenTarget: Record<string, number> = { a: 1 };
    Object.defineProperty(hiddenTarget, "hidden", { value: 2, enumerable: false, configurable: true });
    cappedMerge(hiddenTarget, { b: 3 });
    expect(hiddenTarget).toStrictEqual({ b: 3 });
    expect(Object.hasOwn(hiddenTarget, "hidden")).toBe(false);

    const symbolLocked = [1];
    Object.defineProperty(symbolLocked, Symbol("locked"), { value: 2, configurable: false });
    cappedMerge(symbolLocked, [3]);
    expect(symbolLocked).toStrictEqual([1]);

    // Non-enumerable and extra properties of the replacement are mirrored too.
    const hiddenSource: Record<string, number> = {};
    Object.defineProperty(hiddenSource, "hidden", { value: 1, enumerable: false });
    const hiddenResultTarget: Record<string, number> = { a: 0 };
    cappedMerge(hiddenResultTarget, hiddenSource);
    expect(Object.getOwnPropertyDescriptor(hiddenResultTarget, "hidden")).toMatchObject({
      value: 1,
      enumerable: false,
    });

    const extraSource: unknown[] & { extra?: string } = [1, 2];
    extraSource.extra = "x";
    const extraTarget: unknown[] = [0];
    cappedMerge(extraTarget, extraSource);
    expect([...extraTarget]).toStrictEqual([1, 2]);
    expect((extraTarget as { extra?: string }).extra).toBe("x");

    // Sparse arrays keep their holes.
    const sparseSource: number[] = [];
    sparseSource.length = 3;
    sparseSource[0] = 1;
    sparseSource[2] = 3;
    const sparseTarget = [0, 0, 0, 0];
    cappedMerge(sparseTarget, sparseSource);
    expect(sparseTarget).toHaveLength(3);
    expect(sparseTarget[0]).toBe(1);
    expect(sparseTarget[2]).toBe(3);
    expect(Object.hasOwn(sparseTarget, 1)).toBe(false);

    // Stale extra properties on the target are removed, and symbol extras of the result are copied.
    const staleTarget: unknown[] = [0];
    (staleTarget as { stale?: boolean }).stale = true;
    cappedMerge(staleTarget, [1]);
    expect([...staleTarget]).toStrictEqual([1]);
    expect(Object.hasOwn(staleTarget, "stale")).toBe(false);

    const extraSymbol = Symbol("extra");
    const symbolSource: unknown[] = [1];
    (symbolSource as any)[extraSymbol] = 2;
    const symbolExtraTarget: unknown[] = [];
    cappedMerge(symbolExtraTarget, symbolSource);
    expect((symbolExtraTarget as any)[extraSymbol]).toBe(2);
  });

  it("keeps __proto__ as an own key in the root write-back", () => {
    const target = {};
    cappedMerge(target, JSON.parse('{"__proto__":{"a0":true}}'));

    expect(Object.getPrototypeOf(target)).toBe(Object.prototype);
    expect(Object.hasOwn(target, "__proto__")).toBe(true);
    expect((target as any).a0).toBeUndefined();
  });

  it("applies a non-cap root replacement to the target", () => {
    // Mixed value types at the root make mergeOthers replace the root reference.
    const target = { a: 1 };
    deepmergeIntoCustom()(target, 5, { b: 2 });

    expect(target).toStrictEqual({ b: 2 });
  });

  it("falls back when onMaxDepth assigns the defaultMerge sentinel", () => {
    const target = makeDeepChain(10_000);
    deepmergeIntoCustom({
      maxDepth: 2,
      onMaxDepth: (mut_target, _values, utils) => {
        mut_target.value = utils.actions.defaultMerge;
      },
    })(target, makeDeepChain(10_000));

    expect(typeof target.next.next).toBe("object");
  });

  it("bounds deep merges when numeric root metadata is non-finite", () => {
    for (const root of [NaN, -Infinity, -1e16]) {
      const target = makeDeepChain(10_000);
      expect(() =>
        deepmergeIntoCustom<any, any, any>({ maxDepth: 2 }, root as any)(target, makeDeepChain(10_000)),
      ).toThrow(DeepMergeMaxDepthError);
    }
  });

  it("caps deep maps with default metadata", () => {
    const target = makeDeepMapChain(10_000);
    deepmergeIntoCustom({ maxDepth: 2, onMaxDepth: capMap })(target, makeDeepMapChain(10_000));

    expect((target.get("next") as any).get("next")).toBe("capped");
  });

  it("uses onMaxDepth instead of mergeOthersInto at the cap", () => {
    const target = makeDeepChain(10_000);
    let mut_capMeta: { readonly key?: unknown; readonly hierarchy?: ReadonlyArray<unknown> } | undefined;
    deepmergeIntoCustom({
      maxDepth: 2,
      mergeOthers: (mut_target) => {
        mut_target.value = "ordinary";
      },
      onMaxDepth: (mut_target, _values, _utils, meta) => {
        mut_capMeta = meta;
        mut_target.value = "capped";
      },
    })(target, makeDeepChain(10_000));

    expect(target.next.next).toBe("capped");
    expect(mut_capMeta?.key).toBe("next");
    expect(mut_capMeta?.hierarchy).toHaveLength(2);
  });

  it("propagates errors thrown by onMaxDepth", () => {
    const target = makeDeepChain(10_000);
    expect(() =>
      deepmergeIntoCustom({
        maxDepth: 2,
        onMaxDepth: () => {
          throw new Error("depth cap reached");
        },
      })(target, makeDeepChain(10_000)),
    ).toThrow("depth cap reached");
  });

  it("falls back to default behavior when onMaxDepth returns defaultMerge", () => {
    const target = makeDeepChain(10_000);
    deepmergeIntoCustom({
      maxDepth: 2,
      onMaxDepth: (_mut_target, _values, utils) => utils.actions.defaultMerge,
    })(target, makeDeepChain(10_000));

    expect(typeof target.next.next).toBe("object");
  });

  it("ignores a non-function onMaxDepth option", () => {
    const target = makeDeepChain(10_000);
    expect(() =>
      deepmergeIntoCustom({
        maxDepth: 2,
        onMaxDepth: "invalid",
      } as any)(target, makeDeepChain(10_000)),
    ).toThrow(DeepMergeMaxDepthError);
  });
});
