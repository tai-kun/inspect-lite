import objectInspect from "object-inspect";

/**
 * `inspect` 関数に渡すオプションです。Node.js の `util.inspect` と `object-inspect` の両方のオプションを受け入れます。
 */
export interface InspectOptions {
  readonly breakLength?: number | undefined;
  readonly colors?: boolean | undefined;
  readonly compact?: boolean | number | undefined;
  readonly customInspect?: boolean | undefined;
  readonly depth?: number | undefined;
  readonly getters?: "get" | "set" | boolean | undefined;
  readonly indent?: number | "\t" | null | undefined;
  readonly maxArrayLength?: number | null | undefined;
  readonly maxStringLength?: number | null | undefined;
  readonly numericSeparator?: boolean | undefined;
  readonly quoteStyle?: "single" | "double" | undefined;
  readonly showHidden?: boolean | undefined;
  readonly showProxy?: boolean | undefined;
  readonly sorted?: boolean | ((a: string, b: string) => number) | undefined;
}

/**
 * 任意の値を人間が読みやすい文字列へ変換します。
 */
export function inspect(object: unknown, options: InspectOptions = {}): string {
  const {
    depth = Infinity,
    maxStringLength = Infinity,
    ...otherOptions
  } = options as objectInspect.Options;

  return objectInspect(object, {
    ...otherOptions,
    depth,
    maxStringLength,
  });
}
