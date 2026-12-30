import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createCore } from "../src/core/core.ts";
import { cleanImage, MAX_IMAGE_BYTES } from "../src/modules/image.ts";
import { operations } from "../src/operations.ts";
import {
  chunk, exif, JPEG, jpegOfSize, notes, png, segment, tellsPlace, WEBP, webp, WEBP_LOSSLESS, WEBP_PICTURE, webpHeader,
  webpPicture, webpWithNotes, withNotes,
} from "./images.ts";
import { JANUARY, QUIZ, startTribeo } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
beforeAll(async () => void (tribeo = await startTribeo()));
afterAll(() => tribeo.stop());

const image = (file: Buffer, alt = "Zwei Menschen beim Tee") => ({ data: file.toString("base64"), alt });
const storedImages = async () => (await tribeo.pool.query("SELECT path FROM local_stand_in.images")).rows.length;

test("a published image is on every Event Card, without the notes of the camera", async () => {
  const { token: provider } = await tribeo.provider();
  const { eventId, occurrenceId } = await tribeo.event({ image: image(withNotes(segment(0xe1, exif(6)))) }, { token: provider });
  const token = await tribeo.user();
  await tribeo.core.run("likeEvent", { eventId }, token);
  await tribeo.core.run("acceptEvent", { occurrenceId }, token);
  const cards = [
    (await tribeo.core.run("search", JANUARY, token)).feeds[0]!.events[0]!,
    (await tribeo.core.run("getLikedFeed", {}, token)).events[0]!,
    (await tribeo.core.run("getCalendar", {}, token)).entries[0]!,
  ];
  for (const card of cards) {
    expect(card.image).toEqual({ url: expect.stringMatching(/^http:\/\/test\/images\/[0-9a-f-]{36}\.jpeg$/), alt: "Zwei Menschen beim Tee" });
  }
  const stored = await tribeo.images.read(cards[0]!.image!.url.split("/").at(-1)!);
  expect(stored!.type).toBe("image/jpeg");
  expect(tellsPlace(stored!.bytes)).toBe(false);
});

const refused = (file: Buffer) => { try { cleanImage(file); } catch (error) { return (error as { reason: string }).reason; } };

test("the picture in a JPEG stays as it is, and only the rotation is left of the notes", () => {
  const plain = cleanImage(JPEG);
  expect(plain.type).toBe("image/jpeg");
  // Everything from the first table to the end is the original.
  const tables = (file: Uint8Array) => Buffer.from(file).subarray(Buffer.from(file).indexOf(Buffer.from([0xff, 0xdb])));
  expect(tables(plain.bytes).equals(tables(JPEG))).toBe(true);

  for (const little of [false, true]) {
    const comment = segment(0xfe, Buffer.from("GPS in a comment"));
    const xmp = segment(0xe1, Buffer.from("http://ns.adobe.com/xap/1.0/\0GPS"));
    const phone = segment(0xe2, Buffer.from("MPF\0GPS"));
    const profile = segment(0xe2, Buffer.from("ICC_PROFILE\0\x01\x01colours"));
    const iptc = segment(0xed, Buffer.from("Photoshop 3.0\0GPS"));
    const photo = withNotes(segment(0xe1, exif(6, little)), xmp, phone, iptc, comment, profile);
    expect(tellsPlace(photo)).toBe(true);
    const cleaned = Buffer.from(cleanImage(photo).bytes);
    expect(tellsPlace(cleaned)).toBe(false);
    expect(cleaned.includes("colours")).toBe(true);
    const left = cleaned.subarray(cleaned.indexOf("Exif"));
    expect([left.toString("latin1", 6, 8), left.readUInt16BE(14), left.readUInt16BE(16), left.readUInt16BE(24)]).toEqual(["MM", 1, 0x0112, 6]);
    expect(tables(cleaned).equals(tables(JPEG))).toBe(true);
    // Cleaning again changes nothing.
    expect(Buffer.from(cleanImage(cleaned).bytes).equals(cleaned)).toBe(true);
  }
  expect(Buffer.from(cleanImage(withNotes(segment(0xe1, exif(1)))).bytes).includes("Exif")).toBe(false);
});

test("a PNG loses its texts and what follows its end", () => {
  const file = Buffer.concat([png([...["tEXt", "iTXt", "zTXt"].map((name) => chunk(name, Buffer.from("GPS"))), chunk("eXIf", notes(1)), chunk("gAMA", Buffer.alloc(4))]), Buffer.from("GPS")]);
  expect(tellsPlace(file)).toBe(true);
  const { type, bytes } = cleanImage(file);
  expect(type).toBe("image/png");
  expect(Buffer.from(bytes).equals(png([chunk("gAMA", Buffer.alloc(4))]))).toBe(true);

  const rotated = Buffer.from(cleanImage(png([chunk("eXIf", notes(6))])).bytes);
  expect(tellsPlace(rotated)).toBe(false);
  expect(rotated.readUInt16BE(rotated.indexOf("eXIf") + 4 + 18)).toBe(6);
  expect(Buffer.from(cleanImage(rotated).bytes).equals(rotated)).toBe(true);
});

