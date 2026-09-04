import { readFile } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";

// Run the same pure derivation as the app; do not duplicate creator identity rules.
async function moduleUrl(file) {
  const source = await readFile(file, "utf8");
  if (file.endsWith(".json"))
    return `data:text/javascript;base64,${Buffer.from(`export default ${source}`).toString("base64")}`;
  let compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const imports = [...compiled.matchAll(/from "(\.[^"]+)"/g)];
  for (const match of imports) {
    const dependency = path.resolve(path.dirname(file), match[1]);
    compiled = compiled.replace(
      JSON.stringify(match[1]),
      JSON.stringify(
        await moduleUrl(
          dependency.endsWith(".json") ? dependency : `${dependency}.ts`,
        ),
      ),
    );
  }
  return `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`;
}
export async function loadSongDiscoveryRoutes(root, projectId) {
  const songs = JSON.parse(
    await readFile(
      path.join(root, "src/projects", projectId, "songs.json"),
      "utf8",
    ),
  );
  const { discoveryEntries } = await import(
    await moduleUrl(path.join(root, "src/utils/songDiscovery.ts"))
  );
  const {
    RELEASE_CATALOG_PATH,
    CREATOR_CATALOG_PATH,
    getReleasePagePath,
    getCreatorPagePath,
  } = await import(await moduleUrl(path.join(root, "src/utils/songRoutes.ts")));
  const entries = discoveryEntries(songs);
  return [
    RELEASE_CATALOG_PATH,
    CREATOR_CATALOG_PATH,
    ...entries.releases.map((entry) => getReleasePagePath(entry.id)),
    ...entries.creators.map((entry) => getCreatorPagePath(entry.id)),
  ];
}
