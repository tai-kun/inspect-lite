import { test, describe } from "vite-plus/test";

import { inspect } from "../src/index.js";

describe("inspect (browser)", () => {
  test("DOM 要素を文字列化する", ({ expect }) => {
    // 準備
    const domElement = document.createElement("div");
    domElement.innerHTML = "こんにちは";

    // 実行
    const result = inspect(domElement);

    // 検証
    expect(result).toBe("<div>...</div>");
  });
});