test("a WebP loses its notes and says so in its header", () => {
  for (const file of [WEBP, WEBP_LOSSLESS]) {
    expect(cleanImage(file).type).toBe("image/webp");
    expect(Buffer.from(cleanImage(file).bytes).equals(file)).toBe(true);
  }
  expect(tellsPlace(webpWithNotes())).toBe(true);
  const cleaned = Buffer.from(cleanImage(webpWithNotes()).bytes);
  expect(tellsPlace(cleaned)).toBe(false);
  expect(cleaned.includes("profile")).toBe(true);
  expect(cleaned.readUInt32LE(4)).toBe(cleaned.length - 8);
  expect(cleaned[20]).toBe(0b0010_0000);

  const rotated = Buffer.from(cleanImage(webpWithNotes(6)).bytes);
  expect(tellsPlace(rotated)).toBe(false);
  expect(rotated[20]).toBe(0b0010_1000);
  expect(rotated.readUInt32LE(4)).toBe(rotated.length - 8);
  expect(rotated.readUInt16BE(rotated.indexOf("EXIF") + 8 + 18)).toBe(6);
});

test.each([
  ["nothing", Buffer.alloc(0)], ["text", Buffer.from("not a picture")],
  ["a web page", Buffer.from("<html><script>alert(1)</script>")],
  ["a GIF", Buffer.from("GIF89a\x01\0\x01\0\0\0\0;", "latin1")], ["an SVG", Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")],
  ["only the start of a JPEG", JPEG.subarray(0, 2)], ["a JPEG cut off in its header", JPEG.subarray(0, 300)],
  ["a JPEG cut off in the picture", JPEG.subarray(0, JPEG.length - 2)],
  ["a JPEG start with a web page", Buffer.concat([JPEG.subarray(0, 2), Buffer.from("<html>")])],
  ["a PNG cut off", png().subarray(0, 50)], ["a PNG without a picture", Buffer.concat([png().subarray(0, 33), chunk("IEND", Buffer.alloc(0))])],
  ["a PNG with a damaged part", Buffer.concat([png().subarray(0, 45), Buffer.from([1]), png().subarray(46)])],
  ["a WebP cut off", WEBP.subarray(0, 40)],
  ["a WebP whose part is longer than the file", Buffer.concat([WEBP.subarray(0, 16), Buffer.from([0xff]), WEBP.subarray(17), Buffer.alloc(300)])],
])("%s is refused", (_, file) => {
  expect(refused(file)).toBe("image_not_supported");
});

test("an image that is too large as a file or as a picture is refused", () => {
  const filled = (size: number) => Buffer.concat([JPEG, Buffer.alloc(size - JPEG.length)]);
  expect(refused(filled(MAX_IMAGE_BYTES))).toBeUndefined();
  expect(refused(filled(MAX_IMAGE_BYTES + 1))).toBe("image_too_large");
  for (const ofSize of [
    (width: number, height: number) => png([], width, height), jpegOfSize,
    (width: number, height: number) => webp(["VP8 ", webpPicture(width, height)]),
    (width: number, height: number) => webp(["VP8X", webpHeader(width, height)], ["VP8 ", webpPicture(width, height)]),
  ]) {
    expect(refused(ofSize(10_000, 5_000))).toBeUndefined();
    expect(refused(ofSize(10_000, 5_001))).toBe("image_too_large");
  }
});

const hidden = Buffer.from("GPS 53.55 10.00 hidden");
const long = (start: string | Buffer) => Buffer.concat([Buffer.from(start), hidden]);
const table = (marker: number) => {
  const at = JPEG.indexOf(Buffer.from([0xff, marker]));
  return JPEG.subarray(at + 4, at + 2 + JPEG.readUInt16BE(at + 2));
};
test.each([
  ["behind the restart number of a JPEG", withNotes(segment(0xdd, long(Buffer.alloc(2))))],
  ["behind a colour table of a JPEG", withNotes(segment(0xdb, long(table(0xdb))))],
  ["behind a code table of a JPEG", withNotes(segment(0xc4, long(table(0xc4))))],
  ["in an unusual part of a JPEG", withNotes(segment(0xdc, hidden))],
  ["in the resolution of a PNG", png([chunk("pHYs", hidden)])],
  ["in the brightness of a PNG", png([chunk("gAMA", hidden)])],
  ["in many small parts of a PNG", png(["GPS ", "53.5", "10.0"].map((text) => chunk("gAMA", Buffer.from(text))))],
  ["behind the header of a WebP", webp(["VP8X", long(webpHeader(1, 1))], ["VP8 ", WEBP_PICTURE])],
  ["in a second colour profile of a WebP", webp(["VP8X", webpHeader(1, 1)], ["ICCP", Buffer.from("profile ")], ["ICCP", hidden], ["VP8 ", WEBP_PICTURE])],
])("a text %s is refused", (_, file) => {
  expect(refused(file)).toBe("image_not_supported");
});

test("a text behind the colour notes of a JPEG is cut off, and the notes stay", () => {
  const colours = Buffer.concat([Buffer.from("Adobe"), Buffer.from([0, 100, 0, 0, 0, 0, 1])]);
  const { bytes } = cleanImage(withNotes(segment(0xee, long(colours))));
  expect(tellsPlace(bytes)).toBe(false);
  expect(Buffer.from(bytes).includes(segment(0xee, colours))).toBe(true);
});

test("a text in the unused bytes of a WebP header is wiped", () => {
  const header = webpHeader(1, 1);
  header.write("GPS", 1);
  expect(tellsPlace(cleanImage(webp(["VP8X", header], ["VP8 ", WEBP_PICTURE])).bytes)).toBe(false);
});

test("a file that states two sizes is refused, because programs disagree on which one counts", () => {
  const frame = JPEG.subarray(JPEG.indexOf(Buffer.from([0xff, 0xc0, 0, 17, 8]))).subarray(4, 19);
  expect(frame).toHaveLength(15);
  expect(refused(withNotes(segment(0xc0, frame)))).toBe("image_not_supported");
  expect(refused(webp(["VP8X", webpHeader(2, 1)], ["VP8 ", WEBP_PICTURE]))).toBe("image_not_supported");
  expect(refused(webp(["VP8X", webpHeader(1, 2)], ["VP8 ", WEBP_PICTURE]))).toBe("image_not_supported");
});

test("an image needs a description, and a refused one leaves no Event behind", async () => {
  const { token } = await tribeo.provider();
  const publish = (changes: object) => tribeo.core.run("publishEvent", { ...QUIZ, title: "refused", ...changes } as never, token);
  const before = await storedImages();
  await expect(publish({ image: { data: image(JPEG).data } })).rejects.toMatchObject({ code: "invalid_input" });
  await expect(publish({ image: image(JPEG, " ") })).rejects.toMatchObject({ code: "invalid_input" });
  await expect(publish({ image: image(Buffer.from("text")) })).rejects.toMatchObject({ reason: "image_not_supported" });
  await expect(publish({ image: image(JPEG), location: { address: "irgendwo" } })).rejects.toMatchObject({ reason: "address_not_found" });
  expect(await storedImages()).toBe(before);
  expect((await tribeo.pool.query("SELECT 1 FROM tribeo.events WHERE title = 'refused'")).rowCount).toBe(0);
});

test("when the Event cannot be saved, its image is deleted again", async () => {
  const { token, providerId } = await tribeo.provider();
  const remove = vi.fn(tribeo.images.remove.bind(tribeo.images));
  const images = {
    save: async (file: Parameters<typeof tribeo.images.save>[0]) => {
      await tribeo.pool.query("DELETE FROM tribeo.providers WHERE id = $1", [providerId]);
      return tribeo.images.save(file);
    },
    read: async () => null, remove, urlOf: (path: string) => path,
  };
  const core = createCore({
    operations, pool: tribeo.pool, services: { ...tribeo.services, images }, publicUrl: "", now: () => tribeo.clock.now,
  });
  const before = await storedImages();
  await expect(core.run("publishEvent", { ...QUIZ, image: image(JPEG) }, token)).rejects.toMatchObject({ code: "not_allowed" });
  expect(remove).toHaveBeenCalledOnce();
  expect(await storedImages()).toBe(before);
});

test.each([
  ["and the Event exists", false], ["and the database does not answer afterwards either", true],
])("when only the answer to the saving is lost %s, the image stays", async (_, gone) => {
  const { token } = await tribeo.provider();
  let lost = false;
  const connect = async () => {
    if (lost && gone) throw new Error("connection refused");
    const db = await tribeo.pool.connect();
    let publishing = false;
    return {
      query: async (text: string, values?: unknown[]) => {
        publishing ||= text.includes("INSERT INTO tribeo.events");
        const result = await db.query(text, values);
        if (publishing && text === "COMMIT") {
          lost = true;
          throw new Error("connection lost");
        }
        return result;
      },
      release: (broken?: Error) => db.release(broken),
    };
  };
  const pool = { query: tribeo.pool.query.bind(tribeo.pool), connect } as unknown as typeof tribeo.pool;
  const core = createCore({ operations, pool, services: tribeo.services, publicUrl: "", now: () => tribeo.clock.now });
  const title = `lost ${gone}`;
  await expect(core.run("publishEvent", { ...QUIZ, title, image: image(JPEG) }, token)).rejects.toThrow("connection lost");
  const { rows } = await tribeo.pool.query("SELECT image_path FROM tribeo.events WHERE title = $1", [title]);
  expect(rows).toHaveLength(1);
  expect(await tribeo.images.read(rows[0].image_path)).not.toBeNull();
});
