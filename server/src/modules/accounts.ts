import type { ClientBase } from "pg";
import { z } from "zod";
import { CoreError } from "../core/errors.ts";
import type { Counter } from "../core/limits.ts";
import { command, type Context, query } from "../core/operation.ts";
import { INTERFACE_LANGUAGES, type InterfaceLanguage, textsIn } from "../texts/index.ts";
import { eraseLogin, eraseProvider, eraseUser } from "./deletion.ts";
import { DATING_CONSENT_VERSIONS, email, GENDERS, language, optionalText, RADII_KM, text, RATING, type Rating } from "./values.ts";

/**
 * Starts a Login and sends the confirmation link; calling it again sends a further link. The answer is
 * the same whether or not the address is known, so that nobody can find out who uses Tribeo; the
 * difference is in the email. The password is chosen when confirming, see SignInService.
 * `interfaceLanguage` is kept with the Login for later emails.
 */
export const registerLogin = command({
  access: "anyone",
  input: z.strictObject({ email, interfaceLanguage: z.enum(INTERFACE_LANGUAGES).default("en") }),
  async run({ transaction, services, publicUrl, sendEmail, counter, place }, { interfaceLanguage, ...input }): Promise<{}> {
    await countEmail(counter, "register", input.email, place);
    const started = await services.signIn.signUp(input.email);
    const texts = textsIn(interfaceLanguage);
    if (started === "taken") {
      sendEmail({ to: input.email, ...texts.loginExists() });
      return {};
    }
    // Saved before the link goes out. If that fails, registering again repairs it: an address without a
    // confirmed Login always gets here. A Login deleted after it was confirmed does not, and stays deleted.
    await transaction((db) => db.query(
      "INSERT INTO tribeo.logins (id, interface_language) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET interface_language = excluded.interface_language",
      [started.loginId, interfaceLanguage]));
    const link = `${publicUrl}/confirm-email?language=${interfaceLanguage}&token=${encodeURIComponent(started.confirmationToken)}`;
    sendEmail({ to: input.email, ...texts.confirmLogin(link) });
    return {};
  },
});

/** Confirms the address with the token from the link and sets the password. */
export const confirmEmail = command({
  access: "anyone",
  input: z.strictObject({ token: z.string().min(1).max(500), password: z.string().min(8).max(200) }),
  async run({ services }, { token, password }): Promise<{}> {
    if (!(await services.signIn.confirm(token, password))) {
      throw new CoreError("not_found", "link_not_valid", "This link is no longer valid. Please register again to get a new one.");
    }
    return {};
  },
});

/**
 * For a forgotten password. The answer never tells whether the address is registered: everything that depends on
 * it, and so could take a different time, happens after the answer. The email is in the language of the Login.
 */
export const requestPasswordReset = command({
  access: "anyone",
  input: z.strictObject({ email }),
  async run({ transaction, services, publicUrl, sendEmail, counter, place }, input): Promise<{}> {
    await countEmail(counter, "reset", input.email, place);
    sendEmail(async () => {
      const started = await services.signIn.startReset(input.email);
      if (!started) return null;
      const { rows: [login] } = await transaction((db) => db.query<{ language: InterfaceLanguage }>(
        "SELECT interface_language AS language FROM tribeo.logins WHERE id = $1", [started.loginId]));
      if (!login) return null; // deleted, and the sign-in service has not caught up yet
      const link = `${publicUrl}/reset-password?language=${login.language}&token=${encodeURIComponent(started.resetToken)}`;
      return { to: input.email, ...textsIn(login.language).resetPassword(link) };
    });
    return {};
  },
});

/** Sets the new password with the token from the link. Whoever is signed in with this Login is signed out everywhere. */
export const resetPassword = command({
  access: "anyone",
  input: z.strictObject({ token: z.string().min(1).max(500), password: z.string().min(8).max(200) }),
  async run({ services, counter, place }, { token, password }): Promise<{}> {
    const loginId = await services.signIn.reset(token, password);
    if (!loginId) {
      throw new CoreError("not_found", "link_not_valid", "This link is no longer valid. Please ask for a new one.");
    }
    // Whoever was locked out by wrong attempts can sign in at once, but only from the internet address where they opened
    // the link: a stranger trying from another one would otherwise learn of the new password.
    const address = (await services.signIn.emailsOf([loginId])).get(loginId);
    if (address) {
      await counter.startOver("wrongPasswords", from(address, place));
      await counter.startOver("wrongPasswordsInAll", address);
    }
    await counter.startOver("wrongPasswordsAgain", loginId);
    return {};
  },
});

