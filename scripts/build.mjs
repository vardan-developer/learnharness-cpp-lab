import { build } from "esbuild";
import {
  readFile,
  writeFile,
  copyFile,
  mkdir,
  rm,
  lstat,
} from "node:fs/promises";

const pkg = JSON.parse(await readFile("package.json"));
const manifest = JSON.parse(await readFile("manifest.json"));
if (manifest.id !== pkg.name || manifest.version !== pkg.version)
  throw Error("Synchronize package and manifest identity.");
async function stat(path) {
  try {
    return await lstat(path);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}
if ((await stat("dist"))?.isSymbolicLink() || (await stat("dist/data")))
  throw Error("Unsafe dist directory. Preserve data outside dist.");
await rm("dist", { recursive: true, force: true });
await mkdir("dist/assets", { recursive: true });
for (const [entry, outfile, platform, format, target] of [
  ["frontend", "main.js", "browser", "esm", "es2022"],
  ["backend", "backend.cjs", "node", "cjs", "node22"],
]) {
  await build({
    entryPoints: ["src/" + entry + ".js"],
    outfile: "dist/" + outfile,
    bundle: true,
    platform,
    format,
    target,
    legalComments: "inline",
  });
}
await copyFile("src/styles.css", "dist/styles.css");
await copyFile("manifest.json", "dist/manifest.json");
await writeFile(
  "dist/assets/licenses.txt",
  (await readFile("LICENSE", "utf8")) +
    "\n\nLucide\n" +
    (await readFile("node_modules/lucide/LICENSE", "utf8")),
);
