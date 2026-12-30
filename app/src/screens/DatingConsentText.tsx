import { type AppLanguage, appLanguage, t } from "../i18n";
import { Rich, T } from "../ui";

/** The server stores which wording someone agreed to. A changed text needs a new name, there and here. */
const VERSIONS: Record<AppLanguage, string> = { en: "draft-1", de: "draft-1-de" };
/** The wording that is on the screen now. */
export const datingConsentVersion = () => VERSIONS[appLanguage()];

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
