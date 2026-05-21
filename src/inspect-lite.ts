import objectInspect from "object-inspect";

export type InspectOptions = typeof import("node:util") extends {
  inspect(object: unknown, options?: infer TInspectOptions): string;
}
  ? {
      readonly [P in
        | keyof TInspectOptions
        | keyof objectInspect.Options]?: P extends keyof TInspectOptions &
        keyof objectInspect.Options
        ? TInspectOptions[P] & objectInspect.Options[P]
        : P extends keyof TInspectOptions
          ? TInspectOptions[P]
          : P extends keyof objectInspect.Options
            ? objectInspect.Options[P]
            : never;
    }
  : Readonly<objectInspect.Options>;

export default function inspect(object: unknown, options: InspectOptions = {}): string {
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
