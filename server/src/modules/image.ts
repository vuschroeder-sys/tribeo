import { crc32 } from "node:zlib";
import { CoreError } from "../core/errors.ts";
import type { Image } from "../core/services.ts";

export const MAX_IMAGE_BYTES = 5_000_000;
/** For operations that take a picture: Base64 makes it a third longer, and the rest needs room too. */
export const MAX_IMAGE_BODY_BYTES = Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 100_000;
/** A small file can unpack into a picture that fills a phone's memory. */
const MAX_PIXELS = 50_000_000;

/**
 * Checks by its content that a file is a JPEG, PNG or WebP picture and copies only the parts needed
 * to show it. Left behind are the place and time it was taken, the camera, comments, previews of the
 * uncropped picture and anything appended to the file. The rotation and the colour profile stay,
 * because without them the picture looks wrong. A file that cannot be read from start to end is
 * refused rather than passed on, and so is one with a part of the wrong length, where a text could
 * hide. What stands inside the colour profile and the picture data is not looked at.
 */
export function cleanImage(file: Buffer): Image {
  if (file.length > MAX_IMAGE_BYTES) {
    throw new CoreError("invalid_input", "image_too_large", `The image must not be larger than ${MAX_IMAGE_BYTES / 1_000_000} MB.`);
  }
  let image: { type: Image["type"]; parts: Uint8Array[]; width: number; height: number } | undefined;
  try {
    if (file.readUInt16BE(0) === 0xffd8) image = { type: "image/jpeg", ...cleanJpeg(file) };
    else if (file.subarray(0, 8).equals(PNG_SIGNATURE)) image = { type: "image/png", ...cleanPng(file) };
    else if (ascii(file, 0) === "RIFF" && ascii(file, 8) === "WEBP") image = { type: "image/webp", ...cleanWebp(file) };
  } catch (error) {
    // Reading past the end, or a part that makes no sense.
    if (!(error instanceof RangeError)) throw error;
  }
  if (!image || !image.width || !image.height) {
    throw new CoreError("invalid_input", "image_not_supported", "The image must be a complete JPEG, PNG or WebP file.");
  }
  if (image.width * image.height > MAX_PIXELS) {
    throw new CoreError("invalid_input", "image_too_large", `The image must not have more than ${MAX_PIXELS / 1_000_000} million pixels.`);
  }
  return { type: image.type, bytes: Buffer.concat(image.parts) };
}

const ascii = (file: Buffer, at: number, length = 4) => file.toString("latin1", at, at + length);
/** Like subarray, but refuses to return less than asked for. */
function slice(file: Buffer, from: number, to: number) {
  if (to > file.length || to < from) throw new RangeError("Incomplete file");
  return file.subarray(from, to);
}
function must(condition: boolean) {
  if (!condition) throw new RangeError("A part that makes no sense");
}

// JPEG: a chain of segments, each FF, a marker and a length; the picture follows a "start of scan".

