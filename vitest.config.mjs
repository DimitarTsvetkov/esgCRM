// Root-level tests (tools/). Package tests run through each package's own `vitest run`.
import { defineConfig } from "vitest/config";

export default defineConfig({ test: { include: ["tools/**/*.test.mjs"] } });
