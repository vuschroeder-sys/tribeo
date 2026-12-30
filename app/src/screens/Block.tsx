import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { type Api, ApiError } from "../data/api";
import { useStore } from "../data/hooks";
import type { Person } from "../data/meeting";
import { t } from "../i18n";
import { color } from "../theme";
import { Confirm, Rich, T, TextButton } from "../ui";

/** Asks once before a person is blocked. In a Pair Chat the Pair ends with it. */
export function BlockUser({ chatId, person: { id, firstName }, isPair, onDone, onClose }: {
  chatId: string; person: Person; isPair: boolean; onDone: () => void; onClose: () => void;
}) {
  return (
    <AskToBlock name={firstName} onDone={onDone} onClose={onClose} block={(api) => api.blockUser({ chatId, personId: id }).catch((error) => {
        // Either an earlier try did arrive, or the Pair ended in the meantime and nobody is blocked. Never claim the first.
        if (error instanceof ApiError && error.reason === "chat_gone") {
          throw new ApiError("chat_gone_before_block", { name: firstName });
        }
        throw error;
      })}
      lines={[
        ...(isPair ? [t("block.endsPair")] : []),
        t("block.noMessages"),
        t("block.userNotTold", { name: firstName }),
      ]} />
  );
}

export function BlockProvider({ provider: { id, name }, isGoing, onClose }: {
  provider: { id: string; name: string }; isGoing: boolean; onClose: () => void;
}) {
  return (
    <AskToBlock name={name} onDone={onClose} onClose={onClose} block={(api) => api.blockProvider({ providerId: id })}
      lines={[
        t("block.providerGone"),
        t(isGoing ? "block.stillGoing" : "block.eventsStay"),
        t("block.providerNotTold"),
      ]} />
  );
}

function AskToBlock({ name, lines, block, onDone, onClose }: {
  name: string; lines: string[]; block: (api: Api) => Promise<unknown>; onDone: () => void; onClose: () => void;
}) {
  const { run } = useStore();
  const [problem, setProblem] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const confirm = async () => {
    if (isSending) return;
    setIsSending(true);
    const refusal = await run(block);
    setIsSending(false);
    if (refusal) setProblem(refusal);
    else onDone();
  };
  return (
    <Confirm title={t("block.ask", { name })} lines={[...lines, t("block.undo")]} action={t("block.name", { name })} stay={t("common.cancel")} isWanted onConfirm={confirm} onClose={onClose}>
      {!!problem && <T as="strong" accessibilityRole="alert">{problem}</T>}
    </Confirm>
  );
}

/** Tribeo cannot help someone who is in danger. The police can. */
export function InDanger() {
  return (
    <View style={styles.danger}>
      <Rich text="block.danger" />
      {/* A quiet link: big buttons get tapped by mistake. */}
      <TextButton label={t("block.call")} onPress={() => Linking.openURL("tel:110").catch(() => {})} />
    </View>
  );
}

const styles = StyleSheet.create({
  danger: { borderWidth: 1.5, borderColor: color.line, borderRadius: 18, paddingHorizontal: 12, paddingTop: 10 },
});
