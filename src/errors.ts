/**
 * The error thrown when the merge reaches the configured `maxDepth`.
 *
 * Extends {@link RangeError} so generic error handling that expects a value
 * outside its allowed range still catches it, while
 * `instanceof DeepMergeMaxDepthError` lets callers detect this specific
 * condition.
 */
export class DeepMergeMaxDepthError extends RangeError {
  public override readonly name = "DeepMergeMaxDepthError";

  /**
   * The maximum merge depth that was reached.
   */
  public readonly maxDepth: number;

  /**
   * Create the error for a reached maximum merge depth.
   *
   * @param maxDepth - The maximum merge depth that was reached.
   */
  public constructor(maxDepth: number) {
    super(
      `The maximum merge depth of ${maxDepth} was reached. Increase the \`maxDepth\` option, or provide an \`onMaxDepth\` handler, to merge deeper values.`,
    );
    this.maxDepth = maxDepth;
  }
}
