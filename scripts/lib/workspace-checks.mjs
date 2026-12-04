function sameStringSet(a, b) {
  if (a.length !== b.length) {
    return false;
  }

  const sortedA = a.toSorted();
  const sortedB = b.toSorted();

  return sortedA.every((value, index) => value === sortedB[index]);
}

function parsePnpmWorkspacePackages(content) {
  const normalized = content.replace(/^\uFEFF/u, "");
  const match = /^packages:[ \t]*/mu.exec(normalized);

  if (match === null) {
    return [];
  }

  const rest = normalized.slice(match.index + match[0].length);
  const flowStart = rest.search(/[^ \t\r\n]/u);

  if (flowStart < 0 || rest[flowStart] !== "[") {
    return [];
  }

  const flowEnd = rest.indexOf("]", flowStart);

  if (flowEnd < 0) {
    return [];
  }

  const entries = [];
  const pattern = /"(?<double>[^"]*)"|'(?<single>[^']*)'/gu;
  const flow = rest.slice(flowStart, flowEnd + 1);
  let entry;

  while ((entry = pattern.exec(flow)) !== null) {
    entries.push(entry.groups?.double ?? entry.groups?.single ?? "");
  }

  return entries;
}

export { sameStringSet, parsePnpmWorkspacePackages };
