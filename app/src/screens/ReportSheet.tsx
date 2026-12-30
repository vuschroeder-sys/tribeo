import { useState } from "react";
import { View } from "react-native";
import { type Api, EVENT_REASONS, type EventReason } from "../data/api";
import { useStore } from "../data/hooks";
import { type Person, USER_REASONS, type UserReason } from "../data/meeting";
import { CheckBox, optionList } from "../steps";
import { Button, Chip, Field, Sheet, StillMissing, T } from "../ui";

const userReasonName: Record<UserReason, string> = {
  harassment: "Harassing or threatening", fake: "Not a real person", underage: "Seems under 18", spam: "Selling something", other: "Something else",
};
const eventReasonName: Record<EventReason, string> = {
  not_an_event: "Not an organised Event", misleading: "Wrong or misleading", unsafe: "Dangerous", illegal: "Against the law", other: "Something else",
};

export function ReportUser({ chatId, person, onClose }: { chatId: string; person: Person; onClose: () => void }) {
  return (
    <ReportSheet about={person.firstName} names={userReasonName} reasons={USER_REASONS} onClose={onClose}
      send={(api, report) => api.reportUser({ chatId, personId: person.id, ...report })}
      afterwards={[`Until then nothing changes for ${person.firstName}, and nobody tells them about it.`, "Tribeo will not pair the two of you again. You can leave this chat at any time."]} />
  );
}

export function ReportEvent({ eventId, title, onClose }: { eventId: string; title: string; onClose: () => void }) {
  return (
    <ReportSheet about={title} names={eventReasonName} reasons={EVENT_REASONS} onClose={onClose}
      send={(api, report) => api.reportEvent({ eventId, ...report })} afterwards={["Until then the Event stays as it is."]} />
  );
}

function ReportSheet<Reason extends string>({ about, names, reasons, send, afterwards, onClose }: {
  about: string; names: Record<Reason, string>; reasons: readonly Reason[]; afterwards: string[]; onClose: () => void;
  send: (api: Api, report: { reason: Reason; description: string; inGoodFaith: true }) => Promise<unknown>;
}) {
  const { run } = useStore();
  const [reason, setReason] = useState<Reason | null>(null);
  const [description, setDescription] = useState("");
  const [inGoodFaith, setInGoodFaith] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const missing = [
    ...(reason ? [] : ["what is wrong"]), ...(description.trim() ? [] : ["what happened"]), ...(inGoodFaith ? [] : ["the tick for good faith"]),
  ];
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
      <Sheet title="Thank you" onClose={onClose}>
        <T>A person at Tribeo will look at your report and tell you here what came of it.</T>
        {afterwards.map((line) => <T key={line}>{line}</T>)}
        <Button title="Close" onPress={onClose} />
      </Sheet>
    );
  }
  return (
    <Sheet title={`Report ${about}`} onClose={onClose}>
      <T as="label">What is wrong?</T>
      <View style={optionList}>
        {reasons.map((id) => <Chip key={id} label={names[id]} on={reason === id} onPress={() => setReason(id)} />)}
      </View>
      <Field label="What happened?" lines={3} value={description} onChange={setDescription} placeholder="Tell us in your own words" />
      <CheckBox label="I report this in good faith" text="I report this in good faith. To the best of my knowledge it is true." isOn={inGoodFaith} onChange={setInGoodFaith} />
      {!!problem && <T as="strong" accessibilityRole="alert">{problem}</T>}
      <View>
        <StillMissing what={missing} />
        <Button title={isSending ? "One moment …" : "Send report"} disabled={missing.length > 0 || isSending} onPress={submit} />
      </View>
    </Sheet>
  );
}
