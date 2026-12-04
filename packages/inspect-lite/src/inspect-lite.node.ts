import { inspect as nodeInspect } from "node:util";

import type { InspectOptions } from "./inspect-lite.js";

/**
 * 任意の値を人間が読みやすい文字列へ変換します。
 */
export function inspect(object: unknown, options: InspectOptions = {}): string {
  const {
    depth = Infinity,
    maxArrayLength = Infinity,
    maxStringLength = Infinity,
    ...otherOptions
  } = options;

  return nodeInspect(object, {
    ...otherOptions,
    depth,
    maxArrayLength,
    maxStringLength,
  });
}