export const signIn = command({
  access: "anyone",
  input: z.strictObject({ email, password: z.string().min(1).max(200) }),
  async run({ transaction, services, counter, place }, input): Promise<{ accessToken: string; expiresAt: string; interfaceLanguage: InterfaceLanguage }> {
    if (place) await counter.use("signInsFromOnePlace", place);
    // Before the password is looked at, so that many at once do not get past.
    await counter.use("wrongPasswords", from(input.email, place));
    await counter.use("wrongPasswordsInAll", input.email);
    const session = await services.signIn.signIn(input.email, input.password);
    const known = session && await transaction(async (db) =>
      (await db.query<{ language: InterfaceLanguage }>("SELECT interface_language AS language FROM tribeo.logins WHERE id = $1", [session.loginId])).rows[0]);
    // One refusal for every case, so that it does not reveal who is registered.
    if (!known) {
      throw new CoreError("not_signed_in", "wrong_credentials",
        "Email address or password is wrong, or the address is not confirmed yet.");
    }
    // Only this one attempt: if the count began anew, a stranger who is trying would learn that somebody signs in here.
    await counter.giveBack("wrongPasswords", from(input.email, place));
    await counter.giveBack("wrongPasswordsInAll", input.email);
    return { accessToken: session.accessToken, expiresAt: session.expiresAt.toISOString(), interfaceLanguage: known.language };
  },
});

/** The person picked another language in the app or on a website. Emails follow it from now on. */
export const setInterfaceLanguage = command({
  access: "login",
  input: z.strictObject({ interfaceLanguage: z.enum(INTERFACE_LANGUAGES) }),
  run: ({ transaction, loginId }, { interfaceLanguage }): Promise<{}> => transaction(async (db) => {
    await db.query("UPDATE tribeo.logins SET interface_language = $2 WHERE id = $1", [loginId, interfaceLanguage]);
    return {};
  }),
});

/** Adds the User account to the signed-in Login. */
export const registerUser = command({
  access: "login",
  input: z.strictObject({
    declaresAdult: z.literal(true, "You must be 18 or older"),
    gender: z.enum(GENDERS),
    yearOfBirth: z.int().min(1900).max(2100),
    languages: z.array(language).min(1).max(20).transform((languages) => [...new Set(languages)]),
    townId: z.int().positive(),
    radiusKm: z.literal(RADII_KM),
    /** The version of the consent text shown, when the dating box was ticked; otherwise null. */
    datingConsentTextVersion: z.enum(DATING_CONSENT_VERSIONS).nullable().default(null),
  }),
  run: ({ transaction, loginId, now }, input): Promise<{}> => transaction(async (db) => {
    await refuseAdmin(db, loginId);
    if (now.getFullYear() - input.yearOfBirth < 18) {
      throw new CoreError("invalid_input", "too_young", "Tribeo is for people aged 18 or older.");
    }
    const town = await db.query("SELECT 1 FROM tribeo.towns WHERE id = $1", [input.townId]);
    if (!town.rowCount) throw new CoreError("not_found", "town_not_found", "This town is not in the list.");

    const { rows } = await db.query(
      `INSERT INTO tribeo.users (login_id, gender, year_of_birth, languages, town_id, radius_km, declared_adult_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (login_id) DO NOTHING RETURNING id`,
      [loginId, input.gender, input.yearOfBirth, input.languages, input.townId, input.radiusKm, now],
    );
    if (!rows[0]) throw new CoreError("conflict", "already_registered", "This Login already has a User account.");
    if (input.datingConsentTextVersion !== null) {
      await db.query(
        "INSERT INTO tribeo.consents (user_id, purpose, text_version, given_at) VALUES ($1, 'dating', $2, $3)",
        [rows[0].id, input.datingConsentTextVersion, now],
      );
    }
    return {};
  }),
});

const ProviderDetails = z.strictObject({
  name: text(200),
  address: text(500),
  category: text(100),
  contactEmail: email,
  contactPhone: optionalText(50),
  website: z.url({ protocol: /^https?$/ }).max(500).nullable().default(null),
});

/** Adds the Provider account to the signed-in Login. */
export const registerProvider = command({
  access: "login",
  input: ProviderDetails,
  run: ({ transaction, loginId }, input): Promise<{ providerId: string }> => transaction(async (db) => {
    await refuseAdmin(db, loginId);
    const { rows } = await db.query(
      `INSERT INTO tribeo.providers (login_id, name, address, category, contact_email, contact_phone, website)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (login_id) DO NOTHING RETURNING id`,
      [loginId, input.name, input.address, input.category, input.contactEmail, input.contactPhone, input.website],
    );
    if (!rows[0]) throw new CoreError("conflict", "already_registered", "This Login already has a Provider account.");
    return { providerId: rows[0].id };
  }),
});

