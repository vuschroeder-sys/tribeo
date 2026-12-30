import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const QUARTER_HOUR = 900_000;

/** Whose photo: the User's own, that of a member of a chat by the id they have there, that of a User an Admin looks at, or the picture of an Event by its Report. */
export const PHOTO_OF = ["user", "member", "reviewed", "reported"] as const;
export interface PhotoLink {
  of: (typeof PHOTO_OF)[number];
  id: string;
  /** Who may open it: another member of the chat by that id, the User, or the Admin by their Login. */
  viewer: string;
  /** Which photo, so that the address does not go on to show the next one. */
  version: string;
}

/** Tells one stored photo from another without giving away where it is kept. */
export const photoVersion = (path: string) => createHash("sha256").update(path).digest("base64url").slice(0, 16);

/**
 * Addresses of Users' photos. Only the core can make one, and it does so only for someone who may
 * see the photo. Each works for 15 to 30 minutes; it stays the same for a quarter of an hour, so
 * that an app asking every few seconds does not load the photo again each time.
 */
export class PhotoLinks {
  readonly #secret: Uint8Array;
  readonly #publicUrl: string;

  constructor(secret: Uint8Array, publicUrl: string) {
    this.#secret = secret;
    this.#publicUrl = publicUrl;
  }

  make({ of, id, viewer, version }: PhotoLink, now: Date): string {
    const expires = (Math.floor(now.getTime() / QUARTER_HOUR) + 2) * QUARTER_HOUR;
    const signature = this.#sign({ of, id, viewer, version }, expires);
    return `${this.#publicUrl}/photos/${of}/${id}?viewer=${viewer}&version=${version}&expires=${expires}&signature=${signature}`;
  }

  isValid(link: PhotoLink & { expires: number; signature: string }, now: Date): boolean {
    const expected = Buffer.from(this.#sign(link, link.expires));
    const given = Buffer.from(link.signature);
    return given.length === expected.length && timingSafeEqual(given, expected) && now.getTime() < link.expires;
  }

  #sign({ of, id, viewer, version }: PhotoLink, expires: number) {
    return createHmac("sha256", this.#secret).update([of, id, viewer, version, expires].join("/")).digest("base64url");
  }
}
