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
  /** Null when the address is unknown or not confirmed, or the password is wrong. Never says which. */
  signIn(email: string, password: string): Promise<Session | null>;
  /** The Login an access token belongs to, or null when the token is not valid. */
  verify(accessToken: string): Promise<string | null>;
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
export interface EmailService {
  send(email: Email): Promise<void>;
}

export interface Geocoder {
  /** Null when the address is not found. */
  geocode(address: string): Promise<{ latitude: number; longitude: number; townName: string } | null>;
}

export interface Services {
  signIn: SignInService;
  email: EmailService;
  geocoder: Geocoder;
}
