/**
 * The error thrown when the merge depth exceeds the configured `maxDepth`.
 *
 * Extends {@link RangeError} so generic error handling that expects a value
 * outside its allowed range still catches it, while
 * `instanceof DeepMergeMaxDepthError` lets callers detect this specific
 * condition.
 */
export class DeepMergeMaxDepthError extends RangeError {
  public override name = "DeepMergeMaxDepthError";

  /**
   * The maximum merge depth that was exceeded.
   */
  public readonly maxDepth: number;

  /**
   * Create the error for an exceeded maximum merge depth.
   *
   * @param maxDepth - The maximum merge depth that was exceeded.
   */
  public constructor(maxDepth: number) {
    super(
      `The maximum merge depth of ${maxDepth} was exceeded. Increase the \`maxDepth\` option to merge deeper values.`,
    );
    this.maxDepth = maxDepth;
  }
}
