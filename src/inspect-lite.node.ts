import * as util from "node:util";

import type { InspectOptions } from "./inspect-lite.js";

export default function inspect(object: unknown, options: InspectOptions = {}): string {
  const {
    depth = Infinity,
    maxArrayLength = Infinity,
    maxStringLength = Infinity,
    ...otherOptions
  } = options;

  return util.inspect(object, {
    ...otherOptions,
    depth,
    maxArrayLength,
    maxStringLength,
  });
}
