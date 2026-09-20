import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runCompiledTestSuite } from "./lib/compiled-test-runner.mjs";

process.exitCode = runCompiledTestSuite({
  repositoryRoot: resolve(fileURLToPath(new URL("..", import.meta.url))),
  tempPrefix: "mypick-round2-tests-",
  project: "scripts/tsconfig.round2-mypick-tests.json",
  emittedTestFiles: ["scripts/round2-mypick.test.js"],
  moduleAliases: {
    "@current-project/runtime": "src/projects/equal-love/runtime.js",
  },
  testStdio: "inherit",
}).exitCode;
