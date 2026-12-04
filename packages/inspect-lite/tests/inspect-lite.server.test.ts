import { test, describe } from "vite-plus/test";

import { inspect } from "../src/index.node.js";

function sampleFunc(): string {
  return "こんにちは";
}

describe("inspect (node)", () => {
  test("オブジェクトを文字列化する", ({ expect }) => {
    // 準備
    const object = { foo: "bar" };

    // 実行
    const result = inspect(object);

    // 検証
    expect(result).toBe("{ foo: 'bar' }");
  });

  test("関数を文字列化する", ({ expect }) => {
    // 実行
    const result = inspect(sampleFunc);

    // 検証
    expect(result).toBe("[Function: sampleFunc]");
  });

  test("既定では深いネスト・長い配列・長い文字列を省略しない", ({ expect }) => {
    // 準備
    const items = Array.from({ length: 120 }, (_, index) => index);
    const target = {
      items,
      nested: { a: { b: { c: { text: "y".repeat(200) } } } },
    };

    // 実行
    const result = inspect(target);

    // 検証
    expect(result).toContain("119");
    expect(result).toContain("y".repeat(200));
  });

  test("depth・maxArrayLength・maxStringLength オプションを反映する", ({ expect }) => {
    // 準備
    const target = {
      text: "abcdefghij",
      items: [1, 2, 3, 4, 5],
      nested: { inner: { value: 1 } },
    };

    // 実行
    const result = inspect(target, {
      depth: 1,
      maxArrayLength: 2,
      maxStringLength: 4,
    });

    // 検証
    expect(result).toContain("[Object]");
    expect(result).toContain("... 3 more items");
    expect(result).toContain("'abcd'... 6 more characters");
  });
});
