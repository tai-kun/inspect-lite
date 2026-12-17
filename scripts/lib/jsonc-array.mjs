import { tokenizeJsonc } from "./jsonc-tokens.mjs";

/**
 * @typedef {object} JsonArrayProperty
 * @property {import("./jsonc-tokens.mjs").JsoncToken[]} tokens
 * @property {number} openTokenIndex
 * @property {number} closeTokenIndex
 * @property {number} openIndex
 * @property {number} closeIndex
 */

/**
 * @param {string} content
 * @param {string} key
 * @returns {JsonArrayProperty | undefined}
 */
function findJsonArrayProperty(content, key) {
  const tokens = tokenizeJsonc(content);

  for (let i = 0; i < tokens.length; i++) {
    const name = tokens[i];
    const colon = tokens[i + 1];
    const open = tokens[i + 2];

    if (
      name?.type !== "string" ||
      name.value !== key ||
      colon?.type !== "punct" ||
      colon.value !== ":" ||
      open?.type !== "punct" ||
      open.value !== "["
    ) {
      continue;
    }

    let depth = 0;

    for (let j = i + 2; j < tokens.length; j++) {
      const token = tokens[j];

      if (token.type !== "punct") {
        continue;
      }

      if (token.value === "[" || token.value === "{") {
        depth++;
        continue;
      }

      if (token.value === "]" || token.value === "}") {
        depth--;

        if (depth === 0) {
          if (token.value !== "]") {
            return;
          }

          return {
            tokens,
            openIndex: open.start,
            closeIndex: token.start,
            openTokenIndex: i + 2,
            closeTokenIndex: j,
          };
        }

        if (depth < 0) {
          return;
        }
      }
    }
  }
}

/**
 * @param {JsonArrayProperty} array
 * @param {string} property
 * @returns {string[]}
 */
function collectJsonStringProperty(array, property) {
  const values = [];

  for (let i = array.openTokenIndex + 1; i < array.closeTokenIndex; i++) {
    const key = array.tokens[i];
    const colon = array.tokens[i + 1];
    const value = array.tokens[i + 2];

    if (
      key?.type === "string" &&
      key.value === property &&
      colon?.value === ":" &&
      value?.type === "string"
    ) {
      values.push(value.value);
    }
  }

  return values;
}

export { findJsonArrayProperty, collectJsonStringProperty };
