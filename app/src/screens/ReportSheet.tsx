import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { type Api, EVENT_REASONS } from "../data/api";
import { useStore } from "../data/hooks";
import { api } from "../data/index";
import { type Person, USER_REASONS } from "../data/meeting";
import { t } from "../i18n";
import { CheckBox, optionList, unless } from "../steps";
import { color } from "../theme";
import { Button, Chip, Field, Sheet, StillMissing, T, TextButton } from "../ui";
import { InDanger } from "./Block";

export function ReportUser({ chatId, person, isOver = false, onBlock, onClose }: {
  chatId: string; person: Person; /** The two are in no chat any more. */ isOver?: boolean; onBlock: () => void; onClose: () => void;
}) {
  return (
    <ReportSheet about={person.firstName} nameOf={(reason) => t(`report.user.${reason}`)} reasons={USER_REASONS} onClose={onClose} help={<InDanger />}
      instead={api.canBlock && <TextButton label={t("block.name", { name: person.firstName })} onPress={onBlock} />}
      send={(api, report) => api.reportUser({ chatId, personId: person.id, ...report })}
      afterwards={[t("report.userUnchanged", { name: person.firstName }), t(isOver ? "report.neverPaired" : "report.neverPairedInChat")]} />
  );
}

export function ReportEvent({ eventId, title, onClose }: { eventId: string; title: string; onClose: () => void }) {
  return (
    <ReportSheet about={title} nameOf={(reason) => t(`report.event.${reason}`)} reasons={EVENT_REASONS} onClose={onClose}
      send={(api, report) => api.reportEvent({ eventId, ...report })} afterwards={[t("report.eventUnchanged")]} />
  );
}

function ReportSheet<Reason extends string>({ about, nameOf, reasons, send, afterwards, help, instead, onClose }: {
  about: string; nameOf: (reason: Reason) => string; reasons: readonly Reason[]; afterwards: string[]; onClose: () => void;
  /** Shown before the questions, and another way out after them. */
  help?: ReactNode; instead?: ReactNode;
  send: (api: Api, report: { reason: Reason; description: string; inGoodFaith: true }) => Promise<unknown>;
}) {
  const { run } = useStore();
  const [reason, setReason] = useState<Reason | null>(null);
  const [description, setDescription] = useState("");
  const [inGoodFaith, setInGoodFaith] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const missing = unless(
    [!!reason, t("report.missing.reason")], [!!description.trim(), t("report.missing.description")], [inGoodFaith, t("report.missing.goodFaith")],
  );
  const submit = async () => {
    if (!reason || !inGoodFaith || isSending) return;
    setIsSending(true);
    const refusal = await run((api) => send(api, { reason, description: description.trim(), inGoodFaith }));
    setIsSending(false);
    setProblem(refusal);
    setIsSent(!refusal);
  };

  if (isSent) {
    return (
      <Sheet title={t("report.thanks")} onClose={onClose}>
        <T>{t("report.thanksText")}</T>
        {afterwards.map((line) => <T key={line}>{line}</T>)}
        <Button title={t("common.close")} onPress={onClose} />
        {instead}
      </Sheet>
    );
  }
  return (
    <Sheet title={t("report.title", { about })} onClose={onClose}>
      {help}
      <T as="label">{t("report.whatIsWrong")}</T>
      <View style={optionList}>
        {reasons.map((id) => <Chip key={id} label={nameOf(id)} on={reason === id} onPress={() => setReason(id)} />)}
      </View>
      <Field label={t("report.whatHappened")} lines={3} value={description} onChange={setDescription} placeholder={t("report.ownWords")} />
      <T style={{ color: color.soft, fontSize: 14.5, lineHeight: 20 }}>{t("report.whoReads")}</T>
      <CheckBox label={t("report.goodFaith")} text={t("report.goodFaithText")} isOn={inGoodFaith} onChange={setInGoodFaith} />
      {!!problem && <T as="strong" accessibilityRole="alert">{problem}</T>}
      <View>
        <StillMissing what={missing} />
        <Button title={t(isSending ? "common.oneMoment" : "report.send")} disabled={missing.length > 0 || isSending} onPress={submit} />
      </View>
      {instead}
    </Sheet>
  );
}