function cleanJpeg(file: Buffer) {
  const parts: Uint8Array[] = [file.subarray(0, 2)];
  let width = 0, height = 0, frames = 0, scans = 0;
  let at = 2;
  while (true) {
    if (file.readUInt8(at) !== 0xff) throw new RangeError("Not a marker");
    const marker = file.readUInt8(at + 1);
    if (marker === 0xff) { at++; continue; } // padding
    if (marker === 0xd9) break; // the end; whatever follows is dropped
    const end = at + 2 + file.readUInt16BE(at + 2);
    const segment = slice(file, at, end);
    const content = segment.subarray(4);

    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      frames++;
      [height, width] = [content.readUInt16BE(1), content.readUInt16BE(3)];
      must(content.length === 6 + 3 * content.readUInt8(5));
    }
    if (marker === 0xe1 && ascii(content, 0, 6) === EXIF) {
      const orientation = readRotation(content.subarray(6));
      if (orientation > 1) parts.push(orientationSegment(orientation));
    }
    if (isFrame) parts.push(segment);
    else if (marker === 0xda) { // start of scan
      must(content.length === 4 + 2 * content.readUInt8(0));
      parts.push(segment);
    } else if (marker === 0xdb || marker === 0xc4) { // tables
      must(holdsOnlyTables(content, marker === 0xdb ? quantizationLength : huffmanLength));
      parts.push(segment);
    } else if (marker === 0xdd) { // how often the picture data restarts
      must(content.length === 2);
      parts.push(segment);
    } else if (marker === 0xe0 && ascii(content, 0, 5) === "JFIF\0") {
      // May carry a small preview after its first 14 bytes, which is dropped.
      must(content.length >= 14);
      parts.push(JFIF_START, content.subarray(5, 12), Buffer.from([0, 0]));
    } else if (marker === 0xe2 && ascii(content, 0, 12) === "ICC_PROFILE\0") parts.push(segment); // colour profile
    else if (marker === 0xee && ascii(content, 0, 5) === "Adobe") { // how the colours are stored
      // Photoshop fills it up with some twenty empty bytes; only the first 12 mean anything.
      must(content.length >= 12);
      parts.push(ADOBE_START, content.subarray(5, 12));
    } else must((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe); // notes and comments, dropped; no other part belongs here
    at = end;

    if (marker === 0xda) {
      scans++;
      // The picture itself runs up to the next marker that is not a restart (D0 to D7) or an escaped FF.
      while (true) {
        at = file.indexOf(0xff, at);
        if (at < 0) throw new RangeError("Incomplete file");
        const next = file.readUInt8(at + 1);
        if (next !== 0 && !(next >= 0xd0 && next <= 0xd7) && next !== 0xff) break;
        at += next === 0xff ? 1 : 2;
      }
      parts.push(file.subarray(end, at));
    }
  }
  // With two frames, programs disagree on which size and picture count.
  must(frames === 1 && scans > 0);
  return { parts: [...parts, Buffer.from([0xff, 0xd9])], width, height };
}

/** Tables follow each other without a gap, each saying at its start how long it is. */
function holdsOnlyTables(content: Buffer, lengthAt: (content: Buffer, at: number) => number) {
  let at = 0;
  while (at < content.length) at += lengthAt(content, at);
  return at === content.length;
}
const quantizationLength = (content: Buffer, at: number) => (content.readUInt8(at) >> 4 ? 129 : 65);
const huffmanLength = (content: Buffer, at: number) =>
  17 + slice(content, at + 1, at + 17).reduce((sum, codes) => sum + codes, 0);

const JFIF_START = Buffer.from("ffe000104a46494600", "hex");
const ADOBE_START = Buffer.from("ffee000e41646f6265", "hex");
const EXIF = "Exif\0\0";

function orientationSegment(orientation: number) {
  const content = Buffer.concat([Buffer.from(EXIF, "latin1"), rotationNotes(orientation)]);
  return Buffer.concat([Buffer.from([0xff, 0xe1, 0, content.length + 2]), content]);
}

// Exif: the camera's notes, the same in all three formats.