export interface MyProvider extends z.output<typeof ProviderDetails> {
  providerId: string;
  /** How many Users like the Provider. Never who. */
  likeCount: number;
  rating: Rating;
}
/** The Provider account of the signed-in Login. null: it has none, so the page offers to register. */
export const getMyProvider = query({
  access: "login",
  input: z.strictObject({}),
  run: ({ transaction, loginId }): Promise<MyProvider | null> => transaction(async (db) => {
    const { rows: [provider] } = await db.query(
      `SELECT id AS "providerId", name, address, category, contact_email AS "contactEmail", contact_phone AS "contactPhone", website,
              (SELECT count(*)::int FROM tribeo.liked_providers lp WHERE lp.provider_id = p.id) AS "likeCount", ${RATING} AS rating
       FROM tribeo.providers p WHERE login_id = $1`,
      [loginId],
    );
    return provider ?? null;
  }),
});

export const updateProvider = command({
  access: "provider",
  input: ProviderDetails,
  run: ({ transaction, providerId }, input): Promise<{}> => transaction(async (db) => {
    await db.query(
      `UPDATE tribeo.providers SET name = $2, address = $3, category = $4, contact_email = $5, contact_phone = $6, website = $7 WHERE id = $1`,
      [providerId, input.name, input.address, input.category, input.contactEmail, input.contactPhone, input.website],
    );
    return {};
  }),
});

/** An email address together with where the request came from. */
const from = (address: string, place: string | null) => `${address} from ${place}`;

/** Before an email with a link goes to an address that anybody can type in. */
async function countEmail(counter: Counter, purpose: "register" | "reset", address: string, place: string | null) {
  if (place) await counter.use("emailsFromOnePlace", place);
  // Apart, so that a stranger who keeps asking for one kind cannot keep anybody from the other.
  await counter.use("emailsAMinute", `${purpose}:${address}`);
  await counter.use("emailsAnHour", `${purpose}:${address}`);
}

/** Asked for again before what cannot be undone or shows everything at once, because anybody holding an unlocked phone could do it otherwise. */
export const PasswordAgain = z.strictObject({ password: z.string().min(1).max(200) });
export async function requirePassword({ services: { signIn }, counter, loginId }: Pick<Context<"login">, "services" | "counter" | "loginId">, password: string) {
  await counter.use("wrongPasswordsAgain", loginId);
  if (!(await signIn.isPassword(loginId, password))) {
    throw new CoreError("not_allowed", "wrong_password", "This is not the password of your Login.");
  }
  await counter.giveBack("wrongPasswordsAgain", loginId);
}

/**
 * Deletes the Provider account with all its Events; everyone who accepted one still to come is told. A User
 * account at the same Login stays. Without one the Login goes too, because nothing is left to keep the address for.
 */
export const deleteProvider = command({
  access: "provider",
  alone: true,
  input: PasswordAgain,
  async run(context, { password }): Promise<{}> {
    const { transaction, loginId, now } = context;
    await requirePassword(context, password);
    return transaction(async (db) => {
      // Waits for whatever else this Login is doing.
      await db.query("SELECT 1 FROM tribeo.logins WHERE id = $1 FOR UPDATE", [loginId]);
      const { rowCount: hasUser } = await db.query("SELECT 1 FROM tribeo.users WHERE login_id = $1", [loginId]);
      await (hasUser ? eraseProvider : eraseLogin)(db, loginId, now);
      return {};
    });
  },
});

/** Deletes the own User account with everything that belongs to it, at once and for good. A Provider account at the same Login stays. */
export const deleteUser = command({
  access: "user",
  alone: true,
  input: PasswordAgain,
  async run(context, { password }): Promise<{}> {
    const { transaction, loginId, now } = context;
    await requirePassword(context, password);
    return transaction(async (db) => {
      await db.query("SELECT 1 FROM tribeo.logins WHERE id = $1 FOR UPDATE", [loginId]); // waits for whatever else this Login is doing
      await eraseUser(db, loginId, now);
      return {};
    });
  },
});

/** An Admin Login owns nothing else, so that nobody uses Tribeo privately with Admin power. */
async function refuseAdmin(db: ClientBase, loginId: string) {
  if ((await db.query("SELECT 1 FROM tribeo.admins WHERE login_id = $1", [loginId])).rowCount) {
    throw new CoreError("not_allowed", "admin_login", "An Admin Login cannot have a User or Provider account.");
  }
}
