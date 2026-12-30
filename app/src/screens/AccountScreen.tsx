import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { type Account, ApiError } from "../data/api";
import { messageOf } from "../data/hooks";
import { today } from "../dates";
import { t } from "../i18n";
import { saveFile } from "../saveFile";
import { color } from "../theme";
import { Button, Chip, Field, Page, Sheet, sidePadding, T, TextButton, TopLine, useBackButton } from "../ui";

/** The User's own data as a file, and deleting the account. Both ask for the password again (SPEC.md, Accounts). */
export function AccountScreen({ account, onBack }: { account: Account; onBack: () => void }) {
  const [password, setPassword] = useState("");
  const [busyWith, setBusyWith] = useState<"export" | "deletion" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** Too many wrong passwords. */
  const [isLocked, setIsLocked] = useState(false);
  const [hasFile, setHasFile] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  useBackButton(onBack);
  const isReady = !!password && !busyWith;

  const run = async (what: "export" | "deletion", work: () => Promise<void>) => {
    if (busyWith) return;
    setBusyWith(what);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(messageOf(error));
      setIsLocked(error instanceof ApiError && error.reason === "too_many_attempts");
    } finally {
      setBusyWith(null);
    }
  };
  const save = () => run("export", async () => {
    const data = await account.exportMyData({ password });
    await saveFile(`tribeo-${today()}.json`, JSON.stringify(data, null, 2));
    setHasFile(true);
  });
  // Afterwards nobody is signed in, and this page is gone.
  const deleteAll = () => run("deletion", () => account.deleteUser({ password }));
  const alert = !!problem && <T as="strong" accessibilityRole="alert">{isLocked ? `${problem} ${t("account.newPassword")}` : problem}</T>;
  const saved = hasFile && !problem && <T as="label" aria-live="polite">{t("account.saved")}</T>;
  // With too many wrong passwords the download is refused too.
  const offersFile = !hasFile && !(problem && isLocked);
  const saveTitle = t(busyWith === "export" ? "common.oneMoment" : "account.save");

  return (
    <Page tone="list">
      <View style={sidePadding}><TopLine back={t("tabs.you")} onBack={onBack} /></View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[sidePadding, { gap: 14, paddingBottom: 20 }]}>
          <T as="title">{t("account.title")}</T>
          <Field label={t("signIn.password")} hint={t("account.passwordHint")} value={password} onChange={setPassword} secureTextEntry autoCapitalize="none"
            autoComplete="current-password" maxLength={200} />
          {!isAsking && alert}
          <View style={styles.card}>
            <T as="heading">{t("account.saveTitle")}</T>
            <T>{t("account.saveText")}</T>
            <Button title={saveTitle} disabled={!isReady} onPress={save} />
            {!isAsking && saved}
          </View>
          <View style={styles.card}>
            <T as="heading">{t("account.deleteTitle")}</T>
            <T>{t("account.deleteText")}</T>
            <Chip label={t("account.delete")} disabled={!isReady} onPress={() => {
              setProblem(null);
              setIsAsking(true);
            }} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      {isAsking && (
        <Sheet title={t("account.ask")} onClose={() => setIsAsking(false)}>
          <T>{t("account.forGood")}</T>
          <T>{t("account.messagesStay")}</T>
          <T>{t("account.providerStays")}</T>
          {offersFile && <T as="strong">{t("account.notSaved")}</T>}
          {saved}
          {alert}
          {offersFile && <Chip label={saveTitle} disabled={!isReady} onPress={save} />}
          <Button title={t("account.keep")} onPress={() => setIsAsking(false)} />
          <TextButton label={t(busyWith === "deletion" ? "common.oneMoment" : "account.deleteForGood")} onPress={deleteAll} />
        </Sheet>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: color.sheet, borderRadius: 24, padding: 16, gap: 12, alignItems: "stretch" },
});
