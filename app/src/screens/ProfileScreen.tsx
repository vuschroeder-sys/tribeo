import { useState } from "react";
import { ScrollView, View } from "react-native";
import type { Account } from "../data/api";
import { useQuery } from "../data/hooks";
import { api } from "../data/index";
import { LANGUAGES } from "../languages";
import { color } from "../theme";
import { Button, Chip, Notice, Page, sidePadding, T } from "../ui";
import { BlockedScreen } from "./BlockedScreen";

/** The User's own Profile. Changing the Search Area comes once the server can do it. */
export function ProfileScreen({ account }: { account: Account }) {
  const { data: profile, error } = useQuery((api) => api.getMyProfile({}), []);
  const [showsBlocked, setShowsBlocked] = useState(false);
  if (showsBlocked) return <BlockedScreen backTo="You" onBack={() => setShowsBlocked(false)} />;
  return (
    <Page tone="list">
      <ScrollView contentContainerStyle={[sidePadding, { gap: 14, paddingTop: 20, paddingBottom: 20 }]}>
        <T as="title">You</T>
        {!!error && !profile && <Notice>{error}</Notice>}
        {profile && (
          <View style={{ backgroundColor: color.sheet, borderRadius: 24, padding: 16, gap: 8 }}>
            <T><T as="strong">You search in:</T> {profile.town.name}, up to {profile.radiusKm} km around</T>
            <T><T as="strong">Your languages:</T> {profile.languages.map((code) => LANGUAGES[code] ?? code).join(", ")}</T>
            <T><T as="strong">Year of birth:</T> {profile.yearOfBirth}</T>
            <T style={{ color: color.soft }}>Only you see this.</T>
          </View>
        )}
        {api.canBlock && <Chip label="Blocked people and Providers" onPress={() => setShowsBlocked(true)} />}
        <Button title="Sign out" onPress={account.signOut} />
      </ScrollView>
    </Page>
  );
}
