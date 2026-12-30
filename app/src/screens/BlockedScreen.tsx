import { type ReactNode, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import type { Api } from "../data/api";
import { useQuery, useStore } from "../data/hooks";
import { dayOf, shortDay } from "../dates";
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
        <T as="title">Blocked</T>
        <T>Nobody here is told that you blocked them, or that you undo it.</T>
        {!!message && <Notice>{message}</Notice>}
        {data && (
          <>
            <View style={styles.card}>
              <T as="heading">People</T>
              {data.people.map(({ blockId, firstName, eventTitle, startsAt }) => (
                <Line key={blockId} name={firstName ?? "Deleted account"} detail={`${eventTitle}, ${shortDay(dayOf(startsAt))}`}
                  onUndo={() => undo((api) => api.unblockUser({ blockId }))} />
              ))}
              {!data.people.length && <T>You have not blocked anyone.</T>}
            </View>
            <View style={styles.card}>
              <T as="heading">Providers</T>
              {data.providers.map(({ providerId, name }) => (
                <Line key={providerId} name={name} onUndo={() => undo((api) => api.unblockProvider({ providerId }))} />
              ))}
              {!data.providers.length && <T>You have not blocked any Provider.</T>}
            </View>
            {!!ended?.pairs.length && (
              <View style={styles.card}>
                <T as="heading">Earlier Pairs</T>
                <T>You can still block or report someone after your Pair has ended.</T>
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
      <Chip label="Unblock" spoken={`Unblock ${name}`} onPress={onUndo} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: color.sheet, borderRadius: 24, padding: 16, gap: 12 },
  line: { flexDirection: "row", alignItems: "center", gap: 12 },
});
