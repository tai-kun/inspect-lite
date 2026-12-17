import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..", "..");
const WEBSITE_DIR = "website";

export { ROOT, WEBSITE_DIR };
