import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..", "..");
const TEMPLATE_WEBSITE_DIR = "website";

export { ROOT, TEMPLATE_WEBSITE_DIR };
