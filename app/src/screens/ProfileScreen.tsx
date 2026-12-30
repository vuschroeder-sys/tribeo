import { useState } from "react";
import { ScrollView, View } from "react-native";
import type { Account } from "../data/api";
import { useQuery } from "../data/hooks";
import { api } from "../data/index";
import { t } from "../i18n";
import { LANGUAGES } from "../languages";
import { color } from "../theme";
import { Button, Chip, Notice, Page, Rich, sidePadding, T } from "../ui";
import { AccountScreen } from "./AccountScreen";
import { BlockedScreen } from "./BlockedScreen";
import { LanguageSwitch } from "./LanguageSwitch";

/** The User's own Profile. Changing the Search Area comes once the server can do it. */
export function ProfileScreen({ account }: { account: Account }) {
  const { data: profile, error } = useQuery((api) => api.getMyProfile({}), []);
  const [showsBlocked, setShowsBlocked] = useState(false);
  const [showsAccount, setShowsAccount] = useState(false);
  if (showsAccount) return <AccountScreen account={account} onBack={() => setShowsAccount(false)} />;
  if (showsBlocked) return <BlockedScreen backTo={t("tabs.you")} onBack={() => setShowsBlocked(false)} />;
  return (
    <Page tone="list">
      <ScrollView contentContainerStyle={[sidePadding, { gap: 14, paddingTop: 20, paddingBottom: 20 }]}>
        <T as="title">{t("you.title")}</T>
        {!!error && !profile && <Notice>{error}</Notice>}
        {profile && (
          <View style={card}>
            <Rich text="you.searchIn" values={{ town: profile.town.name, km: profile.radiusKm }} />
            <Rich text="you.languages" values={{ languages: profile.languages.map((code) => LANGUAGES[code] ?? code).join(", ") }} />
            <Rich text="you.yearOfBirth" values={{ year: profile.yearOfBirth }} />
            <T style={{ color: color.soft }}>{t("you.onlyYou")}</T>
          </View>
        )}
        <View style={card}><LanguageSwitch /></View>
        {api.canBlock && <Chip label={t("you.blocked")} onPress={() => setShowsBlocked(true)} />}
        {account.canLeave && <Chip label={t("account.title")} onPress={() => setShowsAccount(true)} />}
        <Button title={t("you.signOut")} onPress={account.signOut} />
      </ScrollView>
    </Page>
  );
}

const card = { backgroundColor: color.sheet, borderRadius: 24, padding: 16, gap: 8 };
