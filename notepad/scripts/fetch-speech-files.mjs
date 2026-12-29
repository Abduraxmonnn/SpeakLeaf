// Downloads the TinyASR browser engine and speech models into public/speech, so that the site serves them itself.
// Every file comes from one fixed TinyASR commit and is checked against a known SHA-256.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const COMMIT = "39021c5372df3d311c9968583c60331e03ab097b"; // keep in step with SPEECH_VERSION in src/speech/files.ts
const BASE = `https://raw.githubusercontent.com/dkaraush/tinyasr/${COMMIT}/`;
const FILES = {
  "web/tinyasr-mt-relaxed.wasm": "a129bb4e1eb5beabd3bdf544fc0491c7d3231d2f01aad5d1273eeb960dc4923f",
  "web/tinyasr-mt.wasm": "80207fee72bef4b7302531f47707c33529e33c2d49f2e6cb9b9f227e8c91676e",
  "web/tinyasr-relaxed.wasm": "02f5b68c069a71596817992adfdfeb1657e979b39fdb9463c48ecbef7acf1e1d",
  "web/tinyasr.wasm": "feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7",
  "models/silero_vad.onnx.gz": "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13",
  "models/tinypar.tpar.gz": "e8b35212b43fd673de7fd86ced813fe44a2b126132a52b1c394d227e04917f4c",
  "models/uz.tzf.gz": "525696fb30a35ca5adb5615faec55553f451b9c2aa5401b33fa15bec2ae833b6",
  "models/en-ru-uk.tzf.gz": "5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53",
};

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "speech");
const sha = (data) => createHash("sha256").update(data).digest("hex");

await mkdir(out, { recursive: true });
await Promise.all(
  Object.entries(FILES).map(async ([source, expected]) => {
    const target = path.join(out, path.basename(source));
    const existing = await readFile(target).catch(() => null);
    if (existing && sha(existing) === expected) return;
    console.log(`Downloading ${path.basename(source)}…`);
    const response = await fetch(BASE + source);
    if (!response.ok) throw new Error(`${source}: the server answered ${response.status}`);
    const data = Buffer.from(await response.arrayBuffer());
    if (sha(data) !== expected) throw new Error(`${source}: the downloaded file does not match its checksum`);
    await writeFile(`${target}.part`, data);
    await rename(`${target}.part`, target);
  }),
).catch((error) => {
  console.error(`\nCould not get the speech files. Check your internet connection and run "npm run setup" again.\n${error.message}`);
  process.exit(1);
});
console.log("Speech files are ready.");
