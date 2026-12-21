import { describe, expect, it } from "vitest";

import {
  type DeepMergeFunctionsURIs,
  type DeepMergeLeaf,
  type DeepMergeLeafURI,
  DeepMergeMaxDepthError,
  type DeepMergeMergeInfo,
  type DeepMergeNoFilteringURI,
  type DeepMergeOptions,
  type DeepMergeRecordsDefaultHKT,
  deepmerge,
  deepmergeCustom,
} from "../src/index.ts";
import type { FilterOut } from "../src/types/utils.ts";

import { areAllNumbers, getChainEnd, getMapChainDepth, hasProp, makeDeepChain, makeDeepMapChain } from "./utils.ts";

declare module "../src/types" {
  interface DeepMergeFunctionURItoKind<Ts extends ReadonlyArray<unknown>, Fs extends DeepMergeFunctionsURIs, M> {
    readonly CustomArrays1: string[];
  }
}

declare module "../src/types" {
  interface DeepMergeFunctionURItoKind<Ts extends ReadonlyArray<unknown>, Fs extends DeepMergeFunctionsURIs, M> {
    readonly CustomArrays2: Ts extends Readonly<readonly [ReadonlyArray<unknown>]> ? unknown[] : never;
    readonly CustomOthers2: string;
  }
}

declare module "../src/types" {
  interface DeepMergeFunctionURItoKind<Ts extends ReadonlyArray<unknown>, Fs extends DeepMergeFunctionsURIs, M> {
    readonly CustomRecords3: Entries<DeepMergeRecordsDefaultHKT<Ts, Fs, M>>;
  }
}

type Entries<T> = Array<
  {
    [K in keyof T]: [K, T[K]];
  }[keyof T]
>;

declare module "../src/types" {
  interface DeepMergeFunctionURItoKind<Ts extends ReadonlyArray<unknown>, Fs extends DeepMergeFunctionsURIs, M> {
    readonly NoArrayMerge1: DeepMergeLeaf<Ts, Fs, M>;
  }
}

declare module "../src/types" {
  interface DeepMergeFunctionURItoKind<Ts extends ReadonlyArray<unknown>, Fs extends DeepMergeFunctionsURIs, M> {
    readonly MergeDates1: EveryIsDate<Ts> extends true ? Ts : DeepMergeLeaf<Ts, Fs, M>;
  }
}

type EveryIsDate<Ts extends ReadonlyArray<unknown>> =
  Ts extends Readonly<readonly [infer Head, ...infer Rest]> ? (Head extends Date ? EveryIsDate<Rest> : false) : true;

declare module "../src/types" {
  interface DeepMergeFunctionURItoKind<
    Ts extends Readonly<ReadonlyArray<unknown>>,
    Fs extends DeepMergeFunctionsURIs,
    M,
  > {
    readonly KeyPathBasedMerge: Ts[number] extends number ? Ts[number] | string : DeepMergeLeaf<Ts, Fs, M>;
  }
}

declare module "../src/types" {
  interface DeepMergeFunctionURItoKind<Ts extends ReadonlyArray<unknown>, Fs extends DeepMergeFunctionsURIs, M> {
    readonly CustomOthers3: Ts[number] extends object
      ? DeepMergeRecordsDefaultHKT<
          {
            [I in keyof Ts]: {
              [J in keyof Ts[I]]: Ts[I][J];
            };
          },
          Fs,
          M
        >
      : DeepMergeLeaf<Ts, Fs, M>;
  }
}

declare module "../src/types" {
  interface DeepMergeFunctionURItoKind<Ts extends ReadonlyArray<unknown>, Fs extends DeepMergeFunctionsURIs, M> {
    readonly CustomFilterValues1: FilterOut<Ts, null>;
  }
}

