import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Package root: `lib/paths.js` → one level up. */
export const PLUGIN_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

export const RESOURCES = join(PLUGIN_ROOT, "resources");

export const DASHBOARD_ASSETS = join(RESOURCES, "dashboard");
