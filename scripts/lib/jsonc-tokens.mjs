/**
 * @typedef {object} JsoncToken
 * @property {"string" | "punct"} type
 * @property {string} value
 * @property {number} start
 * @property {number} end
 */

function tokenizeJsonc(content) {
  const tokens = [];
  let index = 0;

  while (index < content.length) {
    const char = content[index];

    if (char === "/" && content[index + 1] === "/") {
      const newline = content.indexOf("\n", index + 2);
      index = newline < 0 ? content.length : newline + 1;

      continue;
    }

    if (char === "/" && content[index + 1] === "*") {
      const close = content.indexOf("*/", index + 2);
      index = close < 0 ? content.length : close + 2;

      continue;
    }

    if (char === '"') {
      const start = index;

      index++;

      while (index < content.length) {
        const current = content[index];

        if (current === "\\") {
          index += 2;
          continue;
        }

        if (current === '"') {
          index++;
          break;
        }

        index++;
      }

      const raw = content.slice(start, index);
      let value;

      try {
        value = JSON.parse(raw);
      } catch {
        value = raw.slice(1, -1);
      }

      tokens.push({
        end: index,
        type: "string",
        start,
        value,
      });
      continue;
    }

    if ("[]{}:,".includes(char)) {
      tokens.push({
        end: index + 1,
        type: "punct",
        start: index,
        value: char,
      });
    }

    index++;
  }

  return tokens;
}

export { tokenizeJsonc };
