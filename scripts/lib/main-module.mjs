import { resolve } from "node:path";

function isMainModule(moduleFilename) {
  const invoked = process.argv[1];

  if (invoked === undefined) {
    return false;
  }

  return resolve(invoked) === moduleFilename;
}

export { isMainModule };
