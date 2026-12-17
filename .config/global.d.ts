// Array.isArray の型ガードで readonly 配列を扱うため、no-explicit-any を許可します。
// oxlint-disable typescript/no-explicit-any
export {};

declare global {
  interface ArrayConstructor {
    isArray(arg: readonly any[] | any): arg is readonly any[];
  }
}
