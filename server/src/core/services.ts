import type { Judge } from "../matching/judge.ts";

// What the core needs from outside companies. Each has a local stand-in in src/local;
// the real ones (Supabase, Brevo, a geocoder still to be chosen) will fill the same interfaces.

/**
 * Keeps email addresses and passwords. The core only ever knows the Login's id.
 *
 * A password is set only by someone who opened the link in the email, never before. Otherwise
 * whoever registers an address first, or last, could choose the password its owner then confirms.
 *
 * With Supabase: `signUp` is admin.generateLink({ type: "signup" }) with a random password that is
 * thrown away; it makes the link without sending an email and gives an unconfirmed address a new one.
 * Known difference: there each new link ends the one before, so a stranger who keeps registering an
 * address can keep its owner's links from working. Limit how often an address gets a new link.
 * `confirm` is verifyOtp({ type: "signup", token_hash }) followed by admin.updateUserById({ password }).
 * Do not use Supabase's own signUp: for an unconfirmed address it keeps the first password.
 * None of this has been tried against a real Supabase project yet.
 */
export interface SignInService {
  /**
   * Starts a Login, or gives an unconfirmed one a further link. Older links should keep working, so
   * that a stranger registering the same address cannot end the link its owner is about to open.
   * "taken" means a confirmed Login exists; the core must not pass that on to the client.
   */
  signUp(email: string): Promise<{ loginId: string; confirmationToken: string } | "taken">;
  /**
   * Confirms the address and sets the password, once per Login: all its links end, and of two used at
   * the same moment one wins. False when the token is unknown, expired or no longer needed.
   */
  confirm(confirmationToken: string, password: string): Promise<boolean>;
  /**
   * Starts a reset for a forgotten password: a token that works once and for an hour. Null when the address is
   * unknown or not confirmed; the core must not pass that on. With Supabase admin.generateLink({ type: "recovery" }).
   */
  startReset(email: string): Promise<{ loginId: string; resetToken: string } | null>;
  /**
   * Sets a new password and ends all sessions and all other reset links of the Login. Returns the Login, or null
   * when the token is unknown, expired or used. With Supabase verifyOtp({ type: "recovery", token_hash }), then
   * admin.updateUserById({ password }) and admin.signOut with the scope "global".
   */
  reset(resetToken: string, password: string): Promise<string | null>;
  /** Null when the address is unknown or not confirmed, or the password is wrong. Never says which. */
  signIn(email: string, password: string): Promise<Session | null>;
  /**
   * Is this the password of the Login? Asked before something that cannot be undone. Starts no session that lasts:
   * with Supabase signInWithPassword, and then signOut for that session.
   */
  isPassword(loginId: string, password: string): Promise<boolean>;
  /** The Login an access token belongs to, or null when the token is not valid. */
  verify(accessToken: string): Promise<string | null>;
  /**
   * For Admins: the addresses of these Logins; unknown ones are missing. With Supabase one
   * admin.getUserById each, or one query if the core may read its table.
   */
  emailsOf(loginIds: string[]): Promise<Map<string, string>>;
  /** For Admins: Logins whose address contains this text, upper or lower case. With Supabase the `filter` of admin.listUsers. */
  findByEmail(part: string, limit: number): Promise<Map<string, string>>;
  /** Deletes address, password and sessions, so that the person can register again. No error when there is nothing. */
  remove(loginId: string): Promise<void>;
}
export interface Session {
  loginId: string;
  accessToken: string;
  expiresAt: Date;
}

export interface Email {
  to: string;
  subject: string;
  text: string;
}
/** Written only after the answer, when its time must not show whether there is something to send. null: nothing. */
export type EmailToCome = Email | (() => Promise<Email | null>);
export interface EmailService {
  send(email: Email): Promise<void>;
}

export interface Geocoder {
  /** Null when the address is not found. */
  geocode(address: string): Promise<{ latitude: number; longitude: number; townName: string } | null>;
}

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export interface Image {
  type: (typeof IMAGE_TYPES)[number];
  bytes: Uint8Array;
}

/** Keeps the pictures of Events under a random path. Whoever knows the address of a picture can open it. */
export interface ImageStorage {
  save(image: Image): Promise<{ path: string }>;
  read(path: string): Promise<Image | null>;
  remove(path: string): Promise<void>;
  /** Made from the path alone, without asking the service. */
  urlOf(path: string): string;
}

/** Keeps Users' photos. Nobody can open one here directly: the core reads it and decides who gets it. */
export interface PhotoStorage {
  save(image: Image): Promise<{ path: string }>;
  read(path: string): Promise<Image | null>;
  remove(path: string): Promise<void>;
}

export interface Services {
  signIn: SignInService;
  email: EmailService;
  geocoder: Geocoder;
  images: ImageStorage;
  photos: PhotoStorage;
  judge: Judge;
  /** Told to the User with every judged Feed Request. */
  judgedBy: "stand_in" | "ai";
}
