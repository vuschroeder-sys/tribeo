// Small pictures for tests, with ways to add the notes a camera or an editor leaves in a file.
import { readFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

export const JPEG = readFileSync(new URL("../scripts/photos/tea.jpg", import.meta.url));

export function segment(marker: number, content: Buffer) {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(content.length + 2, 2);
  return Buffer.concat([head, content]);
}
/** A position in Hamburg as a phone notes it: 53° 33' 3", 9° 59' 37". */
const LATITUDE = [53, 33, 3], LONGITUDE = [9, 59, 37];

/** A phone's notes: the rotation, a text and the place where the photo was taken. */
export function notes(orientation: number, little = false) {
  const tiff = Buffer.alloc(164);
  const short = (value: number, at: number) => (little ? tiff.writeUInt16LE(value, at) : tiff.writeUInt16BE(value, at));
  const long = (value: number, at: number) => (little ? tiff.writeUInt32LE(value, at) : tiff.writeUInt32BE(value, at));
  const entry = (at: number, tag: number, type: number, count: number) => { short(tag, at); short(type, at + 2); long(count, at + 4); };
  tiff.write(little ? "II" : "MM", "latin1");
  short(42, 2); long(8, 4);
  short(3, 8);
  entry(10, 0x010e, 2, 10); long(50, 18); tiff.write("GPS photo", 50, "latin1");
  entry(22, 0x0112, 3, 1); short(orientation, 30);
  entry(34, 0x8825, 4, 1); long(60, 42);
  short(4, 60);
  entry(62, 1, 2, 2); tiff.write("N", 70, "latin1");
  entry(74, 2, 5, 3); long(114, 82);
  entry(86, 3, 2, 2); tiff.write("E", 94, "latin1");
  entry(98, 4, 5, 3); long(138, 106);
  [...LATITUDE, ...LONGITUDE].forEach((value, i) => { long(value, 114 + i * 8); long(1, 118 + i * 8); });
  return tiff;
}
export const exif = (orientation: number, little = false) =>
  Buffer.concat([Buffer.from("Exif\0\0", "latin1"), notes(orientation, little)]);
/** Whether the notes, or the position in them, are still somewhere in a file. */
export function tellsPlace(file: Uint8Array) {
  const position = (little: boolean) => notes(1, little).subarray(114, 162);
  const bytes = Buffer.from(file);
  return bytes.includes("GPS") || bytes.includes(position(true)) || bytes.includes(position(false));
}

/** The JPEG with other numbers in its header: what the file claims to be, not what is in it. */
export function jpegOfSize(width: number, height: number) {
  const file = Buffer.from(JPEG);
  const frame = [0xc0, 0xc2].map((marker) => file.indexOf(Buffer.from([0xff, marker, 0, 17, 8]))).find((at) => at > 0)!;
  file.writeUInt16BE(height, frame + 5);
  file.writeUInt16BE(width, frame + 7);
  return file;
}
/** The photo as a camera would have written it: with notes in front and something hidden behind. */
export const withNotes = (...segments: Buffer[]) =>
  Buffer.concat([JPEG.subarray(0, 2), ...segments, JPEG.subarray(2), Buffer.from("GPS hidden behind the end")]);

export function chunk(name: string, content: Buffer) {
  const body = Buffer.concat([Buffer.from(name, "latin1"), content]);
  const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(content.length);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, sum]);
}
/** One red pixel, unless a header claims another size. */
export function png(extra: Buffer[] = [], width = 1, height = 1) {
  const header = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 2, 0, 0, 0]);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header), ...extra,
    chunk("IDAT", deflateSync(Buffer.from([0, 255, 0, 0]))), chunk("IEND", Buffer.alloc(0)),
  ]);
}

export const WEBP = Buffer.from("UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=", "base64");
export const WEBP_LOSSLESS = Buffer.from("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==", "base64");
const part = (name: string, content: Buffer) => {
  const length = Buffer.alloc(4);
  length.writeUInt32LE(content.length);
  return Buffer.concat([Buffer.from(name, "latin1"), length, content, Buffer.alloc(content.length % 2)]);
};
/** A WebP file made of these parts. */
export function webp(...parts: [name: string, content: Buffer][]) {
  const body = Buffer.concat([Buffer.from("WEBP"), ...parts.map(([name, content]) => part(name, content))]);
  const head = Buffer.from("RIFF\0\0\0\0", "latin1");
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}
/** The header of the extended form. */
export function webpHeader(width: number, height: number) {
  const header = Buffer.from([0b0010_1100, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  header.writeUIntLE(width - 1, 4, 3);
  header.writeUIntLE(height - 1, 7, 3);
  return header;
}
export const WEBP_PICTURE = WEBP.subarray(20, 20 + WEBP.readUInt32LE(16));
export function webpPicture(width: number, height: number) {
  const picture = Buffer.from(WEBP_PICTURE);
  picture.writeUInt16LE(width, 6);
  picture.writeUInt16LE(height, 8);
  return picture;
}
/** The same picture in the extended form, with a phone's notes. */
export const webpWithNotes = (orientation = 1) => webp(
  ["VP8X", webpHeader(1, 1)], ["ICCP", Buffer.from("profile")], ["VP8 ", WEBP_PICTURE],
  ["EXIF", notes(orientation, true)], ["XMP ", Buffer.from("GPS 10.00 ")]);
