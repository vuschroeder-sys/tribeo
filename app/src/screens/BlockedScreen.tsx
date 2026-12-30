import { type ReactNode, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import type { Api } from "../data/api";
import { useQuery, useStore } from "../data/hooks";
import { dayOfMoment } from "../dateTexts";
import { t } from "../i18n";
import { color } from "../theme";
import { Chip, Notice, Page, sidePadding, T, TopLine, useBackButton } from "../ui";
import { EarlierPairs } from "./EarlierPairs";

/** Everyone the User has blocked, each with the way back, and earlier Pairs who can still be blocked. */
export function BlockedScreen({ backTo, onBack }: { backTo: string; onBack: () => void }) {
  const { run } = useStore();
  const { data, error } = useQuery((api) => api.getBlocks({}), []);
  const { data: ended } = useQuery((api) => api.getEndedPairs({}), []);
  const [overlay, setOverlay] = useState<ReactNode>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useBackButton(onBack);
  const undo = async (command: (api: Api) => Promise<unknown>) => setProblem(await run(command));
  const message = problem ?? error;

  return (
    <Page tone="list">
      <View style={sidePadding}><TopLine back={backTo} onBack={onBack} /></View>
      <ScrollView contentContainerStyle={[sidePadding, { gap: 14, paddingBottom: 20 }]}>
        <T as="title">{t("block.title")}</T>
        <T>{t("block.listText")}</T>
        {!!message && <Notice>{message}</Notice>}
        {data && (
          <>
            <View style={styles.card}>
              <T as="heading">{t("block.people")}</T>
              {data.people.map(({ blockId, firstName, eventTitle, startsAt }) => (
                <Line key={blockId} name={firstName ?? t("common.deletedAccount")} detail={`${eventTitle}, ${dayOfMoment(startsAt)}`}
                  onUndo={() => undo((api) => api.unblockUser({ blockId }))} />
              ))}
              {!data.people.length && <T>{t("block.noPeople")}</T>}
            </View>
            <View style={styles.card}>
              <T as="heading">{t("block.providers")}</T>
              {data.providers.map(({ providerId, name }) => (
                <Line key={providerId} name={name} onUndo={() => undo((api) => api.unblockProvider({ providerId }))} />
              ))}
              {!data.providers.length && <T>{t("block.noProviders")}</T>}
            </View>
            {!!ended?.pairs.length && (
              <View style={styles.card}>
                <T as="heading">{t("earlierPairs.title")}</T>
                <T>{t("earlierPairs.text")}</T>
                <EarlierPairs pairs={ended.pairs} onOverlay={setOverlay} />
              </View>
            )}
          </>
        )}
      </ScrollView>
      {overlay}
    </Page>
  );
}

function Line({ name, detail, onUndo }: { name: string; detail?: string; onUndo: () => void }) {
  return (
    <View style={styles.line}>
      <View style={{ flex: 1 }}>
        <T as="strong">{name}</T>
        {!!detail && <T style={{ fontSize: 14.5, lineHeight: 20 }}>{detail}</T>}
      </View>
      <Chip label={t("block.unblock")} spoken={t("block.unblockName", { name })} onPress={onUndo} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: color.sheet, borderRadius: 24, padding: 16, gap: 12 },
  line: { flexDirection: "row", alignItems: "center", gap: 12 },
});
