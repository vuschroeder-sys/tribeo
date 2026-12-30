import { type ReactNode, useState } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { useQuery, useStore } from "../data/hooks";
import { api } from "../data/index";
import type { Intent, Meeting } from "../data/meeting";
import { dayOf, shortDay, timeOf } from "../dates";
import { color } from "../theme";
import { Button, Chip, Confirm, Portrait, T } from "../ui";
import { DemoStrip } from "./DemoStrip";
import { MeetSetup, missingFor } from "./MeetSetup";

export const intentName: Record<Intent, string> = { get_in_touch: "Get in touch", dating: "Dating" };

/** Below an Accepted Event: whom to meet there. `onOverlay` shows something over the whole page. */
export function MeetSection({ occurrenceId, onOverlay, onOpenChat }: {
  occurrenceId: string; onOverlay: (overlay: ReactNode) => void; onOpenChat: (chatId: string) => void;
}) {
  const { run } = useStore();
  const [problem, setProblem] = useState<string | null>(null);
  const { data: meeting } = useQuery((api) => api.getMeeting({ occurrenceId }), [occurrenceId], { everySeconds: 10 });
  const { data: profile } = useQuery((api) => api.getMeetingProfile({}), []);
  if (!meeting || !profile) return null;
  const { intents, pairingOn, eventChat, pair } = meeting;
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
        <Confirm title="Are you sure?" action="Yes, switch it off" stay="Keep it" onConfirm={() => apply(next)} onClose={close}
          lines={[`Your Pair with ${name} ends, and the chat is deleted for you both.`]} />,
      );
    } else if (groups.length) {
      onOverlay(<MeetSetup groups={groups} profile={profile} needsPhoto={pairing || dating} onDone={() => apply(next)} onClose={close} />);
    } else {
      apply(next);
    }
  };
  const join = async () => setProblem(await run((api) => api.joinEventChat({ occurrenceId })));
  const toggle = (intent: Intent) => choose({
    intents: (["get_in_touch", "dating"] as const).filter((other) => (other === intent ? !intents.includes(other) : intents.includes(other))),
    pairingOn: intent === "get_in_touch" ? false : pairingOn,
  });

  return (
    <View style={{ gap: 12, marginBottom: 24 }}>
      <T style={onOrange}>Going alone, or up for new faces? Pick one, both or none.</T>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {(["get_in_touch", "dating"] as const).map((intent) => (
          <Chip key={intent} label={intentName[intent]} grow icon={intents.includes(intent) ? "tick" : "plus"} on={intents.includes(intent)} onPress={() => toggle(intent)} />
        ))}
      </View>

      {!!problem && <T as="strong" accessibilityRole="alert" style={onOrange}>{problem}</T>}

      {eventChat && (
        <View style={styles.card}>
          <T as="strong" style={onOrange}>Event Chat</T>
          <T style={onOrange}>{eventChat.isMember ? "For everyone who wants to get in touch at this Event." : "You left this chat. You can come back while the Event is open."}</T>
          {eventChat.isMember
            ? <Button title="Open Event Chat" onPress={() => onOpenChat(eventChat.chatId)} />
            : <Button title="Join again" onPress={() => join()} />}
          <View style={styles.switchLine}>
            <T style={[onOrange, { flex: 1 }]}><T as="strong" style={onOrange}>Pairing:</T> also find me one person who suits me</T>
            <Switch accessibilityLabel="Pairing" value={pairingOn} onValueChange={(on) => choose({ intents, pairingOn: on })}
              trackColor={{ true: color.accent, false: color.line }} thumbColor={color.onAccent} {...{ activeThumbColor: color.onAccent }} />
          </View>
        </View>
      )}
      {intents.includes("dating") && pair.state !== "paired" && (
        <T style={onOrange}>For Dating there is no group chat. Tribeo looks for one person for you.</T>
      )}

      <PairCard pair={pair} onOpenChat={onOpenChat} />
      {api.meetingDemo && intents.length > 0 && (
        <DemoStrip demo={api.meetingDemo} occurrenceId={occurrenceId} jumps={pair.state === "off" ? [] : ["findPair", "nobodyFits", "dayLater"]} />
      )}
    </View>
  );
}

function PairCard({ pair, onOpenChat }: { pair: Meeting["pair"]; onOpenChat: (chatId: string) => void }) {
  if (pair.state === "off") return null;
  if (pair.state === "paired") {
    const { person, intent, chatId, endsAt } = pair;
    return (
      <View style={styles.card}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <Portrait person={person} size={84} />
          <View style={{ flex: 1 }}>
            <T as="heading" style={onOrange}>You and {person.firstName}</T>
            <T style={onOrange}>You both picked {intentName[intent]}.</T>
          </View>
        </View>
        <T style={onOrange}>{pairRule(endsAt)}</T>
        <Button title={`Chat with ${person.firstName}`} onPress={() => onOpenChat(chatId)} />
      </View>
    );
  }
  return (
    <View style={styles.card} aria-live="polite">
      <T as="strong" style={onOrange}>{pair.state === "nobody_fits" ? "Nobody fits yet" : "Looking for someone who suits you"}</T>
      <T style={onOrange}>
        {pair.state === "nobody_fits" ? "Pairing stays on, and we try again every day until the Event."
          : pair.endedWith ? `Your Pair with ${pair.endedWith} has ended. We are looking for someone new.`
          : "As soon as there is a Pair, you both see it here."}
      </T>
    </View>
  );
}

/** What happens to a Pair by itself. */
export const pairRule = (endsAt: string | null) => (endsAt
  ? `Write to each other by ${shortDay(dayOf(endsAt))}, ${timeOf(endsAt)}. If you have not both written within 24 hours, the Pair ends.`
  : "You have both written, so your Pair stays until the Event.");

const onOrange = { color: color.eventInk };
const styles = StyleSheet.create({
  card: { backgroundColor: "rgba(255,250,240,0.6)", borderRadius: 24, padding: 16, gap: 10 },
  switchLine: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
});
