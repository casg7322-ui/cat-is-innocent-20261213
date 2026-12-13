// One Image: The Cat Is Innocent — entry program.
//
// Writes the shipped cat picture to $MAKEFUN_OUTPUT_DIR/entry.png.
// The picture (cat.png) was generated for this bounty: a black cat
// sits prim and serene, eyes closed, chin lifted high, front paws
// neatly together, acting perfectly blameless — while one long
// stretchy strand of melted cheese runs from the corner of its
// closed mouth diagonally down to an open pizza box on the floor,
// where a pepperoni pizza is missing a slice. The cat denies
// everything; the cheese pull confesses.
//
// Rules this program follows:
// - writes ONLY inside the output directory (the grader mounts the
//   repository read-only, so any other write would crash the run);
// - no network, no randomness, no clock: two runs are byte-identical;
// - validates the shipped PNG strictly and fails loudly (non-zero
//   exit) instead of emitting a bad artifact.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const EXPECTED_WIDTH = 1024;
const EXPECTED_HEIGHT = 1024;
const MAX_BYTES = 1_048_576; // 1 MiB gate

function fail(message: string): never {
  console.error(`entry: ${message}`);
  process.exit(1);
}

// The image ships beside this file in the repository. Resolve it
// relative to the script first so the run does not depend on the
// caller's working directory; fall back to the working directory.
function findCatPng(): string {
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const besideScript = join(scriptDir, "cat.png");
  if (existsSync(besideScript)) return besideScript;
  const inCwd = join(process.cwd(), "cat.png");
  if (existsSync(inCwd)) return inCwd;
  return fail("cat.png not found beside main.ts or in the working directory");
}

function validatePng(png: Buffer): void {
  if (png.length < PNG_SIGNATURE.length + 8) {
    fail(`cat.png is only ${png.length} bytes, too small to be a PNG`);
  }
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (png[i] !== PNG_SIGNATURE[i]) {
      fail("cat.png does not start with the PNG signature");
    }
  }
  if (png.length > MAX_BYTES) {
    fail(`cat.png is ${png.length} bytes, over the 1 MiB gate`);
  }

  // The first chunk must be IHDR: 4-byte length, "IHDR", then width
  // and height as big-endian uint32, bit depth, color type,
  // compression, filter and interlace bytes.
  const ihdrType = png.toString("ascii", 12, 16);
  if (ihdrType !== "IHDR") {
    fail(`cat.png first chunk is "${ihdrType}", expected "IHDR"`);
  }
  // IHDR data is always exactly 13 bytes; a different declared
  // length means the header fields below cannot be trusted.
  const ihdrLength = png.readUInt32BE(8);
  if (ihdrLength !== 13) {
    fail(`cat.png IHDR length is ${ihdrLength}, expected 13`);
  }
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  if (width !== EXPECTED_WIDTH || height !== EXPECTED_HEIGHT) {
    fail(
      `cat.png is ${width}x${height}, expected ${EXPECTED_WIDTH}x${EXPECTED_HEIGHT}`,
    );
  }
  const bitDepth = png[24];
  if (bitDepth !== 8) {
    fail(`cat.png bit depth is ${bitDepth}, expected 8`);
  }
  const colorType = png[25];
  if (![0, 2, 3, 4, 6].includes(colorType)) {
    fail(`cat.png color type ${colorType} is not a valid PNG color type`);
  }
  const interlace = png[28];
  if (interlace !== 0 && interlace !== 1) {
    fail(`cat.png interlace byte ${interlace} is invalid`);
  }
  // Hardening pass: PNG defines compression method 0 (deflate) and
  // filter method 0 as the only legal values; any other byte means
  // the file is not a standards-compliant PNG even if its chunk
  // stream happens to walk cleanly.
  const compression = png[26];
  if (compression !== 0) {
    fail(`cat.png compression byte ${compression} is invalid`);
  }
  const filter = png[27];
  if (filter !== 0) {
    fail(`cat.png filter byte ${filter} is invalid`);
  }

  validateChunkStream(png);
}

// Walk every PNG chunk: each 4-byte length must fit inside the file,
// image data must be present, and the stream must end with IEND at
// exactly the last byte — no truncation, no trailing garbage.
function validateChunkStream(png: Buffer): void {
  let offset = PNG_SIGNATURE.length;
  let chunkIndex = 0;
  let sawIdat = false;
  let sawIend = false;

  while (offset < png.length) {
    if (offset + 8 > png.length) {
      fail(`cat.png chunk ${chunkIndex} header runs past end of file`);
    }
    const length = png.readUInt32BE(offset);
    const type = png.toString("ascii", offset + 4, offset + 8);
    const chunkEnd = offset + 8 + length + 4; // header + data + CRC
    if (chunkEnd > png.length) {
      fail(
        `cat.png chunk ${chunkIndex} ("${type}", ${length} bytes) runs past end of file`,
      );
    }
    if (chunkIndex === 0 && type !== "IHDR") {
      fail(`cat.png first chunk is "${type}", expected "IHDR"`);
    }
    if (type === "IDAT") sawIdat = true;
    if (type === "IEND") {
      sawIend = true;
      if (chunkEnd !== png.length) {
        fail("cat.png has trailing bytes after IEND");
      }
    }
    offset = chunkEnd;
    chunkIndex++;
  }

  if (!sawIdat) fail("cat.png has no IDAT chunk (no image data)");
  if (!sawIend) fail("cat.png has no IEND chunk (truncated file)");
}

function main(): void {
  const assetPath = findCatPng();
  const png = readFileSync(assetPath);
  validatePng(png);

  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, "entry.png"), png);
}

main();