/** The rotation from 2 to 8 noted by the camera, or 1 for none. */
function readRotation(notes: Buffer): number {
  try {
    const little = ascii(notes, 0, 2) === "II";
    const short = (at: number) => (little ? notes.readUInt16LE(at) : notes.readUInt16BE(at));
    const first = little ? notes.readUInt32LE(4) : notes.readUInt32BE(4);
    for (let entry = 0; entry < short(first); entry++) {
      const at = first + 2 + entry * 12;
      if (short(at) === 0x0112) return short(at + 8) <= 8 ? short(at + 8) : 1;
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error; // broken notes are dropped like all others
  }
  return 1;
}

/** Fresh notes with the rotation as their only entry. */
function rotationNotes(orientation: number) {
  const notes = Buffer.from("4d4d002a00000008000101120003000000010000000000000000", "hex");
  notes.writeUInt16BE(orientation, 18);
  return notes;
}

// PNG: a signature and a chain of chunks, each a length, a name, the content and a checksum.

const PNG_SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");
/** The parts that are kept, and how long each may be. */
const PNG_CHUNKS: Record<string, (length: number) => boolean> = {
  IHDR: (length) => length === 13, IDAT: () => true, IEND: (length) => length === 0,
  PLTE: (length) => length % 3 === 0 && length <= 768, tRNS: (length) => length <= 256, iCCP: () => true,
  gAMA: (length) => length === 4, cHRM: (length) => length === 32, sRGB: (length) => length === 1,
  sBIT: (length) => length <= 4, pHYs: (length) => length === 9,
};

function cleanPng(file: Buffer) {
  const parts: Uint8Array[] = [PNG_SIGNATURE];
  let width = 0, height = 0;
  const seen = new Set<string>();
  let at = 8;
  while (true) {
    const end = at + 12 + file.readUInt32BE(at);
    const chunk = slice(file, at, end);
    const name = ascii(chunk, 4);
    if (crc32(chunk.subarray(4, -4)) !== chunk.readUInt32BE(chunk.length - 4)) throw new RangeError("Damaged file");
    if ((at === 8) !== (name === "IHDR")) throw new RangeError("Must start with its header");
    if (name === "IHDR") [width, height] = [chunk.readUInt32BE(8), chunk.readUInt32BE(12)];
    const mayHaveLength = Object.hasOwn(PNG_CHUNKS, name) ? PNG_CHUNKS[name] : undefined;
    if (mayHaveLength) {
      must(mayHaveLength(chunk.length - 12) && (name === "IDAT" || !seen.has(name)));
      parts.push(chunk);
    }
    seen.add(name);
    if (name === "eXIf") {
      const orientation = readRotation(chunk.subarray(8, -4));
      if (orientation > 1) parts.push(pngChunk(name, rotationNotes(orientation)));
    }
    if (name === "IEND") break;
    at = end;
  }
  must(seen.has("IDAT"));
  return { parts, width, height };
}

function pngChunk(name: string, content: Buffer) {
  const chunk = Buffer.concat([Buffer.alloc(4), Buffer.from(name, "latin1"), content, Buffer.alloc(4)]);
  chunk.writeUInt32BE(content.length, 0);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  return chunk;
}

// WebP: a RIFF file, a chain of chunks, each a name, a length and the content, filled up to an even length.

const WEBP_CHUNKS = new Set(["VP8X", "VP8 ", "VP8L", "ALPH", "ICCP"]);

function cleanWebp(file: Buffer) {
  const chunks: Buffer[] = [];
  const seen = new Set<string>();
  let header: Buffer | undefined;
  let orientation = 1;
  let width = 0, height = 0;
  const fileEnd = 8 + file.readUInt32LE(4);
  const body = slice(file, 0, fileEnd); // whatever follows is dropped
  for (let at = 12; at < fileEnd;) {
    const length = body.readUInt32LE(at + 4);
    const name = ascii(body, at);
    const chunk = Buffer.from(slice(body, at, at + 8 + length + (length % 2)));
    const content = chunk.subarray(8);
    if (WEBP_CHUNKS.has(name)) must(!seen.has(name));
    seen.add(name);
    if (name === "VP8X") {
      must(length === 10 && at === 12);
      header = content;
      // Keep the marks "has a colour profile" and "has transparency"; Exif, XMP and animation go.
      content.writeUInt32LE(content.readUInt8(0) & 0b0011_0000, 0);
    } else if (name === "VP8 ") {
      must(content.readUIntBE(3, 3) === 0x9d012a);
      [width, height] = [content.readUInt16LE(6) & 0x3fff, content.readUInt16LE(8) & 0x3fff];
    } else if (name === "VP8L") {
      must(content.readUInt8(0) === 0x2f);
      const sizes = content.readUInt32LE(1);
      [width, height] = [(sizes & 0x3fff) + 1, ((sizes >>> 14) & 0x3fff) + 1];
    }
    if (name === "EXIF") orientation = readRotation(ascii(content, 0, 6) === EXIF ? content.subarray(6) : content);
    if (WEBP_CHUNKS.has(name)) chunks.push(chunk);
    at += chunk.length;
  }
  // Animated files keep their pictures in other chunks and end up here with none.
  must(seen.has("VP8 ") !== seen.has("VP8L"));
  // The header repeats the size of the picture; programs disagree on which of the two counts.
  if (header) must(width === header.readUIntLE(4, 3) + 1 && height === header.readUIntLE(7, 3) + 1);
  if (header && orientation > 1) {
    header.writeUInt8(header.readUInt8(0) | 0b0000_1000, 0); // "has Exif notes"
    const notes = rotationNotes(orientation);
    chunks.push(Buffer.concat([Buffer.from("EXIF"), Buffer.from([notes.length, 0, 0, 0]), notes]));
  }
  const head = Buffer.from("RIFF\0\0\0\0WEBP", "latin1");
  head.writeUInt32LE(4 + chunks.reduce((sum, chunk) => sum + chunk.length, 0), 4);
  return { parts: [head, ...chunks], width, height };
}
