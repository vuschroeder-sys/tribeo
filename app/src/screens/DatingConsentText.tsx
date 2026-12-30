import { t } from "../i18n";
import { Rich, T } from "../ui";

/** The server stores which wording someone agreed to. A changed text needs a new name, there and here. */
// TODO: "draft-1-de" for the German wording, as soon as the server accepts it (agreed with Tribeo_core).
export const DATING_CONSENT_VERSION = "draft-1";

/** What someone agrees to for dating. A draft: a lawyer has to check it before real Users see it. */
export function DatingConsentText() {
  return (
    <>
      <T>{t("datingConsent.why")}</T>
      <Rich text="datingConsent.agree" />
      <Rich text="datingConsent.who" />
      <Rich text="datingConsent.change" />
    </>
  );
}
