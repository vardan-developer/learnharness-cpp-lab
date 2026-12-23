import { zipSync, unzipSync } from "fflate";
import { readFile, writeFile, mkdir, lstat } from "node:fs/promises";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const manifest = JSON.parse(await readFile("dist/manifest.json"));
const entries = Object.create(null);
for (const name of [
  "manifest.json",
  manifest.main,
  manifest.backend,
  manifest.styles,
  "assets/licenses.txt",
]) {
  const file = "dist/" + name;
  assert((await lstat(file)).isFile());
  const data = await readFile(file);
  assert(data.length > 0 && data.length < 16 * 1024 * 1024);
  entries[manifest.id + "/dist/" + name] = new Uint8Array(data);
}
const bytes = zipSync(entries, { level: 9, mtime: new Date(2024, 0, 1) });
assert(bytes.length < 16 * 1024 * 1024);
assert.deepEqual(unzipSync(bytes), entries);
const name = manifest.id + "-" + manifest.version + ".zip";
if (
  await lstat("release").then(
    (s) => s.isSymbolicLink(),
    (e) => {
      if (e.code !== "ENOENT") throw e;
      return false;
    },
  )
)
  throw Error("Unsafe release directory");
await mkdir("release", { recursive: true });
await writeFile("release/" + name, bytes);
console.log(createHash("sha256").update(bytes).digest("hex"), name);
