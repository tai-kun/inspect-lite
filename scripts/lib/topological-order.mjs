/**
 * @typedef {object} WorkspaceSortInput
 * @property {string} dir ワークスペースのディレクトリーです。
 * @property {string} name パッケージ名です。
 * @property {Set<string>} dependencyNames package.json に書かれた依存パッケージ名です。
 */

function compareNames(a, b) {
  if (a < b) {
    return -1;
  }

  if (a > b) {
    return 1;
  }

  return 0;
}

/**
 * ワークスペースを依存先が先になるトポロジカル順に並べ替えます。
 * 同順位はディレクトリー名の昇順で安定させます。
 * @param {WorkspaceSortInput[]} packages 並べ替えるワークスペースです。
 * @returns {string[]} ディレクトリー名の順序です。
 * @throws {Error} 循環依存がある場合に投げます。
 */
function topologicalOrder(packages) {
  const dirByName = new Map(packages.map((pkg) => [pkg.name, pkg.dir]));
  const indegree = new Map();
  const dependents = new Map();

  for (const pkg of packages) {
    indegree.set(pkg.dir, 0);
    dependents.set(pkg.dir, new Set());
  }

  for (const pkg of packages) {
    const internalDependencies = new Set();

    for (const name of pkg.dependencyNames) {
      const dependencyDir = dirByName.get(name);

      if (dependencyDir !== undefined && dependencyDir !== pkg.dir) {
        internalDependencies.add(dependencyDir);
      }
    }

    indegree.set(pkg.dir, internalDependencies.size);
    for (const dependencyDir of internalDependencies) {
      dependents.get(dependencyDir).add(pkg.dir);
    }
  }

  // 結果を安定させるため、Kahn のアルゴリズムに名前順のタイブレークを加えます。
  let ready = [...indegree]
    .flatMap(([dir, count]) => (count === 0 ? [dir] : []))
    .toSorted(compareNames);

  const sorted = [];

  while (ready.length > 0) {
    const dir = ready.shift();
    sorted.push(dir);

    for (const dependent of dependents.get(dir)) {
      indegree.set(dependent, indegree.get(dependent) - 1);
      if (indegree.get(dependent) === 0) {
        ready = [...ready, dependent].toSorted(compareNames);
      }
    }
  }

  if (sorted.length !== packages.length) {
    const nameByDir = new Map(packages.map((pkg) => [pkg.dir, pkg.name]));
    const remaining = [...indegree]
      .flatMap(([dir, count]) => (count > 0 ? [`${dir} (${nameByDir.get(dir)})`] : []))
      .toSorted();

    throw new Error(`workspaces に循環依存があります: ${remaining.join(", ")}`);
  }

  return sorted;
}

export { topologicalOrder };
