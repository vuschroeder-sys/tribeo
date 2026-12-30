import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import type { Category } from "../data/api";
import { api } from "../data/index";
import { examplesFor, type FeedRequest } from "../feedRequest";
import { color, font, gradient, noBrowserFrame, radius } from "../theme";
import { Icon, T } from "../ui";
import { TEST_SERVER_NOTE } from "./AiExplanation";

/** The Feed Request: the one place where a User says in words what they feel like. */
export function FeedRequestPanel({ request, search, onExplain }: {
  request: FeedRequest; search: { from: string; to: string; categories: Category[] }; onExplain: () => void;
}) {
  const { draft, answer, isWaiting, hasFailed } = request;
  const [hasFocus, setHasFocus] = useState(false);
  const canSend = !!draft.trim();
  const standInNote = api.standInNote ?? (answer?.judgedBy === "stand_in" && TEST_SERVER_NOTE);

  return (
    <LinearGradient colors={gradient.request} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.panel}>
      {answer || isWaiting ? (
        <View style={styles.sent} aria-live="polite">
          <View style={{ flex: 1 }}>
            <T as="label" style={styles.small}>{isWaiting ? "Looking for what fits …" : "Events that fit"}</T>
            <T as="strong" numberOfLines={2} style={styles.quote}>„{answer?.text ?? draft}“</T>
          </View>
          {isWaiting && <ActivityIndicator color={color.eventInk} />}
          <PanelButton label={isWaiting ? "Stop" : "Change"} onPress={request.change} />
          {!isWaiting && (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear your words" onPress={request.clear} style={styles.clear}>
              <Icon name="cross" size={20} tint={color.eventInk} />
            </Pressable>
          )}
        </View>
      ) : (
        <>
          <T as="heading" style={styles.heading}>Tell us what you feel like</T>
          <View style={[styles.field, hasFocus && { borderColor: color.accent }]}>
            <TextInput value={draft} onChangeText={request.setDraft} accessibilityLabel="Tell us what you feel like"
              placeholder="etwas Sportliches mit einer Freundin, nichts zu Lautes" placeholderTextColor={color.soft}
              multiline numberOfLines={2} maxLength={300} submitBehavior="submit" returnKeyType="send"
              onSubmitEditing={() => request.send(draft)}
              onKeyPress={(event) => {
                // In the browser, Enter would start a new line.
                const { key, shiftKey } = event.nativeEvent as { key: string; shiftKey?: boolean };
                if (key === "Enter" && shiftKey === false) {
                  event.preventDefault();
                  request.send(draft);
                }
              }}
              onFocus={() => setHasFocus(true)} onBlur={() => setHasFocus(false)} style={styles.input} />
            <Pressable accessibilityRole="button" accessibilityLabel="Find what fits" disabled={!canSend} onPress={() => request.send(draft)}
              style={[styles.send, !canSend && { backgroundColor: color.range }]}>
              <Icon name="send" tint={canSend ? color.onAccent : color.ink} weight={2.6} />
            </Pressable>
          </View>
          {hasFailed ? (
            <T as="strong" accessibilityRole="alert" style={[styles.small, { marginTop: 8 }]}>
              The AI cannot be reached right now, so you see all Events. Please try again later.
            </T>
          ) : !canSend && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              style={styles.examples} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
              {examplesFor(search).map((example) => (
                <Pressable key={example} accessibilityRole="button" accessibilityLabel={`Example: ${example}`} hitSlop={5}
                  onPress={() => request.send(example)} style={styles.example}>
                  <T style={styles.small}>{example}</T>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </>
      )}
      {answer?.moreCandidates && <T style={[styles.small, { marginTop: 4 }]}>Too many Events to compare them all. We looked at the first ones.</T>}
      <Pressable accessibilityRole="button" accessibilityLabel="An AI reads your words. How it works" onPress={onExplain} hitSlop={8} style={styles.hint}>
        <T style={styles.small}>An AI reads your words. <T as="label" style={[styles.small, styles.link]}>How it works</T></T>
      </Pressable>
      {!!standInNote && <T style={[styles.small, { fontSize: 13, lineHeight: 17 }]}>{standInNote}</T>}
    </LinearGradient>
  );
}

function PanelButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.change}>
      <T as="label" style={[styles.small, { fontSize: 15 }]}>{label}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: { marginHorizontal: 12, borderRadius: radius.photo, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10 },
  heading: { color: color.eventInk, fontSize: 21, lineHeight: 25, marginBottom: 8 },
  field: { flexDirection: "row", alignItems: "center", backgroundColor: color.onAccent, borderRadius: 26, borderWidth: 2, borderColor: color.onAccent, paddingLeft: 16, paddingRight: 4 },
  input: { flex: 1, height: 52, paddingVertical: 6, fontFamily: font.medium, fontSize: 16, lineHeight: 20, color: color.body, textAlignVertical: "center", ...noBrowserFrame },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: color.accent, alignItems: "center", justifyContent: "center", marginLeft: 8 },
  examples: { marginTop: 8, marginHorizontal: -16, flexGrow: 0 },
  example: { height: 34, borderRadius: 17, backgroundColor: "rgba(255,255,255,0.6)", paddingHorizontal: 13, justifyContent: "center" },
  small: { fontSize: 14, lineHeight: 19, color: color.eventInk },
  hint: { marginTop: 8 },
  link: { textDecorationLine: "underline" },
  sent: { flexDirection: "row", alignItems: "center", gap: 8 },
  quote: { color: color.eventInk, fontSize: 17, lineHeight: 22 },
  change: { minHeight: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: "rgba(255,255,255,0.7)", justifyContent: "center" },
  clear: { width: 40, height: 44, alignItems: "center", justifyContent: "center", marginRight: -8 },
});
