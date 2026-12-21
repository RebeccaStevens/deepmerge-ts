export function areAllNumbers(values: ReadonlyArray<unknown>): values is ReadonlyArray<number> {
  return values.every((value) => typeof value === "number");
}

export function hasProp<T, K extends PropertyKey>(value: T, prop: K): value is T & Record<K, unknown> {
  return typeof value === "object" && value !== null && prop in (value as object);
}

/**
 * Make an acyclic chain of `depth` `{ next }` records.
 *
 * @param depth - The length of the chain.
 * @returns The chain.
 */
export function makeDeepChain(depth: number): any {
  let mut_chain: any = { leaf: "end" };
  for (let mut_index = 0; mut_index < depth; mut_index++) {
    mut_chain = { next: mut_chain };
  }
  return mut_chain;
}

/**
 * Make an acyclic chain of `depth` `{ next }` maps.
 *
 * @param depth - The length of the chain.
 * @returns The chain.
 */
export function makeDeepMapChain(depth: number): Map<unknown, unknown> {
  let mut_chain: Map<unknown, unknown> = new Map([["leaf", "end"]]);
  for (let mut_index = 0; mut_index < depth; mut_index++) {
    mut_chain = new Map([["next", mut_chain]]);
  }
  return mut_chain;
}

/**
 * Make a pair where one value has a self-reference at `self` and the other has an acyclic chain there.
 *
 * @param depth - The length of the acyclic chain.
 * @returns The two values.
 */
export function makeCyclicDeepPair(depth: number): { cyclic: any; deep: any } {
  const cyclic: any = {};
  cyclic.self = cyclic;
  return { cyclic, deep: { self: makeDeepChain(depth) } };
}

/**
 * Walk a `{ next }` chain to its end.
 *
 * @param value - The chain.
 * @returns The chain depth and its terminal value.
 */
export function getChainEnd(value: unknown): { depth: number; end: unknown } {
  let mut_depth = 0;
  let mut_current: unknown = value;
  while (hasProp(mut_current, "next")) {
    mut_depth++;
    mut_current = mut_current.next;
  }
  return { depth: mut_depth, end: mut_current };
}

/**
 * Count the `"next"` entries in a map chain.
 *
 * @param value - The chain.
 * @returns The chain depth.
 */
export function getMapChainDepth(value: unknown): number {
  let mut_chainDepth = 0;
  let mut_current: unknown = value;
  while (mut_current instanceof Map && mut_current.has("next")) {
    mut_chainDepth++;
    mut_current = mut_current.get("next");
  }
  return mut_chainDepth;
}
