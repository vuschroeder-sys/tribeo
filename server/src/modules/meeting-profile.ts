// What a User gives for meeting people at Events: first name and photo here, the rest in pairing-profile.ts.
import { z } from "zod";
import { CoreError } from "../core/errors.ts";
import { command, query } from "../core/operation.ts";
import { PHOTO_OF, photoVersion } from "../core/photo-links.ts";
import type { Image, Services } from "../core/services.ts";
import { cleanImage, MAX_IMAGE_BODY_BYTES } from "./image.ts";
import { hasRunningMembership } from "./memberships.ts";
import { type DatingSection, type PairingProfile, readDatingSection, readPairingProfile } from "./pairing-profile.ts";
import { isOpen, pairLasts } from "./pairs.ts";
import { removeUnused, withStoredImage } from "./stored-image.ts";
import { text } from "./values.ts";

export interface MeetingProfile {
  /** null: not asked yet. */
  card: { firstName: string; photo: { url: string } | null } | null;
  pairing: PairingProfile | null;
  datingConsent: boolean;
  dating: DatingSection | null;
  /** May the User switch Pairing on? During the launch phase everyone may: a Membership is then given on asking. */
  hasMembership: boolean;
  /** Who reads the Pairing Profile: the AI, or on a test server a stand-in that only compares words. */
  judgedBy: Services["judgedBy"];
}

export const getMeetingProfile = query({
  access: "user",
  input: z.strictObject({}),
  run: ({ transaction, userId, photoLinks, now, services }): Promise<MeetingProfile> => transaction(async (db) => {
    const { rows: [user] } = await db.query(
      `SELECT first_name AS "firstName", photo_path AS "photoPath",
              EXISTS (SELECT 1 FROM tribeo.consents c
                      WHERE c.user_id = u.id AND c.purpose = 'dating' AND c.withdrawn_at IS NULL) AS "datingConsent",
              s.launch_phase OR ${hasRunningMembership("u.id", "$2")} AS "hasMembership"
       FROM tribeo.users u CROSS JOIN tribeo.settings s WHERE u.id = $1`,
      [userId, now],
    );
    return {
      card: user.firstName === null ? null : {
        firstName: user.firstName,
        photo: user.photoPath
          ? { url: photoLinks.make({ of: "user", id: userId, viewer: userId, version: photoVersion(user.photoPath) }, now) } : null,
      },
      pairing: await readPairingProfile(db, userId),
      datingConsent: user.datingConsent,
      dating: await readDatingSection(db, userId),
      hasMembership: user.hasMembership,
      judgedBy: services.judgedBy,
    };
  }),
});

/** First name and photo, the only things other Users see of a person besides messages. */
export const saveCard = command({
  access: "user",
  input: z.strictObject({
    firstName: text(50).refine((name) => !/\p{C}/u.test(name), "Contains a character that is not allowed"),
    /** Left out: stays as it is. null: is deleted, which is refused while Pairing is on somewhere, because it needs a photo. */
    photo: z.strictObject({ data: z.string() }).nullable().optional(),
  }),
  maxBodyBytes: MAX_IMAGE_BODY_BYTES,
  async run({ transaction, services, userId, now }, { firstName, photo }): Promise<{}> {
    const save = (newPath: string | null | undefined) => transaction(async (db) => {
      const { rows: [before] } = await db.query(
        `SELECT photo_path AS "photoPath" FROM tribeo.users WHERE id = $1 FOR NO KEY UPDATE`, [userId]);
      if (newPath === null && before.photoPath) { // without one there is nothing to delete: an Admin may have removed it
        const pairing = await db.query(
          `SELECT 1 FROM tribeo.intents i JOIN tribeo.accepted_events a ON a.id = i.accepted_event_id
           JOIN tribeo.occurrences o ON o.id = a.occurrence_id
           WHERE a.user_id = $1 AND i.pairing_since IS NOT NULL AND ${isOpen("$2")}`,
          [userId, now],
        );
        if (pairing.rowCount) throw new CoreError("conflict", "photo_needed", "Pairing needs a photo. Please switch it off first.");
      }
      await db.query("UPDATE tribeo.users SET first_name = $2, photo_path = $3 WHERE id = $1",
        [userId, firstName, newPath === undefined ? before.photoPath : newPath]);
      return newPath === undefined ? null : before.photoPath as string | null;
    });
    const replaced = photo
      ? await withStoredImage({
        storage: services.photos, image: cleanImage(Buffer.from(photo.data, "base64")), transaction,
        whereUsed: "SELECT 1 FROM tribeo.users WHERE photo_path = $1",
      }, save)
      : await save(photo);
    if (replaced) await removeUnused(services.photos, replaced);
    return {};
  },
});

/**
 * The picture behind an address made by PhotoLinks. The address proves that the viewer was allowed to
 * see this photo; whether both are still in the chat and it is still the same photo is looked up again.
 */
export const openPhoto = query({
  access: "anyone",
  internal: true,
  input: z.strictObject({
    of: z.enum(PHOTO_OF), id: z.uuid(), viewer: z.uuid(), version: z.string().max(100), expires: z.coerce.number().int(), signature: z.string().max(100),
  }),
  async run({ transaction, services, photoLinks, now }, link): Promise<Image> {
    const notFound = () => new CoreError("not_found", "photo_not_found", "There is no such photo, or its address has expired.");
    if (!photoLinks.isValid(link, now)) throw notFound();
    const path = await transaction(async (db) => {
      const { rows } = link.of === "user"
        ? await db.query(`SELECT photo_path AS path FROM tribeo.users WHERE id = $1`, [link.id])
        : link.of === "reviewed" ? await db.query(
          "SELECT photo_path AS path FROM tribeo.users WHERE id = $1 AND EXISTS (SELECT 1 FROM tribeo.admins WHERE login_id = $2)", [link.id, link.viewer])
        : link.of === "reported" ? await db.query(
          "SELECT kept_image_path AS path FROM tribeo.reports WHERE id = $1 AND EXISTS (SELECT 1 FROM tribeo.admins WHERE login_id = $2)", [link.id, link.viewer])
        : await db.query(
          `SELECT u.photo_path AS path FROM tribeo.chat_members m
           JOIN tribeo.chats c ON c.id = m.chat_id LEFT JOIN tribeo.pairs p ON p.id = c.pair_id
           JOIN tribeo.accepted_events a ON a.id = m.accepted_event_id
           JOIN tribeo.occurrences o ON o.id = a.occurrence_id
           JOIN tribeo.users u ON u.id = a.user_id
           JOIN tribeo.chat_members viewer ON viewer.id = $3 AND viewer.chat_id = m.chat_id
             AND viewer.left_at IS NULL AND viewer.accepted_event_id IS NOT NULL
           WHERE m.id = $1 AND m.left_at IS NULL AND ${isOpen("$2")} AND (p.id IS NULL OR ${pairLasts("$2")})`,
          [link.id, now, link.viewer]);
      return rows[0]?.path as string | null | undefined;
    });
    const photo = path && photoVersion(path) === link.version ? await services.photos.read(path) : null;
    if (!photo) throw notFound();
    return photo;
  },
});
