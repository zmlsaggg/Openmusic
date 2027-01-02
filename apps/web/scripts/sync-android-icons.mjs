/**
 * Copies the generated launcher icon set from `src-tauri/icons/android` into the
 * Android project produced by `tauri android init`.
 *
 * The CLI normally copies these itself, but it only runs on `init`, and the
 * project lives in `gen/` (regenerated on every CI build). Re-copying here keeps
 * the APK's launcher icon in sync with the desktop icon no matter what the
 * generator template ships with.
 */
import { copyFile, mkdir, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const source = resolve(here, "..", "src-tauri/icons/android");
const target = resolve(here, "..", "src-tauri/gen/android/app/src/main/res");

if (!existsSync(source)) {
  console.log("[icons] src-tauri/icons/android is missing — nothing to sync");
  process.exit(0);
}

if (!existsSync(target)) {
  console.log("[icons] Android project is not generated yet — nothing to sync");
  process.exit(0);
}

let copied = 0;

for (const bucket of await readdir(source, { withFileTypes: true })) {
  if (!bucket.isDirectory()) continue;

  const from = join(source, bucket.name);
  const to = join(target, bucket.name);

  for (const file of await readdir(from, { withFileTypes: true })) {
    if (!file.isFile()) continue;
    await mkdir(to, { recursive: true });
    await copyFile(join(from, file.name), join(to, file.name));
    copied += 1;
  }
}

console.log(`[icons] synced ${copied} launcher icon file(s) into the Android project`);