describe("deepmergeCustom", () => {
  it("behaves identically to non-customized version when no options are passed", () => {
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

    const customizedDeepmerge = deepmergeCustom();

    const merged = customizedDeepmerge(v, x, y, z);

    expect(merged).toStrictEqual(expected);
  });

  it("supports custom string merging", () => {
    const v = { foo: { bar: { baz: { qux: "a" } } } };
    const x = { foo: { bar: { baz: { qux: "b" } } } };
    const y = { foo: { bar: { baz: { qux: "c" } } } };
    const z = { foo: { bar: { baz: { qux: "d" } } } };

    const expected = {
      foo: { bar: { baz: { qux: "a b c d" } } },
    };

    const customizedDeepmerge = deepmergeCustom({
      mergeOthers: (values, utils) => {
        if (values.every((value) => typeof value === "string")) {
          return values.join(" ");
        }
        return utils.defaultMergeFunctions.mergeOthers(values);
      },
    });

    const merged = customizedDeepmerge(v, x, y, z);

    expect(merged).toStrictEqual(expected);
  });

  it("custom merge arrays", () => {
    const x = { foo: { bar: { baz: { qux: [1, 2, 3] } } } };
    const y = { foo: { bar: { baz: { qux: ["a", "b", "c"] } } } };

    const expected = {
      foo: { bar: { baz: { qux: ["1a", "2b", "3c"] } } },
    };

    const customizedDeepmerge = deepmergeCustom<
      unknown,
      {
        DeepMergeArraysURI: "CustomArrays1";
      }
    >({
      mergeArrays: (arrays) => {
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

        return result;
      },
    });

    const merged = customizedDeepmerge(x, y);

    expect(merged).toStrictEqual(expected);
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

    const customizedDeepmerge = deepmergeCustom<
      unknown,
      {
        DeepMergeArraysURI: "CustomArrays2";
        DeepMergeOthersURI: "CustomOthers2";
      }
    >({
      mergeArrays: (arrays, utils) => {
        const maxLength = Math.max(...arrays.map((array) => array.length));
        const mut_result: unknown[] = [];

        for (let mut_i = 0; mut_i < maxLength; mut_i++) {
          const never = {};
          mut_result.push(
            utils.deepmerge(
              ...arrays
                .map((array) => (mut_i < array.length ? array[mut_i] : never))
                .filter((value) => value !== never),
            ),
          );
        }

        return mut_result;
      },
      mergeOthers: (values) => {
        if (values.every((value) => typeof value === "number")) {
          return String.fromCodePoint(values.reduce<number>((carry, value) => carry + (value as number), 0));
        }
        return "";
      },
    });

    const merged = customizedDeepmerge(x, y);

    expect(merged).toStrictEqual(expected);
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

    const expected = [
      [
        "foo",
        [
          ["bar", 1],
          ["qux", 4],
        ],
      ],
    ];

    const customizedDeepmerge = deepmergeCustom<
      unknown,
      {
        DeepMergeRecordsURI: "CustomRecords3";
      }
    >({
      mergeRecords: (records, utils, meta) =>
        Object.entries(utils.defaultMergeFunctions.mergeRecords(records, utils, meta)),
    });

    const merged = customizedDeepmerge(x, y);

    expect(merged).toStrictEqual(expected);
  });

  it("custom don't merge arrays", () => {
    const v = { foo: [1, 2] } as const;
    const x = { foo: [3, 4] } as const;
    const y = { foo: [5, 6] } as const;
    const z = { foo: [7, 8] } as const;

    const expected = { foo: [7, 8] } as const;

    const customizedDeepmerge = deepmergeCustom<
      unknown,
      {
        DeepMergeArraysURI: DeepMergeLeafURI;
      }
    >({
      mergeArrays: false,
    });

    const merged = customizedDeepmerge(v, x, y, z);

    expect(merged).toStrictEqual(expected);
  });

  it("custom merge dates", () => {
    const x = { foo: new Date("2020-01-01") };
    const y = { foo: new Date("2021-02-02") };
    const z = { foo: new Date("2022-03-03") };

    const expected = { foo: [x.foo, y.foo, z.foo] } as const;

    const customizedDeepmerge = deepmergeCustom<
      unknown,
      {
        DeepMergeOthersURI: "MergeDates1";
      }
    >({
      mergeOthers: (values, utils) => {
        if (values.every((value) => value instanceof Date)) {
          return values;
        }
        return utils.defaultMergeFunctions.mergeOthers(values);
      },
    });

    const merged = customizedDeepmerge(x, y, z);

    expect(merged).toStrictEqual(expected);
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

    const customizedDeepmerge = deepmergeCustom({
      mergeOthers: (values, utils, meta) => {
        if (meta !== undefined && areAllNumbers(values)) {
          const { key } = meta;
          const numbers: ReadonlyArray<number> = values;

          if (key === "sum") {
            return numbers.reduce((sum, value) => sum + value);
          }
          if (key === "product") {
            return numbers.reduce((prod, value) => prod * value);
          }
          if (key === "mean") {
            return numbers.reduce((sum, value) => sum + value) / numbers.length;
          }
        }

        return utils.defaultMergeFunctions.mergeOthers(values);
      },
    });

    const merged = customizedDeepmerge(v, x, y, z);

    expect(merged).toStrictEqual(expected);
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

    const customizedDeepmerge = deepmergeCustom<
      unknown,
      {
        DeepMergeOthersURI: "KeyPathBasedMerge";
      },
      { readonly path: ReadonlyArray<unknown> }
    >({
      metaDataUpdater: (previousMeta, mergeInfo) => ({
        path: [...(previousMeta?.path ?? []), ...(mergeInfo.key === undefined ? [] : [mergeInfo.key])],
      }),
      mergeOthers: (values, utils, meta) => {
        const path = meta?.path ?? [];
        if (path.length >= 2 && path.at(-2) === "bar" && path.at(-1) === "baz") {
          return "special merge";
        }

        return utils.defaultMergeFunctions.mergeOthers(values);
      },
    });

    const merged = customizedDeepmerge(x, y);

    expect(merged).toStrictEqual(expected);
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
      const mergeSettings: DeepMergeOptions<{ readonly path: ReadonlyArray<unknown> }, Readonly<{ id: unknown }>> = {
        metaDataUpdater: (previousMeta, mergeInfo) => ({
          path: [...(previousMeta?.path ?? []), mergeInfo.key ?? mergeInfo.id],
        }),
        mergeArrays: (values, utils, meta) => {
          const path = meta?.path ?? [];
          const matchedIdPath = idsPaths.find((candidatePath) => {
            const parentPath = candidatePath.slice(0, -1);
            return parentPath.length === path.length && parentPath.every((part, i) => part === path[i]);
          });
          if (matchedIdPath === undefined) {
            return utils.defaultMergeFunctions.mergeArrays(values);
          }

          const id = matchedIdPath.at(-1)!;
          const valuesById = values.reduce<Map<unknown, unknown[]>>((carry, current) => {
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
          }, new Map<unknown, unknown[]>());

          return [...valuesById].reduce<unknown[]>((carry, [elementId, elementValues]) => {
            const childMeta = utils.metaDataUpdater(meta, { id: elementId });
            return [...carry, deepmergeCustom(mergeSettings, childMeta)(...elementValues)];
          }, []);
        },
      };

      return deepmergeCustom(mergeSettings, { path: [] });
    };

    const merged = customizedDeepmergeEntry(["foo", "id"], ["baz", "qux", "id"])(x, y);

    expect(merged).toStrictEqual(expected);
  });

  describe("composed meta data updater", () => {
    it("adds built-in fields to a custom updater that discards meta data", () => {
      let mut_seenMeta: unknown;

      const customizedDeepmerge = deepmergeCustom<unknown, {}, Record<string, unknown>>({
        metaDataUpdater: () => ({}),
        mergeOthers: (values, utils, meta) => {
          mut_seenMeta = meta;
          return utils.defaultMergeFunctions.mergeOthers(values);
        },
      });

      expect(customizedDeepmerge({ a: 1 }, { a: 2 })).toStrictEqual({ a: 2 });

      const meta = mut_seenMeta as { readonly hierarchy?: ReadonlyArray<unknown> } | undefined;
      expect(meta?.hierarchy).toHaveLength(1);
    });

    it("resolves circular references with a custom updater that discards meta data", () => {
      const a = { foo: 1 } as any;
      a.self = a;
      const b = { bar: 2 } as any;
      b.self = b;

      const customizedDeepmerge = deepmergeCustom<unknown, {}, Record<string, unknown>>({
        metaDataUpdater: () => ({}),
      });

      const merged = customizedDeepmerge(a, b) as any;
      expect(merged.foo).toBe(1);
      expect(merged.bar).toBe(2);
      expect(merged.self).toBe(merged);
    });

    it("enforces maxDepth with a custom updater that discards meta data", () => {
      const customizedDeepmerge = deepmergeCustom<unknown, {}, Record<string, unknown>>({
        maxDepth: 1,
        metaDataUpdater: () => ({}),
      });

      const a = { a: 1, nested: { x: 1, y: 2 } };
      const b = { b: 2, nested: { y: 3, z: 4 } };

      expect(() => customizedDeepmerge(a, b)).toThrow(DeepMergeMaxDepthError);

      const withHandler = deepmergeCustom<unknown, {}, Record<string, unknown>>({
        maxDepth: 1,
        metaDataUpdater: () => ({}),
        onMaxDepth: (_values, utils) => utils.actions.defaultMerge,
      });
      expect(withHandler(a, b)).toStrictEqual({ a: 1, b: 2, nested: { y: 3, z: 4 } });
    });

    it("records partial merge info without fabricating a hierarchy level", () => {
      type Meta = { readonly key?: unknown; readonly hierarchy?: ReadonlyArray<unknown> };
      const seen: Array<[number | undefined, number | undefined]> = [];

      const customizedDeepmerge = deepmergeCustom<unknown, {}, Record<string, unknown>>({
        mergeArrays: (values, utils, meta) => {
          const childMeta = utils.metaDataUpdater(meta, { key: "child" }) as Meta;
          expect(childMeta.key).toBe("child");
          seen.push([(meta as Meta | undefined)?.hierarchy?.length, childMeta.hierarchy?.length]);
          return utils.defaultMergeFunctions.mergeArrays(values);
        },
      });

      expect(customizedDeepmerge([1], [2, 3])).toStrictEqual([1, 2, 3]);
      expect(customizedDeepmerge({ arr: [1] }, { arr: [2, 3] })).toStrictEqual({ arr: [1, 2, 3] });
      expect(seen).toStrictEqual([
        [undefined, 0],
        [1, 1],
      ]);
    });

    it("does not let a fabricated hierarchy survive a partial update at the root", () => {
      const fabricated = [{ key: "fake", parents: [], values: [], result: undefined }];

      const customizedDeepmerge = deepmergeCustom<unknown, {}, Record<string, unknown>>({
        metaDataUpdater: () => ({ hierarchy: fabricated }),
        mergeArrays: (values, utils, meta) => {
          const childMeta = utils.metaDataUpdater(meta, { key: "child" }) as {
            readonly hierarchy?: ReadonlyArray<unknown>;
          };
          expect(childMeta.hierarchy).toStrictEqual([]);
          return utils.defaultMergeFunctions.mergeArrays(values);
        },
      });

      expect(customizedDeepmerge([1], [2])).toStrictEqual([1, 2]);
    });

    it("does not let partial merge info overwrite custom meta data fields", () => {
      const customizedDeepmerge = deepmergeCustom<
        unknown,
        {},
        { readonly id: string },
        { readonly id: string } & DeepMergeMergeInfo
      >({
        metaDataUpdater: (previousMeta) => ({ id: previousMeta?.id ?? "from-custom" }),
        mergeArrays: (values, utils, meta) => {
          const childMeta = utils.metaDataUpdater(meta, { key: "child", id: "from-merge-info" }) as {
            readonly id?: string;
          };
          expect(childMeta.id).toBe("from-custom");
          return utils.defaultMergeFunctions.mergeArrays(values);
        },
      });

      expect(customizedDeepmerge([1], [2])).toStrictEqual([1, 2]);
    });

    it("reports a custom updater that mutates the previous hierarchy", () => {
      const chain = makeDeepChain(10_000);
      const customizedDeepmerge = deepmergeCustom({
        maxDepth: 50,
        metaDataUpdater: (previousMeta) => {
          if (previousMeta?.hierarchy !== undefined) {
            (previousMeta.hierarchy as unknown as unknown[]).length = 0;
          }
          return {};
        },
      });

      expect(() => customizedDeepmerge(chain, chain)).toThrow(/must not mutate the meta data/u);
    });

    it("cannot disable the cap by mutating the merge info", () => {
      const customizedDeepmerge = deepmergeCustom<unknown, {}, Record<string, unknown>>({
        maxDepth: 2,
        metaDataUpdater: (previousMeta, mergeInfo) => {
          (mergeInfo as { parents?: unknown }).parents = undefined;
          return previousMeta ?? {};
        },
      });

      expect(() => customizedDeepmerge(makeDeepChain(10_000), makeDeepChain(10_000))).toThrow(DeepMergeMaxDepthError);
    });

    it("passes the growing built-in hierarchy to the custom updater", () => {
      const seen: Array<number | undefined> = [];

      deepmergeCustom<unknown, {}, Record<string, unknown>>({
        metaDataUpdater: (previousMeta) => {
          seen.push(previousMeta?.hierarchy?.length);
          return {};
        },
      })({ a: { b: 1 } }, { a: { b: 2 } });

      expect(seen).toStrictEqual([undefined, 1]);
    });
  });

  it("treats maxDepth Infinity as no cap", () => {
    let mut_seenMaxDepth: number | undefined;
    deepmergeCustom({
      maxDepth: Infinity,
      mergeOthers: (values, utils) => {
        mut_seenMaxDepth = utils.maxDepth;
        return utils.defaultMergeFunctions.mergeOthers(values);
      },
    })(1, 2);

    expect(mut_seenMaxDepth).toBe(Infinity);

    const chain = makeDeepChain(150);
    const merged: any = deepmergeCustom({ maxDepth: Infinity })(chain, chain);
    expect(getChainEnd(merged).depth).toBe(150);
  });

  it("exposes the reached depth on DeepMergeMaxDepthError", () => {
    let mut_error: unknown;
    try {
      deepmergeCustom({ maxDepth: 2 })({ a: { b: 1 } }, { a: { b: 2 } });
    } catch (error) {
      mut_error = error;
    }

    expect(mut_error).toBeInstanceOf(DeepMergeMaxDepthError);
    expect(mut_error).toBeInstanceOf(RangeError);
    expect((mut_error as DeepMergeMaxDepthError).maxDepth).toBe(2);
    expect((mut_error as DeepMergeMaxDepthError).name).toBe("DeepMergeMaxDepthError");
  });

  it("throws at the default maxDepth boundary", () => {
    expect(() => deepmerge(makeDeepChain(998), makeDeepChain(998))).not.toThrow();
    expect(() => deepmerge(makeDeepChain(999), makeDeepChain(999))).toThrow(DeepMergeMaxDepthError);
    expect(() => deepmerge(makeDeepChain(1000), makeDeepChain(1000))).toThrow(DeepMergeMaxDepthError);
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

    const customizedDeepmerge = deepmergeCustom({
      mergeOthers: (values, utils, meta) => {
        if (meta !== undefined) {
          const { key, parents } = meta;
          if (key === "isBadObject") {
            return false;
          }

          const goodValues: number[] = values.filter(
            (value, index): value is number =>
              (parents?.[index] as any)?.isBadObject !== true && typeof value === "number",
          );

          if (key === "sum") {
            return goodValues.reduce((sum, value) => sum + value, 0);
          }
        }
        return utils.defaultMergeFunctions.mergeOthers(values);
      },
    });

    const merged = customizedDeepmerge(v, x, y, z);

    expect(merged).toStrictEqual(expected);
  });

  it("custom merge that clones", () => {
    const x = { foo: { bar: { baz: { qux: [1, 2, 3] } } } };
    const y = { bar: new Date("2021-02-02"), baz: { qux: 1 } };

    const expected = {
      foo: structuredClone(x.foo),
      bar: structuredClone(y.bar),
      baz: structuredClone(y.baz),
    } as const;

    const customizedDeepmerge = deepmergeCustom({
      mergeOthers: (values, utils) => structuredClone(utils.defaultMergeFunctions.mergeOthers(values)),
    });

    const merged = customizedDeepmerge(x, y);

    expect(merged).toStrictEqual(expected);
    expect(merged.foo).not.toBe(x.foo);
    expect(merged.foo.bar).not.toBe(x.foo.bar);
    expect(merged.foo.bar.baz).not.toBe(x.foo.bar.baz);
    expect(merged.foo.bar.baz.qux).not.toBe(x.foo.bar.baz.qux);
    expect(merged.bar).not.toBe(y.bar);
    expect(merged.baz).not.toBe(y.baz);
  });

  it("implicit default merging", () => {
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

    const customizedDeepmerge = deepmergeCustom({
      enableImplicitDefaultMerging: true,
      mergeRecords: () => undefined,
      mergeArrays: () => undefined,
      mergeSets: () => undefined,
      mergeMaps: () => undefined,
      mergeOthers: () => undefined,
    });

    const merged = customizedDeepmerge(x, y);

    expect(merged).toStrictEqual(expected);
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

    const customizedDeepmerge = deepmergeCustom({
      mergeRecords: (value, utils) => utils.actions.defaultMerge,
      mergeArrays: (value, utils) => utils.actions.defaultMerge,
      mergeSets: (value, utils) => utils.actions.defaultMerge,
      mergeMaps: (value, utils) => utils.actions.defaultMerge,
      mergeOthers: (value, utils) => utils.actions.defaultMerge,
    });

    const merged = customizedDeepmerge(x, y);

    expect(merged).toStrictEqual(expected);
  });

  it("skip property", () => {
    const x = {
      foo: { bar: 1, baz: 2, qux: ["a"] },
      bar: [1, 2, 3],
    };
    const y = {
      foo: { bar: 3, baz: 4, qux: ["b"] },
      bar: [4, 5, 6],
    };

    const expected = {
      foo: { baz: 4, qux: ["a", "b"] },
      bar: [1, 2, 3, 4, 5, 6],
    };

    const customizedDeepmerge = deepmergeCustom({
      mergeOthers: (value, utils, meta) => (meta?.key === "bar" ? utils.actions.skip : utils.actions.defaultMerge),
    });

    const merged = customizedDeepmerge(x, y);

    expect(merged).toStrictEqual(expected);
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

    const customizedDeepmerge = deepmergeCustom<
      unknown,
      {
        DeepMergeOthersURI: "CustomOthers3";
      }
    >({
      mergeOthers: (values, utils, meta) => {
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
          return utils.mergeFunctions.mergeRecords(records, utils, meta);
        }
        return utils.actions.defaultMerge;
      },
    });

    const merged = customizedDeepmerge(x, y);

    expect(merged).toStrictEqual(expected);
  });

  it(`null can be filtered out`, () => {
    const x = { key1: { subkey1: `one` } };
    const y = { key1: null };
    const z = { key1: { subkey2: `two` } };

    const expected = { key1: { subkey1: `one`, subkey2: `two` } };

    const customizedDeepmerge = deepmergeCustom<
      unknown,
      {
        DeepMergeFilterValuesURI: "CustomFilterValues1";
      }
    >({
      filterValues(values) {
        return values.filter((value) => value !== null);
      },
    });

    const merged = customizedDeepmerge(x, y, z);

    expect(merged).toStrictEqual(expected);
  });

  it(`filtered out nothing`, () => {
    const x = { key1: { subkey1: `one` } };
    const y = { key1: undefined };
    const z = { key1: { subkey2: `two` } };

    const expected = { key1: { subkey2: `two` } };

    const customizedDeepmerge = deepmergeCustom<
      unknown,
      {
        DeepMergeFilterValuesURI: DeepMergeNoFilteringURI;
      }
    >({
      filterValues: false,
    });

    const merged = customizedDeepmerge(x, y, z);

    expect(merged).toStrictEqual(expected);
  });

  it("custom mergeCircularReferences function", () => {
    const customizedDeepmerge = deepmergeCustom({
      mergeCircularReferences: (values: any, cyclicDepths: any) => `[CIRCULAR_DEPTH_${cyclicDepths[0]}]`,
    });

    const a = { foo: 1 } as any;
    a.self = a;

    const b = { bar: 2 } as any;
    b.self = b;

    const merged: any = customizedDeepmerge(a, b);

    expect(merged.foo).toBe(1);
    expect(merged.bar).toBe(2);
    expect(merged.self).toBe("[CIRCULAR_DEPTH_1]");
  });

  it("throws beyond maxDepth by default", () => {
    const customizedDeepmerge = deepmergeCustom({
      maxDepth: 1,
    });

    const a = { a: 1, nested: { x: 1, y: 2 } };
    const b = { b: 2, nested: { y: 3, z: 4 } };

    expect(() => customizedDeepmerge(a, b)).toThrow(DeepMergeMaxDepthError);
  });

  it("stops merging beyond maxDepth with onMaxDepth", () => {
    const customizedDeepmerge = deepmergeCustom({
      maxDepth: 1,
      onMaxDepth: (_values, utils) => utils.actions.defaultMerge,
    });

    const a = { a: 1, nested: { x: 1, y: 2 } };
    const b = { b: 2, nested: { y: 3, z: 4 } };

    const merged = customizedDeepmerge(a, b);
    expect(merged).toStrictEqual({
      a: 1,
      b: 2,
      nested: { y: 3, z: 4 },
    });
  });

  it("falls back to the default merge when onMaxDepth returns skip at the cap", () => {
    const merged = deepmergeCustom({
      maxDepth: 0,
      onMaxDepth: (_values, utils) => utils.actions.skip,
    })({ a: 0 }, { a: 1 });

    expect(merged).toStrictEqual({ a: 1 });
  });

  it("prevents stack overflow on deeply nested object with maxDepth", () => {
    const customizedDeepmerge = deepmergeCustom({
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
        expect(() => deepmergeCustom({}, { hierarchy } as any)).toThrow(TypeError);
      }
      expect(deepmergeCustom({}, { hierarchy: [] } as any)).toBeTypeOf("function");
    });

    it("falls back to default merge functions when non-function / non-false values are provided", () => {
      const customized = deepmergeCustom({
        mergeRecords: "invalid",
        mergeArrays: 123,
      } as any);

      expect(customized({ a: 1 }, { b: 2 })).toStrictEqual({ a: 1, b: 2 });
      expect(customized([1, 2], [3, 4])).toStrictEqual([1, 2, 3, 4]);
    });

    it("falls back to default maxDepth and filterValues when invalid", () => {
      const customized = deepmergeCustom({
        filterValues: "invalid",
        maxDepth: -1,
      } as any);

      expect(customized({ a: 1, b: 2 }, { b: undefined })).toStrictEqual({ a: 1, b: 2 });
    });

    it("falls back to the default metaDataUpdater when the option is not a function", () => {
      let mut_seenHierarchy: unknown;
      const customized = deepmergeCustom({
        metaDataUpdater: "invalid" as any,
        mergeOthers: (values, utils, meta) => {
          mut_seenHierarchy = meta?.hierarchy;
          return utils.defaultMergeFunctions.mergeOthers(values);
        },
      });

      expect(customized({ a: { b: 1 } }, { a: { c: 2 } })).toStrictEqual({ a: { b: 1, c: 2 } });
      // A no-op updater would leave this undefined; the default one records the level.
      expect(mut_seenHierarchy).toHaveLength(2);
    });
  });

  it("deeply merges map values", () => {
    const map1 = new Map([["key1", { a: 1 }]]);
    const map2 = new Map([["key1", { b: 2 }]]);

    const expected = new Map([["key1", { a: 1, b: 2 }]]);

    const merged = deepmerge(map1, map2);

    expect(merged).toStrictEqual(expected);
  });

  it("lets mergeOthers skip map entries", () => {
    const merged = deepmergeCustom({
      mergeOthers: (_values, utils) => utils.actions.skip,
    })(new Map([["a", 1]]), new Map([["a", 2]]));

    expect(merged).toStrictEqual(new Map());
  });

  it("lets mergeOthers skip record entries in the general path", () => {
    const merged = deepmergeCustom({
      mergeOthers: (_values, utils) => utils.actions.skip,
    })({ a: 1 }, { a: 2 }, { a: 3 });

    expect(merged).toStrictEqual({});
  });

  const capMap = (values: ReadonlyArray<unknown>, utils: any) =>
    values[0] instanceof Map && values[0].has("next") ? "capped" : utils.actions.defaultMerge;

  it("keeps the custom mergeRecords argument count unchanged", () => {
    let mut_argumentCount = 0;
    deepmergeCustom({
      mergeRecords(values, utils, meta) {
        mut_argumentCount = arguments.length;
        return utils.defaultMergeFunctions.mergeRecords(values, utils, meta);
      },
    })({ a: 1 }, { b: 2 });

    expect(mut_argumentCount).toBe(3);
  });

  it("throws at the maxDepth 0 boundary", () => {
    const source = { a: 1 };
    expect(() => deepmergeCustom({ maxDepth: 0 })({ a: 0 }, source)).toThrow(DeepMergeMaxDepthError);
    expect(deepmergeCustom({ maxDepth: 0, onMaxDepth: () => source })({ a: 0 }, source)).toBe(source);
  });

  it("bounds deep merges when numeric root metadata is non-finite", () => {
    for (const root of [NaN, -Infinity, -1e16]) {
      const chain = makeDeepChain(10_000);
      expect(() => deepmergeCustom({ maxDepth: 2 }, root as any)(chain, chain)).toThrow(DeepMergeMaxDepthError);
    }
  });

  it("caps deep maps with default metadata", () => {
    const chain = makeDeepMapChain(10_000);
    const merged: any = deepmergeCustom({ maxDepth: 2, onMaxDepth: capMap })(chain, chain);

    expect(merged.get("next").get("next")).toBe("capped");
    expect(getMapChainDepth(merged)).toBe(2);
  });

  it("uses onMaxDepth instead of mergeOthers at the cap", () => {
    const chain = makeDeepChain(10_000);
    let mut_capMeta: { readonly key?: unknown; readonly hierarchy?: ReadonlyArray<unknown> } | undefined;
    const merged: any = deepmergeCustom({
      maxDepth: 2,
      mergeOthers: () => "ordinary",
      onMaxDepth: (_values, _utils, meta) => {
        mut_capMeta = meta;
        return "capped";
      },
    })(chain, chain);

    expect(merged.next.next).toBe("capped");
    expect(mut_capMeta?.key).toBe("next");
    expect(mut_capMeta?.hierarchy).toHaveLength(2);
  });

  it("propagates errors thrown by onMaxDepth", () => {
    const chain = makeDeepChain(10_000);
    expect(() =>
      deepmergeCustom({
        maxDepth: 2,
        onMaxDepth: () => {
          throw new Error("depth cap reached");
        },
      })(chain, chain),
    ).toThrow("depth cap reached");
  });

  it("falls back to default behavior when onMaxDepth returns defaultMerge", () => {
    const chain = makeDeepChain(10_000);
    const merged: any = deepmergeCustom({
      maxDepth: 2,
      onMaxDepth: (_values, utils) => utils.actions.defaultMerge,
    })(chain, chain);

    expect(typeof merged.next.next).toBe("object");
  });

  it("falls back to default behavior when implicit-only onMaxDepth returns undefined", () => {
    const chain = makeDeepChain(10_000);
    const merged: any = deepmergeCustom({
      maxDepth: 2,
      enableImplicitDefaultMerging: true,
      onMaxDepth: () => undefined,
    })(chain, chain);

    expect(typeof merged.next.next).toBe("object");
  });

  it("keeps an undefined onMaxDepth result when implicit merging is off", () => {
    const chain = makeDeepChain(10_000);
    const merged: any = deepmergeCustom({ maxDepth: 2, onMaxDepth: () => undefined })(chain, chain);

    expect(merged.next.next).toBeUndefined();
  });

  it("lets mismatched container kinds bypass the cap", () => {
    expect(deepmergeCustom({ maxDepth: 0, onMaxDepth: () => "unexpected" })({ a: 0 }, [1, 2])).toStrictEqual([1, 2]);
    expect(deepmergeCustom({ maxDepth: 0, onMaxDepth: () => "unexpected" })([1, 2], { a: 0 })).toStrictEqual({ a: 0 });
  });

  it("ignores a non-function onMaxDepth option", () => {
    const chain = makeDeepChain(10_000);
    expect(() =>
      deepmergeCustom({
        maxDepth: 2,
        onMaxDepth: "invalid",
      } as any)(chain, chain),
    ).toThrow(DeepMergeMaxDepthError);
  });
});
