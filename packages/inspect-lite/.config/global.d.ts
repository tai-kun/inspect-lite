// oxlint-disable typescript/no-explicit-any
export {};

declare global {
  interface ArrayConstructor {
    isArray(arg: readonly any[] | any): arg is readonly any[];
  }
}
