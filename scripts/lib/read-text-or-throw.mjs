import { readFileSync } from "node:fs";

function readTextOrThrow(path, ErrorClass = Error) {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);

    throw new ErrorClass(`${path}: ファイルを読み取れません。${detail}`, { cause: error });
  }
}

export { readTextOrThrow };
