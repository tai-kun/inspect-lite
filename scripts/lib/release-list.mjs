/**
 * @typedef {object} ReleaseEntry
 * @property {string} dir ワークスペースのディレクトリーです。
 * @property {string} name パッケージ名です。
 * @property {string} version バージョンです。
 */

function parseReleaseList(text) {
  const entries = [];

  for (const line of text.split("\n")) {
    if (line === "") {
      continue;
    }

    const [dir = "", name = "", version = ""] = line.split("\t");

    if (name === "") {
      continue;
    }

    entries.push({
      dir,
      name,
      version,
    });
  }

  return entries;
}

export { parseReleaseList };
