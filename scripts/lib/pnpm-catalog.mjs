import { readFileSync } from "node:fs";

function unquote(value) {
  const trimmed = value.trim();
  const quote = trimmed.at(0);

  if (trimmed.length >= 2 && (quote === '"' || quote === "'") && trimmed.at(-1) === quote) {
    return trimmed.slice(1, -1);
  }

  return trimmed;
}

function parseCatalog(content) {
  const entries = new Map();
  let inCatalog = false;

  for (const line of content.split(/\r?\n/u)) {
    if (!inCatalog) {
      inCatalog = /^catalog:/u.test(line);
      continue;
    }

    if (/^\S/u.test(line)) {
      break;
    }

    const match = /^ {2}(?<name>[^:]+?) *: *(?<version>\S+)(?: +#.*)?$/u.exec(line);

    if (match !== null) {
      entries.set(unquote(match.groups.name), unquote(match.groups.version));
    }
  }

  return entries;
}

function readCatalog(path) {
  return parseCatalog(readFileSync(path, "utf8"));
}

function readCatalogVersion(path, name) {
  return readCatalog(path).get(name);
}

export { unquote, readCatalog, parseCatalog, readCatalogVersion };
