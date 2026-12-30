import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useStore } from "../data/hooks";
import type { MeetingDemo } from "../data/meeting";
import { color } from "../theme";
import { T } from "../ui";

type Jump = "findPair" | "nobodyFits" | "dayLater";
const names: Record<Jump, string> = { findPair: "A Pair was found", nobodyFits: "Nobody fits yet", dayLater: "24 hours later" };

/** Not part of the app: jumps to what would take hours. Dashed, so that nobody takes it for a feature. */
export function DemoStrip({ demo, occurrenceId, jumps }: { demo: MeetingDemo; occurrenceId: string; jumps: Jump[] }) {
  const { run } = useStore();
  const [outcome, setOutcome] = useState<string | null>(null);
  const jump = async (to: Jump) => {
    const refusal = await run(async () => setOutcome(await demo[to](occurrenceId)));
    if (refusal) setOutcome(refusal);
  };
  return (
    <View style={styles.strip}>
      <T style={styles.text}>{demo.note}</T>
      {jumps.length > 0 && (
        <View style={styles.jumps}>
          {jumps.map((to) => (
            <Pressable key={to} accessibilityRole="button" accessibilityLabel={`Demo: ${names[to]}`} hitSlop={4} onPress={() => jump(to)} style={styles.jump}>
              <T as="label" style={styles.text}>{names[to]}</T>
            </Pressable>
          ))}
        </View>
      )}
      {!!outcome && <T aria-live="polite" as="label" style={styles.text}>{outcome}</T>}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { borderWidth: 1.5, borderStyle: "dashed", borderColor: color.eventInk, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  jumps: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  jump: { minHeight: 36, borderRadius: 8, backgroundColor: color.sheet, paddingHorizontal: 10, justifyContent: "center" },
  text: { fontSize: 13.5, lineHeight: 18, color: color.eventInk },
});
