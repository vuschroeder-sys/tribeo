import { T } from "../ui";

/** The server stores which wording someone agreed to. A changed text needs a new name, there and here. */
export const DATING_CONSENT_VERSION = "draft-1";

/** What someone agrees to for dating. A draft: a lawyer has to check it before real Users see it. */
export function DatingConsentText() {
  return (
    <>
      <T>What you look for in dating says a lot about you. So Tribeo asks for your consent first, only for this.</T>
      <T><T as="strong">If you agree,</T> Tribeo keeps your answers to a few dating questions and uses them only to find you a Pair for dating.</T>
      <T><T as="strong">Who sees them:</T> no other User. The person you are paired with sees your first name and photo.</T>
      <T><T as="strong">You can change your mind</T> at any time under “Your details”. That deletes your dating answers and ends your dating Pairs. Everything else stays.</T>
    </>
  );
}
