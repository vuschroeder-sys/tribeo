import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useStore } from "../data/hooks";
import { type Person, REPORT_REASONS, type ReportReason } from "../data/meeting";
import { color } from "../theme";
import { Button, Chip, Field, Icon, Sheet, StillMissing, T } from "../ui";

const reasonName: Record<ReportReason, string> = {
  harassment: "Harassing or threatening", fake: "Not a real person", underage: "Seems under 18", spam: "Selling something", other: "Something else",
};

export function ReportSheet({ chatId, person, onClose }: { chatId: string; person: Person; onClose: () => void }) {
  const { run } = useStore();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [description, setDescription] = useState("");
  const [inGoodFaith, setInGoodFaith] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const missing = [
    ...(reason ? [] : ["what is wrong"]), ...(description.trim() ? [] : ["what happened"]), ...(inGoodFaith ? [] : ["the tick for good faith"]),
  ];
  const send = async () => {
    if (!reason || !inGoodFaith) return;
    const refusal = await run((api) => api.reportUser({ chatId, personId: person.id, reason, description: description.trim(), inGoodFaith }));
    setProblem(refusal);
    setIsSent(!refusal);
  };

  if (isSent) {
    return (
      <Sheet title="Thank you" onClose={onClose}>
        <T>A person at Tribeo will look at your report and tell you what came of it. Until then nothing changes for {person.firstName}.</T>
        <T>You can leave this chat at any time.</T>
        <Button title="Close" onPress={onClose} />
      </Sheet>
    );
  }
  return (
    <Sheet title={`Report ${person.firstName}`} onClose={onClose}>
      <T as="label">What is wrong?</T>
      <View style={styles.reasons}>
        {REPORT_REASONS.map((id) => <Chip key={id} label={reasonName[id]} on={reason === id} onPress={() => setReason(id)} />)}
      </View>
      <Field label="What happened?" lines={3} value={description} onChange={setDescription} placeholder="Tell us in your own words" />
      <Pressable role="checkbox" aria-checked={inGoodFaith} accessibilityLabel="I report this in good faith" onPress={() => setInGoodFaith(!inGoodFaith)} style={styles.promise}>
        <View style={[styles.box, inGoodFaith && { backgroundColor: color.accent, borderColor: color.accent }]}>
          {inGoodFaith && <Icon name="tick" size={16} tint={color.onAccent} weight={3} />}
        </View>
        <T style={{ flex: 1 }}>I report this in good faith. To the best of my knowledge it is true.</T>
      </Pressable>
      {!!problem && <T as="strong" accessibilityRole="alert">{problem}</T>}
      <View>
        <StillMissing what={missing} />
        <Button title="Send report" disabled={missing.length > 0} onPress={send} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  reasons: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  promise: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  box: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: color.soft, alignItems: "center", justifyContent: "center" },
});
