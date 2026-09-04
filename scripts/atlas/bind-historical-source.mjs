import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  HISTORICAL_EVENTS_PATH,
  validateHistoricalEvents,
} from "./historical-events.mjs";

// Run after committing source facts/contracts, including after a cherry-pick.
// The existing audit still checks physical paths, ancestry, blobs and hashes.
const commit = process.argv[2];
if (!/^[0-9a-f]{40}$/.test(commit ?? ""))
  throw new Error("Provide the full committed source SHA");
execFileSync("git", ["merge-base", "--is-ancestor", commit, "HEAD"]);
const path = "scripts/atlas/source-go-hold-receipt.v1.json";
const receipt = JSON.parse(readFileSync(path, "utf8"));
const hash = (path) => {
  const current = readFileSync(path);
  const committed = execFileSync("git", ["show", `${commit}:${path}`], {
    maxBuffer: 32 * 1024 * 1024,
  });
  if (!current.equals(committed))
    throw new Error(`Uncommitted source mismatch: ${path}`);
  return createHash("sha256").update(current).digest("hex");
};
validateHistoricalEvents(
  JSON.parse(readFileSync(HISTORICAL_EVENTS_PATH, "utf8")),
);
receipt.sourceCommit = commit;
receipt.contractFiles = receipt.contractFiles.map((entry) => ({
  ...entry,
  sha256: hash(entry.path),
}));
receipt.evidenceFiles = receipt.evidenceFiles.map((entry) => ({
  ...entry,
  sha256: hash(entry.path),
}));
for (const seed of receipt.seeds) {
  if (hash(seed.sourcePath) !== seed.sourceSha256)
    throw new Error(`Protected seed changed: ${seed.sourcePath}`);
}
receipt.historicalCatalog = {
  path: HISTORICAL_EVENTS_PATH,
  sha256: hash(HISTORICAL_EVENTS_PATH),
};
writeFileSync(path, `${JSON.stringify(receipt, null, 2)}\n`);
console.log(
  `Bound historical source to ${commit}. Run generate-public-event-projection.mjs and verify:publication-state next.`,
);
