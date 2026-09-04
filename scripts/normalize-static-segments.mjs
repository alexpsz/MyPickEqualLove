import { createRequire } from "node:module";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const {
  convertSegmentPathToStaticExportFilename,
} = require("next/dist/shared/lib/segment-cache/segment-value-encoding.js");

/** Adapt Windows-generated segment directories to Next's client request names. */
export async function normalizeStaticSegments(outputDirectory) {
  let copied = 0;
  async function visit(directory, segmentRoot = null, segments = []) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const source = join(directory, entry.name);
      if (entry.isSymbolicLink())
        throw new Error(
          `Static export must not contain symbolic links: ${source}`,
        );
      if (entry.isDirectory()) {
        if (segmentRoot) {
          await visit(source, segmentRoot, [...segments, entry.name]);
        } else if (entry.name.startsWith("__next.")) {
          await visit(source, dirname(source), [
            entry.name.slice("__next.".length),
          ]);
        } else {
          await visit(source);
        }
      } else if (segmentRoot && entry.isFile() && entry.name.endsWith(".txt")) {
        const segmentPath = `/${[...segments, entry.name.slice(0, -4)].join("/")}`;
        const destination = join(
          segmentRoot,
          convertSegmentPathToStaticExportFilename(segmentPath),
        );
        const content = await readFile(source);
        try {
          const existing = await readFile(destination);
          if (!existing.equals(content))
            throw new Error(
              `Conflicting static segment payload: ${destination}`,
            );
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
          await writeFile(destination, content, { flag: "wx" });
          copied++;
        }
      }
    }
  }
  await visit(resolve(outputDirectory));
  return copied;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const outputDirectory = process.argv[2];
  if (!outputDirectory) throw new Error("Provide the static export directory");
  const count = await normalizeStaticSegments(outputDirectory);
  console.log(
    `Static segment request paths ready (${count} payloads adapted).`,
  );
}
