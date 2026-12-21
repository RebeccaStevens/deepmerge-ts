import { describe, expect, it } from "vitest";

import { deepmergeIntoFastUnsafe, deepmergeIntoFastUnsafeCustom } from "../src/index.ts";

import { testIntoMutationAndCopySemantics } from "./deepmerge-semantics.ts";

describe("deepmergeIntoFastUnsafe", () => {
  it("merges records into target", () => {
    const target = { foo: 1, bar: { baz: 2 } };
    const source = { qux: 3, bar: { quux: 4 } };
    deepmergeIntoFastUnsafe(target, source);

    expect(target).toStrictEqual({
      foo: 1,
      qux: 3,
      bar: { baz: 2, quux: 4 },
    });
  });

  it("merges arrays into target", () => {
    const target = [1, 2];
    const source = [3, 4];
    deepmergeIntoFastUnsafe(target, source);

    expect(target).toStrictEqual([1, 2, 3, 4]);
  });

  it("merges large arrays into target", () => {
    const source = Array.from({ length: 200_000 }, () => 1);
    const target: number[] = [];

    expect(() => deepmergeIntoFastUnsafe(target, source)).not.toThrow();
    expect(target).toHaveLength(200_000);
    expect(target[0]).toBe(1);
  });

  it("merges sets into target", () => {
    const target = new Set([1, 2]);
    const source = new Set([2, 3]);
    deepmergeIntoFastUnsafe(target, source);

    expect(target).toStrictEqual(new Set([1, 2, 3]));
  });

  it("merges maps into target", () => {
    const target = new Map<string, unknown>([["key1", { val: 1 }]]);
    const source = new Map<string, unknown>([
      ["key1", { extra: 2 }],
      ["key2", "hello"],
    ]);
    deepmergeIntoFastUnsafe(target, source);

    expect(target.get("key1")).toStrictEqual({ val: 1, extra: 2 });
    expect(target.get("key2")).toBe("hello");
  });

  it("only merges enumerable properties into target", () => {
    const mut_x: Record<string, number> = {};
    const mut_y: Record<string, number> = {};

    Object.defineProperties(mut_x, {
      a: { value: 1, enumerable: false },
      b: { value: 2, enumerable: true },
    });
    Object.defineProperties(mut_y, {
      a: { value: 3, enumerable: false },
      b: { value: 4, enumerable: false },
    });

    const target: Record<string, number> = {};
    deepmergeIntoFastUnsafe(target, mut_x, mut_y);
    expect(target).toStrictEqual({ b: 2 });
  });

  it("merges objects with null prototype into target", () => {
    const mut_x = Object.create(null);
    mut_x.a = 1;
    mut_x.b = { c: [2] };

    const mut_y = Object.create(null);
    mut_y.b = { c: [3] };
    mut_y.d = 4;

    const expected = Object.assign(Object.create(null), { a: 1, b: { c: [2, 3] }, d: 4 });

    deepmergeIntoFastUnsafe(mut_x, mut_y);

    expect(mut_x).toStrictEqual(expected);
  });

  it("replaces records with arrays in target", () => {
    const x = { key1: { subkey: `one` } };
    const y = { key1: [`subkey`] };

    deepmergeIntoFastUnsafe(x, y);

    expect(x).toStrictEqual({ key1: [`subkey`] });
  });

  it("replaces arrays with records in target", () => {
    const x = { key1: [`subkey`] };
    const y = { key1: { subkey: `one` } };

    deepmergeIntoFastUnsafe(x, y);

    expect(x).toStrictEqual({ key1: { subkey: `one` } });
  });

  it("applies a replaced root reference to the target", () => {
    const target = { a: 1 };

    deepmergeIntoFastUnsafe(target, 5, { b: 2 });

    expect(target).toStrictEqual({ b: 2 });
  });

  it("merges 3 or more objects into target", () => {
    const target = { a: 1, shared: "a" };
    const b = { b: 2, shared: "b" };
    const c = { c: 3, shared: "c" };
    deepmergeIntoFastUnsafe(target, b, c);

    expect(target).toStrictEqual({ a: 1, b: 2, c: 3, shared: "c" });
  });

  it("handles single argument target without mutating it", () => {
    const target = { a: 1 };
    deepmergeIntoFastUnsafe(target);
    expect(target).toStrictEqual({ a: 1 });
  });

  it("merges symbol keys into target", () => {
    const symA = Symbol("a");
    const symB = Symbol("b");
    const target: Record<symbol, number> = { [symA]: 1 };
    const source = { [symB]: 2, [symA]: 3 };
    deepmergeIntoFastUnsafe(target, source);

    expect(target[symA]).toBe(3);
    expect(target[symB]).toBe(2);
  });

  testIntoMutationAndCopySemantics(deepmergeIntoFastUnsafe);
});

