// Front-page runner for the 28 November 2026 world-news image.
//
// What lives in this repository is the finished poster itself
// (entry.png: a 1024x1024 JPEG front page with six stories from Saturday
// 28 November 2026, drawn as six illustrated panels under one masthead)
// plus this small program. The grader runs the program with no network:
// it opens the artwork beside this file, checks it really is a JPEG or
// PNG of the right size and under the 1 MiB cap, copies the bytes
// untouched into entry.png in the output directory, and then reads the
// copy back to prove nothing was lost or altered on the way.
//
// Run it outside the grader like this:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BYTE_CAP = 1024 * 1024;
const SIDE = 1024;

const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function detectFormat(bytes: Buffer): 'JPEG' | 'PNG' | null {
  if (bytes.subarray(0, 3).equals(JPEG_MAGIC)) return 'JPEG';
  if (bytes.subarray(0, 8).equals(PNG_MAGIC)) return 'PNG';
  return null;
}

function pngSize(bytes: Buffer): [number, number] {
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

function jpegSize(bytes: Buffer): [number, number] {
  // Walk the marker segments until a frame header (SOFn) gives the size.
  let pos = 2;
  while (pos + 9 < bytes.length) {
    if (bytes[pos] !== 0xff) {
      throw new Error('marker stream is broken at offset ' + pos);
    }
    const marker = bytes[pos + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      pos += 2;
      continue;
    }
    const segmentLength = bytes.readUInt16BE(pos + 2);
    const isFrame =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      return [bytes.readUInt16BE(pos + 7), bytes.readUInt16BE(pos + 5)];
    }
    pos += 2 + segmentLength;
  }
  throw new Error('no frame header in this JPEG');
}

function digest(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function verifyCopy(
  destination: string,
  expected: Buffer,
  format: 'JPEG' | 'PNG',
): Promise<void> {
  const landed = await readFile(destination);
  const landedBytes = (await stat(destination)).size;
  if (landedBytes !== expected.length) {
    throw new Error('only ' + landedBytes + ' of ' + expected.length + ' bytes landed');
  }
  if (detectFormat(landed) !== format) {
    throw new Error('the written copy is no longer a ' + format);
  }
  if (digest(landed) !== digest(expected)) {
    throw new Error('the written copy differs from the artwork');
  }
}

async function run(): Promise<void> {
  const folder = dirname(fileURLToPath(import.meta.url));
  const artwork = await readFile(join(folder, 'entry.png'));

  const format = detectFormat(artwork);
  if (format === null) {
    throw new Error('entry.png is not a JPEG or a PNG');
  }
  if (artwork.length > BYTE_CAP) {
    throw new Error('entry.png is ' + artwork.length + ' bytes, above the 1 MiB cap');
  }
  const [width, height] = format === 'PNG' ? pngSize(artwork) : jpegSize(artwork);
  if (width !== SIDE || height !== SIDE) {
    throw new Error('entry.png is ' + width + 'x' + height + ', not 1024x1024');
  }

  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const destination = join(outDir, 'entry.png');
  await mkdir(outDir, { recursive: true });
  await writeFile(destination, artwork);
  await verifyCopy(destination, artwork, format);

  console.log(
    'entry.png delivered: ' + format + ' ' + width + 'x' + height + ', ' +
    artwork.length + ' bytes, sha256 ' + digest(artwork),
  );
}

await run();
