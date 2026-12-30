import { api } from "../data/index";
import { t } from "../i18n";
import { color } from "../theme";
import { Button, Rich, Sheet, T } from "../ui";

/** What happens with words an AI reads: who reads them, where, and what is kept (SPEC.md, Data residency and vendors). */
export function AiExplanation({ about, onClose }: { about: "request" | "pairing"; onClose: () => void }) {
  const standInNote = about === "request" ? api.isStandIn && t("ai.demoRequest") : api.meetingDemo && t("ai.demoPairing");
  return (
    <Sheet title={t("ai.title")} onClose={onClose}>
      <T>{t(`ai.${about}.does`)}</T>
      <Rich text="ai.reads" values={{ what: t(`ai.${about}.reads`) }} />
      <Rich text="ai.runs" />
      <Rich text="ai.kept" values={{ what: t(`ai.${about}.kept`) }} />
      {!!standInNote && <T style={{ color: color.soft }}>{t("ai.onDevice", { note: standInNote })}</T>}
      <Button title={t("common.gotIt")} onPress={onClose} />
    </Sheet>
  );
}
