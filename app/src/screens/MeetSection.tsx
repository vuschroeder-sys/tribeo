import { type ReactNode, useState } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { useQuery, useStore } from "../data/hooks";
import { api } from "../data/index";
import type { Intent, Meeting } from "../data/meeting";
import { dayAndTime, dayOfMoment } from "../dateTexts";
import { t } from "../i18n";
import { color } from "../theme";
import { Button, Chip, Confirm, Portrait, Rich, T } from "../ui";
import { DemoStrip } from "./DemoStrip";
import { MeetSetup, missingFor } from "./MeetSetup";

/** Below an Accepted Event: whom to meet there. `onOverlay` shows something over the whole page. */
export function MeetSection({ occurrenceId, onOverlay, onOpenChat }: {
  occurrenceId: string; onOverlay: (overlay: ReactNode) => void; onOpenChat: (chatId: string) => void;
}) {
  const { run } = useStore();
  const [problem, setProblem] = useState<string | null>(null);
  const { data: meeting } = useQuery((api) => api.getMeeting({ occurrenceId }), [occurrenceId], { everySeconds: 10 });
  const { data: given } = useQuery((api) => api.getMeetingProfile({}), []);
  if (!meeting || !given) return null;
  const { intents, pairingOn, eventChat, pair } = meeting;
  // The photo can go while this page is open. The Meeting is asked for again and again, the profile is not.
  const profile = pair.state === "photo_missing" && given.card ? { ...given, card: { ...given.card, photo: null } } : given;
  const close = () => onOverlay(null);

  const apply = async (next: { intents: Intent[]; pairingOn: boolean }) => {
    close();
    setProblem(await run((api) => api.setIntents({ occurrenceId, ...next })));
  };
  /** Asks first for what is missing, or warns first about what would be lost. */
  const choose = (next: { intents: Intent[]; pairingOn: boolean }) => {
    const pairing = next.pairingOn && next.intents.includes("get_in_touch");
    const dating = next.intents.includes("dating");
    const groups = next.intents.length ? missingFor(profile, { pairing, dating }) : [];
    if (pair.state === "paired" && !(pair.intent === "dating" ? dating : pairing)) {
      const name = pair.person.firstName;
      onOverlay(
        <Confirm title={t("meet.sure")} action={t("meet.switchOff")} stay={t("meet.keep")} onConfirm={() => apply(next)} onClose={close}
          lines={[t("meet.pairEnds", { name })]} />,
      );
    } else if (groups.length) {
      onOverlay(<MeetSetup groups={groups} profile={profile} needsPhoto={pairing || dating} onDone={() => apply(next)} onClose={close} />);
    } else {
      apply(next);
    }
  };
  const addPhoto = () => onOverlay(<MeetSetup groups={["card"]} profile={profile} needsPhoto onDone={close} onClose={close} />);
  const join = async () => setProblem(await run((api) => api.joinEventChat({ occurrenceId })));
  const toggle = (intent: Intent) => choose({
    intents: (["get_in_touch", "dating"] as const).filter((other) => (other === intent ? !intents.includes(other) : intents.includes(other))),
    pairingOn: intent === "get_in_touch" ? false : pairingOn,
  });

  return (
    <View style={{ gap: 12, marginBottom: 24 }}>
      <T style={onOrange}>{t("meet.text")}</T>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {(["get_in_touch", "dating"] as const).map((intent) => (
          <Chip key={intent} label={t(`intent.${intent}`)} grow icon={intents.includes(intent) ? "tick" : "plus"} on={intents.includes(intent)} onPress={() => toggle(intent)} />
        ))}
      </View>

      {!!problem && <T as="strong" accessibilityRole="alert" style={onOrange}>{problem}</T>}

      {eventChat && (
        <View style={styles.card}>
          <T as="strong" style={onOrange}>{t("meet.eventChat")}</T>
          <T style={onOrange}>{t(eventChat.isMember ? "meet.chatText" : "meet.chatLeft")}</T>
          {eventChat.isMember
            ? <Button title={t("meet.openChat")} onPress={() => onOpenChat(eventChat.chatId)} />
            : <Button title={t("meet.joinAgain")} onPress={() => join()} />}
          <View style={styles.switchLine}>
            <View style={{ flex: 1 }}><Rich text="meet.pairingText" style={onOrange} /></View>
            <Switch accessibilityLabel={t("meet.pairing")} value={pairingOn} onValueChange={(on) => choose({ intents, pairingOn: on })}
              trackColor={{ true: color.accent, false: color.line }} thumbColor={color.onAccent} {...{ activeThumbColor: color.onAccent }} />
          </View>
        </View>
      )}
      {intents.includes("dating") && pair.state !== "paired" && (
        <T style={onOrange}>{t("meet.noGroupChat")}</T>
      )}

      <PairCard pair={pair} onOpenChat={onOpenChat} onAddPhoto={addPhoto} />
      {api.meetingDemo && intents.length > 0 && (
        <DemoStrip demo={api.meetingDemo} occurrenceId={occurrenceId} jumps={pair.state === "off" ? [] : ["findPair", "dayLater"]} />
      )}
    </View>
  );
}

/** Without a Pair, the same words from the first moment until there is a Pair, whether or not Tribeo has looked already (SPEC.md, Chats and Pairing). */
function PairCard({ pair, onOpenChat, onAddPhoto }: { pair: Meeting["pair"]; onOpenChat: (chatId: string) => void; onAddPhoto: () => void }) {
  if (pair.state === "off") return null;
  if (pair.state === "photo_missing") {
    return (
      <View style={styles.card} aria-live="polite">
        <T as="heading" style={onOrange}>{t("meet.paused")}</T>
        <T style={onOrange}>{t("meet.pausedText")}</T>
        <Button title={t("setup.addPhoto")} onPress={onAddPhoto} />
      </View>
    );
  }
  if (pair.state === "paired") {
    const { person, intent, chatId, endsAt } = pair;
    return (
      <View style={styles.card}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <Portrait person={person} size={84} />
          <View style={{ flex: 1 }}>
            <T as="heading" style={onOrange}>{t("meet.youAnd", { name: person.firstName })}</T>
            <T style={onOrange}>{t("meet.bothPicked", { intent: t(`intent.${intent}`) })}</T>
          </View>
        </View>
        <T style={onOrange}>{pairRule(endsAt)}</T>
        <Button title={t("meet.chatWith", { name: person.firstName })} onPress={() => onOpenChat(chatId)} />
      </View>
    );
  }
  const isOnBreak = pair.state === "ai_budget_used_up";
  return (
    <View style={styles.card} aria-live="polite">
      {(pair.state === "looking" || isOnBreak) && !!pair.endedWith && <T style={onOrange}>{pair.endedWith.firstName ? t("meet.hasEnded", { name: pair.endedWith.firstName }) : t("meet.hasEndedNoName")}</T>}
      <T as="heading" style={onOrange}>{t(isOnBreak ? "meet.paused" : "meet.noMatch")}</T>
      <T style={onOrange}>{pair.state === "ai_budget_used_up" ? t("meet.breakText", { day: dayOfMoment(pair.until) }) : t("meet.noMatchText")}</T>
    </View>
  );
}

/** What happens to a Pair by itself. */
export const pairRule = (endsAt: string | null) => (endsAt ? t("meet.writeBy", { when: dayAndTime(endsAt) }) : t("meet.bothWrote"));

const onOrange = { color: color.eventInk };
const styles = StyleSheet.create({
  card: { backgroundColor: "rgba(255,250,240,0.6)", borderRadius: 24, padding: 16, gap: 10 },
  switchLine: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
});