describe("deepmergeIntoFastUnsafeCustom", () => {
  it("defaults meta to undefined", () => {
    let mut_capturedMeta: unknown = "initial";
    const customMergeInto = deepmergeIntoFastUnsafeCustom({
      mergeOthers: (mut_target, values, utils, meta) => {
        mut_capturedMeta = meta;
        mut_target.value = values.at(-1);
      },
    });

    const target = { a: 1 };
    customMergeInto(target, { a: 2 });
    expect(mut_capturedMeta).toBeUndefined();
  });

  it("supports custom mergeArrays and mergeRecords", () => {
    const customMergeInto = deepmergeIntoFastUnsafeCustom({
      mergeArrays: (mut_target, values) => {
        mut_target.value.push(
          ...values
            .slice(1)
            .flat()
            .map((v) => (typeof v === "number" ? v * 2 : v)),
        );
      },
      mergeRecords: (mut_target, values, utils) => utils.actions.defaultMerge,
    });

    const target = { list: [1, 2] };
    customMergeInto(target, { list: [3, 4] });
    expect(target).toStrictEqual({ list: [1, 2, 6, 8] });
  });

  it("supports custom mergeSets and mergeMaps", () => {
    const customMergeInto = deepmergeIntoFastUnsafeCustom({
      mergeSets: (mut_target, values) => {
        for (const set of values.slice(1)) {
          for (const item of set) {
            mut_target.value.add(String(item));
          }
        }
      },
      mergeMaps: (mut_target, values) => {
        for (const map of values.slice(1)) {
          for (const [k, v] of map) {
            mut_target.value.set(k, v);
          }
        }
      },
    });

    const targetSet = new Set<unknown>([1]);
    const targetMap = new Map<unknown, unknown>([["a", 10]]);

    customMergeInto({ set: targetSet, map: targetMap }, { set: new Set([2]), map: new Map([["b", 20]]) });

    expect(targetSet).toStrictEqual(new Set([1, "2"]));
    expect(targetMap.get("a")).toBe(10);
    expect(targetMap.get("b")).toBe(20);
  });

  it("falls back to default merge functions when custom merge functions return actions.defaultMerge", () => {
    const customMergeInto = deepmergeIntoFastUnsafeCustom({
      mergeArrays: (mut_target, values, utils) => utils.actions.defaultMerge,
      mergeSets: (mut_target, values, utils) => utils.actions.defaultMerge,
      mergeMaps: (mut_target, values, utils) => utils.actions.defaultMerge,
      mergeOthers: (mut_target, values, utils) => utils.actions.defaultMerge,
    });

    const targetSet = new Set<unknown>([1]);
    const targetMap = new Map<unknown, unknown>([["a", 10]]);
    const target = { list: [1], set: targetSet, map: targetMap, other: 1 };

    customMergeInto(target, { list: [2, 3], set: new Set([2]), map: new Map([["a", 20]]), other: 2 });

    expect(target.list).toStrictEqual([1, 2, 3]);
    expect(targetSet).toStrictEqual(new Set([1, 2]));
    expect(targetMap.get("a")).toBe(20);
    expect(target.other).toBe(2);
  });

  it("supports custom filterValues in deepmergeIntoFastUnsafeCustom", () => {
    const customMergeInto = deepmergeIntoFastUnsafeCustom({
      filterValues: (values) => values.filter((v) => v !== null),
    });

    const target = { x: 1 };
    customMergeInto(target, { x: null });
    expect(target).toStrictEqual({ x: 1 });
  });

  it("preserves undefined values when filterValues is false in deepmergeIntoFastUnsafeCustom", () => {
    const customMergeInto = deepmergeIntoFastUnsafeCustom({
      filterValues: false,
    });

    const target = { x: 1 };
    customMergeInto(target, { x: undefined });
    expect(target).toStrictEqual({ x: undefined });
  });

  it("merges 3 or more maps into target with overlapping keys", () => {
    const target = new Map([["k", { a: 1 }]]);
    const b = new Map([["k", { b: 2 }]]);
    const c = new Map([["k", { c: 3 }]]);
    deepmergeIntoFastUnsafe(target, b, c);
    expect(target.get("k")).toStrictEqual({ a: 1, b: 2, c: 3 });
  });

  describe("invalid options graceful fallbacks", () => {
    it("falls back to default merge functions when invalid values are provided", () => {
      const customMergeInto = deepmergeIntoFastUnsafeCustom({
        mergeRecords: "invalid",
      } as any);

      const target = { a: 1 };
      customMergeInto(target, { b: 2 });
      expect(target).toStrictEqual({ a: 1, b: 2 });
    });
  });

  testIntoMutationAndCopySemantics(deepmergeIntoFastUnsafeCustom({}));
});
