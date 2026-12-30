import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useQuery, useStore } from "../data/hooks";
import { api } from "../data/index";
import { color } from "../theme";
import { Chip, Confirm, Page, Portrait, sidePadding, T, TextButton, TopLine, useBackButton } from "../ui";
import { BlockedScreen } from "./BlockedScreen";
import { MeetSetup, type SetupGroup } from "./MeetSetup";

/** What the User gave for meeting people, to change it or to turn dating off. */
export function DetailsScreen({ onBack }: { onBack: () => void }) {
  const { run } = useStore();
  const { data: profile } = useQuery((api) => api.getMeetingProfile({}), []);
  const [editing, setEditing] = useState<SetupGroup[] | null>(null);
  const [isLeavingDating, setIsLeavingDating] = useState(false);
  const [showsBlocked, setShowsBlocked] = useState(false);
  useBackButton(onBack);
  if (!profile) return <Page tone="list" />;
  const { card, pairing, datingConsent, dating } = profile;

  if (showsBlocked) return <BlockedScreen backTo="Your details" onBack={() => setShowsBlocked(false)} />;
  return (
    <Page tone="list">
      <View style={sidePadding}><TopLine back="Chats" onBack={onBack} /></View>
      <ScrollView contentContainerStyle={[sidePadding, { gap: 14, paddingBottom: 20 }]}>
        <T as="title">Your details</T>
        <View style={styles.card}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Portrait person={card ?? { firstName: "?", photo: null }} size={72} />
            <View style={{ flex: 1 }}>
              <T as="heading">{card?.firstName ?? "Your name"}</T>
              <T>This is all that others see.</T>
            </View>
          </View>
          <Chip label={card ? "Change name or photo" : "Add name and photo"} onPress={() => setEditing(["card"])} />
        </View>
        <View style={styles.card}>
          <T as="heading">Pairing Profile</T>
          <T>{pairing ? "Used at every Event where Pairing is on. Nobody else sees it." : "Tribeo asks for it when you first switch Pairing on."}</T>
          {pairing && <Chip label="Change your Pairing Profile" onPress={() => setEditing(["pairing"])} />}
        </View>
        <View style={styles.card}>
          <T as="heading">Dating</T>
          <T>{datingConsent ? "Dating is on. You gave your consent." : "Dating is off. You can pick it on the page of an Event you are going to."}</T>
          {dating && <Chip label="Change your dating answers" onPress={() => setEditing(["dating"])} />}
          {datingConsent && <TextButton label="Turn dating off" onPress={() => setIsLeavingDating(true)} />}
        </View>
        {api.canBlock && (
          <View style={styles.card}>
            <T as="heading">Blocked</T>
            <T>People and Providers you want nothing to do with. You can also block an earlier Pair here.</T>
            <Chip label="Block or unblock" onPress={() => setShowsBlocked(true)} />
          </View>
        )}
      </ScrollView>
      {editing && (
        <MeetSetup groups={editing} profile={profile} needsPhoto={!!pairing} onDone={() => setEditing(null)} onClose={() => setEditing(null)} />
      )}
      {isLeavingDating && (
        <Confirm title="Turn dating off?" action="Turn dating off" stay="Keep it on" onClose={() => setIsLeavingDating(false)}
          lines={["Your dating answers are deleted, and your dating Pairs end with their chats.", "Your Pairing Profile and your Event Chats stay."]}
          onConfirm={async () => {
            await run((api) => api.withdrawDatingConsent({}));
            setIsLeavingDating(false);
          }} />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: color.sheet, borderRadius: 24, padding: 16, gap: 12, alignItems: "stretch" },
});
