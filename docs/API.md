# API

## deepmerge(x, y, ...)

Merges the given inputs together using the default configuration.

Note: If the inputs aren't statically typed as a tuple (for example, when spreading an array), TypeScript cannot
determine the output type and it will be inferred as `unknown`.

## deepmergeInto(target, value, ...)

Mutate the target by merging the other inputs into it using the default configuration.

If the root merge step produces a replacement instead of mutating the target (for example the `maxDepth` cap or a
custom merge function assigning the root reference), the replacement is written back into the target in place. See
[Root write-back restrictions](#root-write-back-restrictions) for the exact rules.

The target is mutated incrementally: if a merge function or the depth cap throws, it may already contain part of the
merge result. Discard it, or provide `onMaxDepth` to handle the cap without throwing.

## Depth tracking with custom merge functions

The current depth is derived from `meta`: the meta data updater grows `meta.hierarchy` by one entry per nested merge
step, so `meta.hierarchy.length` is the nested depth. The default updater authoritatively updates the hierarchy on
full merge steps (and preserves it on partial updates), so the cap stays in effect regardless of what a custom
`metaDataUpdater` returns.

When a nested depth reaches `maxDepth`, deepmerge-ts stops descending and throws a `DeepMergeMaxDepthError` (a
`RangeError` subclass carrying the `maxDepth` that was reached). Provide `onMaxDepth` to handle the cap instead: it
can return a replacement value (or, for `deepmergeInto`, assign one to `target.value`), throw its own error, or return
`utils.actions.defaultMerge` for last-wins. `maxDepth: 0` caps at the root, and `Infinity` disables the cap. The
fast-unsafe variants do not enforce `maxDepth`.

The cap is checked after the cheap cyclic checks. Steps that return before it (a single non-cyclic value, or values of
mismatched container kinds when the first value is a container) use `mergeOthers` without consulting the cap
(last-wins by default); same-kind values at the cap, including leaf values, are handled by `onMaxDepth` or throw. A
single cyclic value resolves to its ancestor before the cap.

The default circular-reference walk is an exception: it still applies the cap to nested records (including a single
record), because walking that tail unbounded would overflow the stack. Custom `mergeCircularReferences` functions, and
custom merge functions that re-enter `utils.deepmerge` or `utils.deepmergeInto`, must bound their own recursion.

Restrictions (checked at setup where possible, otherwise your responsibility):

- `rootMetaData.hierarchy` must be an array of entries that each have a `parents` array. It is validated when the
  customized function is created (`TypeError` otherwise).
- The built-in hierarchy is generated automatically and overwrites any `hierarchy` returned by a custom
  `metaDataUpdater`. Do not mutate the meta data you receive: replacing its hierarchy array or changing its length is
  reported as a `TypeError` (mutating entries in place is not detected).
- `maxDepth` must be a non-negative number; `Infinity` disables the cap. `NaN`, negative or non-number values fall
  back to `1000`.

From `onMaxDepth`, returning `utils.actions.skip`, or `undefined` when `enableImplicitDefaultMerging` is set, also
falls back to last-wins merging. For `deepmergeInto`, `target.value` starts as an empty container when the target lacks
the key, assigning `utils.actions.defaultMerge` to it also falls back, and a returned replacement value is ignored.

## Root write-back restrictions

The write-back keeps the target's identity, so a replacement is applied only when it can be applied completely:

- The replacement must be an object of the same container kind as the target (record, array, map or set). A primitive,
  `null`, a different kind, or a non-container object is dropped.
- Record and array targets must be extensible and have no locked (non-configurable) keys; map and set targets are
  refilled even when sealed, since their contents live in internal slots.
- Copied record and array properties are always writable data properties; only the `enumerable` flag is kept from the
  replacement.
- Proxy or host-object targets may still be partially written.

## deepmergeCustom(options[, rootMetaData])

Generate a customized `deepmerge` function using the given options. The returned function works just like `deepmerge`
except it uses the customized configuration.

### options

The following options can be used to customize the deepmerge function.\
All these options are optional.

#### `mergeRecords`

Type: `false | (values: ReadonlyArray<Readonly<Record<PropertyKey, unknown>>>, utils: DeepMergeUtils, meta: M | undefined) => unknown`

If `false`, records won't be merged. If set to a function, that function will be used to merge records.

Note: Records are "vanilla" objects (e.g. `{ foo: "hello", bar: "world" }`).

#### `mergeArrays`

Type: `false | (values: ReadonlyArray<ReadonlyArray<unknown>>, utils: DeepMergeUtils, meta: M | undefined) => unknown`

If `false`, arrays won't be merged. If set to a function, that function will be used to merge arrays.

#### `mergeMaps`

Type: `false | (values: ReadonlyArray<Readonly<ReadonlyMap<unknown, unknown>>>, utils: DeepMergeUtils, meta: M | undefined) => unknown`

If `false`, maps won't be merged. If set to a function, that function will be used to merge maps.

#### `mergeSets`

Type: `false | (values: ReadonlyArray<Readonly<ReadonlySet<unknown>>>, utils: DeepMergeUtils, meta: M | undefined) => unknown`

If `false`, sets won't be merged. If set to a function, that function will be used to merge sets.

#### `mergeCircularReferences`

Type: `false | (values: ReadonlyArray<unknown>, cyclicDepths: ReadonlyArray<number>, utils: DeepMergeUtils, meta: M | undefined) => unknown` <!-- markdownlint-disable-line MD013 -->

If `false`, circular references won't be resolved. If set to a function, that function will be used to merge
circular references.

#### `mergeOthers`

Type: `(values: ReadonlyArray<unknown>, utils: DeepMergeUtils, meta: M | undefined) => unknown`

If set to a function, that function will be used to merge everything else.

Note: This includes merging mixed types, such as merging a map with an array.

#### `enableImplicitDefaultMerging`

Type: `boolean`

If `true`, returning `undefined` from a custom merge function will implicitly fallback to default merging.

#### `filterValues`

Type: `false | (values: ReadonlyArray<unknown>, meta: M | undefined) => ReadonlyArray<unknown>`

If `false`, no values will be filtered out. If set to a function, that function will be used to filter values.
By default, `undefined` values will be filtered out (`null` values will be kept).

#### `maxDepth`

Type: `number`

The maximum recursion depth to merge to (defaults to `1000`). Prevents stack exhaustion when merging untrusted input.
See [Depth tracking with custom merge functions](#depth-tracking-with-custom-merge-functions).

#### `onMaxDepth`

Type: `(values: ReadonlyArray<unknown>, utils: DeepMergeUtils, meta: M | undefined) => unknown` <!-- markdownlint-disable-line MD013 -->

Called when `maxDepth` is reached, instead of throwing. Return a replacement value, throw, or return
`utils.actions.defaultMerge` for last-wins merging. See
[Depth tracking with custom merge functions](#depth-tracking-with-custom-merge-functions) for the other fallback rules.

#### `metaDataUpdater`

Type: `(previousMeta: (M & DeepMergeBuiltInMetaData) | undefined, mergeInfo: Readonly<Partial<MI>>) => M` <!-- markdownlint-disable-line MD013 -->

A function used to generate/update the meta data passed down the merge tree. It receives the previous meta data and
information about the current merge step and returns the meta data passed to the merge functions for that step. At the
root the previous meta data is `rootMetaData` or `undefined`; the built-in fields are composed automatically and take
precedence over same-named custom fields, so cycle detection and depth limits keep working. `M` must be a plain object
type (use a type alias rather than an `interface`).

### `rootMetaData`

Type: `DeepMergeBuiltInMetaData` (or your custom metadata type)

The given meta data value will be passed to the root level merge.

### DeepMergeUtils

This is a set of utility functions that are made available to your custom merge functions.

#### `mergeFunctions`

These are all the merge functions being used to perform the deepmerge.\
These will be the custom merge functions you gave, or the default merge functions for options you didn't customize.
If an option was set to `false`, its merge function is `mergeOthers`.

#### `defaultMergeFunctions`

These are all the merge functions that the default, non-customized `deepmerge` function uses.

#### `metaDataUpdater`

This function is used to update the meta data. Call it with the previous meta data and the current merge info; it
returns the updated meta data. Built-in fields are added automatically to whatever it returns.

#### `deepmerge`

This is your top level customized `deepmerge` function.

Note: Be careful when calling this as it is really easy to end up in an infinite loop.

#### `useImplicitDefaultMerging`

States whether or not implicit default merging is in use.

#### `filterValues`

The function used to filter values, if configured.

#### `maxDepth`

The configured maximum recursion depth limit (`Infinity` in the fast-unsafe variants, which do not enforce it).

#### `onMaxDepth`

The configured cap handler, if provided.

#### `actions`

Contains symbols that can be used to tell `deepmerge-ts` to perform a special action. `actions.defaultMerge` falls back
to the default merge behavior; `actions.skip` skips merging the current value (at the max-depth cap it falls
back to last-wins instead).

## deepmergeIntoCustom(options[, rootMetaData])

Generate a customized `deepmergeInto` function using the given options. The returned function works just like
`deepmergeInto` except it uses the customized configuration; unlike `deepmergeInto`, it does not assert the target's
type.

### options

The following options can be used to customize the deepmerge function.\
All these options are optional.

#### `mergeRecords`

Type: `false | (target: DeepMergeValueReference<Record<PropertyKey, unknown>>, values: ReadonlyArray<Readonly<Record<PropertyKey, unknown>>>, utils: DeepMergeIntoUtils, meta: M | undefined) => void | symbol` <!-- markdownlint-disable-line MD013 -->

If `false`, records won't be merged. If set to a function, that function will be used to merge records by mutating
`target.value`.

Note: Records are "vanilla" objects (e.g. `{ foo: "hello", bar: "world" }`).

#### `mergeArrays`

Type: `false | (target: DeepMergeValueReference<unknown[]>, values: ReadonlyArray<ReadonlyArray<unknown>>, utils: DeepMergeIntoUtils, meta: M | undefined) => void | symbol` <!-- markdownlint-disable-line MD013 -->

If `false`, arrays won't be merged. If set to a function, that function will be used to merge arrays by mutating
`target.value`.

#### `mergeMaps`

Type: `false | (target: DeepMergeValueReference<Map<unknown, unknown>>, values: ReadonlyArray<Readonly<ReadonlyMap<unknown, unknown>>>, utils: DeepMergeIntoUtils, meta: M | undefined) => void | symbol` <!-- markdownlint-disable-line MD013 -->

If `false`, maps won't be merged. If set to a function, that function will be used to merge maps by mutating
`target.value`.

#### `mergeSets`

Type: `false | (target: DeepMergeValueReference<Set<unknown>>, values: ReadonlyArray<Readonly<ReadonlySet<unknown>>>, utils: DeepMergeIntoUtils, meta: M | undefined) => void | symbol` <!-- markdownlint-disable-line MD013 -->

If `false`, sets won't be merged. If set to a function, that function will be used to merge sets by mutating
`target.value`.

#### `mergeCircularReferences`

Type: `false | (target: DeepMergeValueReference<unknown>, values: ReadonlyArray<object>, utils: DeepMergeIntoUtils, meta: M | undefined) => void | symbol` <!-- markdownlint-disable-line MD013 -->

If `false`, circular references won't be resolved. If set to a function, that function will be used to merge
circular references by mutating `target.value`.

#### `mergeOthers`

Type: `(target: DeepMergeValueReference<unknown>, values: ReadonlyArray<unknown>, utils: DeepMergeIntoUtils, meta: M | undefined) => void | symbol` <!-- markdownlint-disable-line MD013 -->

If set to a function, that function will be used to merge everything else by mutating `target.value`.

Note: This includes merging mixed types, such as merging a map with an array.

#### `filterValues`

Type: `false | (values: ReadonlyArray<unknown>, meta: M | undefined) => ReadonlyArray<unknown>`

If `false`, no values will be filtered out. If set to a function, that function will be used to filter values.
By default, `undefined` values will be filtered out (`null` values will be kept).

#### `maxDepth`

Type: `number`

The maximum recursion depth to merge to (defaults to `1000`). Prevents stack exhaustion when merging untrusted input.
See [Depth tracking with custom merge functions](#depth-tracking-with-custom-merge-functions).

#### `onMaxDepth`

Type: `(target: DeepMergeValueReference<unknown>, values: ReadonlyArray<unknown>, utils: DeepMergeIntoUtils, meta: M | undefined) => void | symbol` <!-- markdownlint-disable-line MD013 -->

Called when `maxDepth` is reached, instead of throwing. Assign a replacement to `target.value`, return
`utils.actions.defaultMerge` for last-wins merging, or throw. See
[Depth tracking with custom merge functions](#depth-tracking-with-custom-merge-functions) for target initialization and
other action semantics.

#### `metaDataUpdater`

Type: `(previousMeta: (M & DeepMergeBuiltInMetaData) | undefined, mergeInfo: Readonly<Partial<MI>>) => M` <!-- markdownlint-disable-line MD013 -->

A function used to generate/update the meta data passed down the merge tree. It receives the previous meta data and
information about the current merge step and returns the meta data passed to the merge functions for that step. At the
root the previous meta data is `rootMetaData` or `undefined`; the built-in fields are composed automatically and take
precedence over same-named custom fields, so cycle detection and depth limits keep working. `M` must be a plain object
type (use a type alias rather than an `interface`).

### `rootMetaData`

Type: `DeepMergeBuiltInMetaData` (or your custom metadata type)

The given meta data value will be passed to the root level merge.

### DeepMergeIntoUtils

This is a set of utility functions that are made available to your custom merge functions.

#### `mergeFunctions`

These are all the merge functions being used to perform the deepmerge.\
These will be the custom merge functions you gave, or the default merge functions for options you didn't customize.
If an option was set to `false`, its merge function is `mergeOthers`.

#### `defaultMergeFunctions`

These are all the merge functions that the default, non-customized `deepmergeInto` function uses.

#### `metaDataUpdater`

This function is used to update the meta data. Call it with the previous meta data and the current merge info; it
returns the updated meta data. Built-in fields are added automatically to whatever it returns.

#### `deepmergeInto`

This is your top level customized `deepmergeInto` function.

Note: Be careful when calling this as it is really easy to end up in an infinite loop.

#### `filterValues`

The function used to filter values, if configured.

#### `maxDepth`

The configured maximum recursion depth limit (`Infinity` in the fast-unsafe variants, which do not enforce it).

#### `onMaxDepth`

The configured cap handler, if provided.

#### `actions`

Contains symbols that can be used to tell `deepmerge-ts` to perform a special action. Only `actions.defaultMerge` is
available, which falls back to the default merge behavior.

## High-Performance "FastUnsafe" Variants

For performance-critical code where input is trusted and non-circular, we provide high-performance variants:

- `deepmergeFastUnsafe(x, y, ...)`
- `deepmergeFastUnsafeCustom(options)`
- `deepmergeIntoFastUnsafe(target, value, ...)`
- `deepmergeIntoFastUnsafeCustom(options)`

`deepmergeFastUnsafeCustom` and `deepmergeIntoFastUnsafeCustom` accept the same options as `deepmergeCustom` and
`deepmergeIntoCustom`, except `metaDataUpdater`, `maxDepth`, `mergeCircularReferences`, and `onMaxDepth` are not
available (they don't apply to the fast variants). Their option types are `DeepMergeFastUnsafeOptions` and
`DeepMergeIntoFastUnsafeOptions` respectively.

### Differences from Standard Versions

- **No circular reference detection:** Does not track object hierarchies or detect cyclic references. Circular
  structures will result in a stack overflow.
- **No recursion depth limits:** Does not enforce a `maxDepth` limit (standard versions default to 1000).
- **No metadata tracking:** Metadata updates and custom metadata tracking are bypassed, avoiding metadata object
  allocations.
- **No prototype pollution interception:** Assumes trusted data and directly assigns properties.

> [!WARNING]
> Only use these functions with **trusted, non-circular, regular data**. Regular means plain objects, arrays, maps and
> sets - no proxies, getters, sealed/frozen containers or objects with locked keys. Using them with untrusted user data
> can lead to serious security vulnerabilities:
>
> - **Prototype pollution:** Prototype pollution safeguards are omitted for speed; malicious keys like `__proto__` can
>   pollute object prototypes.
> - **Denial of Service (DoS):** Circular reference detection and recursion depth limits are disabled; cyclic input
>   can recurse indefinitely, and sufficiently deep acyclic input can exhaust the stack.
> - **Irregular containers:** The merge can throw or silently skip writes on non-writable or exotic targets.

## Utility Functions

The following utilities are also exported for use in custom merge functions.

### `getKeysOfObjects(objects)`

Returns a `Set` of all own enumerable keys (including symbol keys) of all the given objects.

### `getObjectType(value)`

Returns the `ObjectType` of the given value.

### `objectHasProperty(object, property)`

Returns whether the given object has the given own enumerable property.

### `ObjectType`

An enum of the object types `deepmerge` distinguishes between: `NOT`, `RECORD`, `ARRAY`, `SET`, `MAP`, and `OTHER`.
It is exported as a type only, so its members can't be used as values.

## Errors

### `DeepMergeMaxDepthError`

Thrown when a merge reaches `maxDepth` and no `onMaxDepth` handler is configured. It extends `RangeError` and exposes
the reached `maxDepth` on the `maxDepth` property. For `deepmergeInto` the target may already be partially merged when
this is thrown.

## Exported Types

The following types are exported for convenience.

- `DeepMergeOptions` & `DeepMergeIntoOptions`: The options accepted by `deepmergeCustom` and `deepmergeIntoCustom`.
- `DeepMergeFastUnsafeOptions` & `DeepMergeIntoFastUnsafeOptions`: The options accepted by the fast-unsafe custom
  variants.
- `DeepMergeUtils` & `DeepMergeIntoUtils`: The utils passed to custom merge functions.
- `DeepMergeFastUnsafeUtils` & `DeepMergeIntoFastUnsafeUtils`: The utils passed to fast-unsafe merge functions.
- `DeepMergeMetaData` & `DeepMergeMergeInfo` & `DeepMergeBuiltInMetaData`: Types related to the merge meta data.
- `DeepMergeFunctionsDefaults` & `DeepMergeIntoFunctionsDefaults`: The default merge functions.
- `DeepMergeFunctionsDefaultsFastUnsafe` & `DeepMergeIntoFunctionsDefaultsFastUnsafe`: The default fast-unsafe merge
  functions.
- `DeepMergeValueReference`: Wraps the value being merged into (`{ value: T }`).
- `FilterOut`: A utility type that removes a given type from a tuple.
- `ObjectType`: See [Utility Functions](#utility-functions).

The higher-kinded types used to customize return types (such as `DeepMergeHKT`, `DeepMergeLeaf`, `DeepMergeLeafURI`,
`DeepMergeFunctionsURIs`, `DeepMergeFunctionURItoKind`, `DeepMergeFunctionsDefaultURIs`, `GetDeepMergeFunctionsURIs`,
the per-kind `DeepMerge*DefaultHKT` types, and `DeepMergeNoFilteringURI`) are used in the
[custom merge docs](./deepmergeCustom.md#customizing-the-return-type).
