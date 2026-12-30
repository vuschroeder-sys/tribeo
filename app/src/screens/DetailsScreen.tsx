import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useQuery, useStore } from "../data/hooks";
import { account, api } from "../data/index";
import { t } from "../i18n";
import { color } from "../theme";
import { Chip, Confirm, Page, Portrait, sidePadding, T, TextButton, TopLine, useBackButton } from "../ui";
import { BlockedScreen } from "./BlockedScreen";
import { LanguageSwitch } from "./LanguageSwitch";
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

  if (showsBlocked) return <BlockedScreen backTo={t("details.title")} onBack={() => setShowsBlocked(false)} />;
  return (
    <Page tone="list">
      <View style={sidePadding}><TopLine back={t("tabs.chats")} onBack={onBack} /></View>
      <ScrollView contentContainerStyle={[sidePadding, { gap: 14, paddingBottom: 20 }]}>
        <T as="title">{t("details.title")}</T>
        <View style={styles.card}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Portrait person={card ?? { firstName: "?", photo: null }} size={72} />
            <View style={{ flex: 1 }}>
              <T as="heading">{card?.firstName ?? t("details.yourName")}</T>
              <T>{t("details.cardText")}</T>
            </View>
          </View>
          <Chip label={card ? t("details.changeCard") : t("details.addCard")} onPress={() => setEditing(["card"])} />
        </View>
        <View style={styles.card}>
          <T as="heading">{t("details.pairingTitle")}</T>
          <T>{pairing ? t("details.pairingText") : t("details.pairingEmpty")}</T>
          {pairing && <Chip label={t("details.changePairing")} onPress={() => setEditing(["pairing"])} />}
        </View>
        <View style={styles.card}>
          <T as="heading">{t("details.datingTitle")}</T>
          <T>{datingConsent ? t("details.datingOn") : t("details.datingOff")}</T>
          {dating && <Chip label={t("details.changeDating")} onPress={() => setEditing(["dating"])} />}
          {datingConsent && <TextButton label={t("details.turnDatingOff")} onPress={() => setIsLeavingDating(true)} />}
        </View>
        {api.canBlock && (
          <View style={styles.card}>
            <T as="heading">{t("block.title")}</T>
            <T>{t("details.blockedText")}</T>
            <Chip label={t("details.blocked")} onPress={() => setShowsBlocked(true)} />
          </View>
        )}
        {/* With an account it is in the Profile. */}
        {!account && <View style={styles.card}><LanguageSwitch /></View>}
      </ScrollView>
      {editing && (
        <MeetSetup groups={editing} profile={profile} needsPhoto={!!pairing} onDone={() => setEditing(null)} onClose={() => setEditing(null)} />
      )}
      {isLeavingDating && (
        <Confirm title={t("details.askDatingOff")} action={t("details.turnDatingOff")} stay={t("details.keepDating")} onClose={() => setIsLeavingDating(false)}
          lines={[t("details.datingDeleted"), t("details.restStays")]}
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
