import { test } from "vitest";

import { inspect } from "../src/index.js";

test("オブジェクト", ({ expect }) => {
  const object = { foo: "bar" };

  const result = inspect(object);

  expect(result).toBe("{ foo: 'bar' }");
});

test("関数", ({ expect }) => {
  const func = () => "こんにちは";

  const result = inspect(func);

  expect(result).toBe("[Function: func]");
});

test("DOM 要素", ({ expect, skip }) => {
  skip(__SERVER__);

  const domElement = document.createElement("div");
  domElement.innerHTML = "こんにちは";

  const result = inspect(domElement);

  expect(result).toBe("<div>...</div>");
});
