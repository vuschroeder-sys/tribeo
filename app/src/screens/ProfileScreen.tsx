import { ScrollView, View } from "react-native";
import type { Account } from "../data/api";
import { useQuery } from "../data/hooks";
import { LANGUAGES } from "../languages";
import { color } from "../theme";
import { Button, Notice, Page, sidePadding, T } from "../ui";

/** The User's own Profile. Changing the Search Area comes once the server can do it. */
export function ProfileScreen({ account }: { account: Account }) {
  const { data: profile, error } = useQuery((api) => api.getMyProfile({}), []);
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
        <Button title="Sign out" onPress={account.signOut} />
      </ScrollView>
    </Page>
  );
}
