import { readTextOrThrow } from "./read-text-or-throw.mjs";
import { ValidationError } from "./validation-error.mjs";

function readJsonFile(path) {
  const content = readTextOrThrow(path, ValidationError);
  let data;

  try {
    data = JSON.parse(content);
  } catch (error) {
    throw new ValidationError(
      `${path}: JSON として解析できません。${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new ValidationError(`${path}: JSON オブジェクトではありません。`);
  }

  return data;
}

export { readJsonFile };
