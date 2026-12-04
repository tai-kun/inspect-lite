import { test, describe } from "vite-plus/test";

import { inspect } from "../src/index.js";

function sampleFunc(): string {
  return "こんにちは";
}

describe("inspect (default / browser)", () => {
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

  test("既定では深いネストと長い文字列を省略しない", ({ expect }) => {
    // 準備
    const deep = { a: { b: { c: { d: { e: { f: "x".repeat(200) } } } } } };

    // 実行
    const result = inspect(deep);

    // 検証
    expect(result).toContain("x".repeat(200));
  });

  test("depth と maxStringLength オプションを反映する", ({ expect }) => {
    // 準備
    const target = {
      text: "1234567890",
      nested: { value: "abcdef" },
    };

    // 実行
    const result = inspect(target, {
      depth: 1,
      maxStringLength: 4,
    });

    // 検証
    expect(result).toContain("[Object]");
    expect(result).toContain("1234");
  });
});
