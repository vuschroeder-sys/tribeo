import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { type Api, ApiError } from "../data/api";
import { useStore } from "../data/hooks";
import type { Person } from "../data/meeting";
import { color } from "../theme";
import { Confirm, T, TextButton } from "../ui";

/** Asks once before a person is blocked. In a Pair Chat the Pair ends with it. */
export function BlockUser({ chatId, person: { id, firstName }, isPair, onDone, onClose }: {
  chatId: string; person: Person; isPair: boolean; onDone: () => void; onClose: () => void;
}) {
  return (
    <AskToBlock name={firstName} onDone={onDone} onClose={onClose} block={(api) => api.blockUser({ chatId, personId: id }).catch((error) => {
        // Either an earlier try did arrive, or the Pair ended in the meantime and nobody is blocked. Never claim the first.
        if (error instanceof ApiError && error.reason === "chat_gone") {
          throw new ApiError(error.reason, `This chat is already gone. Please look under “Your details” whether ${firstName} is blocked.`);
        }
        throw error;
      })}
      lines={[
        ...(isPair ? ["Your Pair ends at once, and this chat is deleted for you both."] : []),
        "You no longer get each other’s messages, and Tribeo does not pair the two of you.",
        `${firstName} is not told that you blocked them, and can still come to the Event.`,
      ]} />
  );
}

export function BlockProvider({ provider: { id, name }, isGoing, onClose }: {
  provider: { id: string; name: string }; isGoing: boolean; onClose: () => void;
}) {
  return (
    <AskToBlock name={name} onDone={onClose} onClose={onClose} block={(api) => api.blockProvider({ providerId: id })}
      lines={[
        "Their Events no longer appear in your Search or under Liked.",
        ...(isGoing ? ["You are still going to this Event, until you withdraw."] : ["Events you are going to stay in your calendar."]),
        "The Provider is not told.",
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
    <Confirm title={`Block ${name}?`} lines={[...lines, "You can undo this in Chats, under “Your details”."]} action={`Block ${name}`} stay="Cancel" isWanted onConfirm={confirm} onClose={onClose}>
      {!!problem && <T as="strong" accessibilityRole="alert">{problem}</T>}
    </Confirm>
  );
}

/** Tribeo cannot help someone who is in danger. The police can. */
export function InDanger() {
  return (
    <View style={styles.danger}>
      <T><T as="strong">Threatened or in danger?</T> The police are there for you day and night. The emergency number in Germany is 110.</T>
      {/* A quiet link: big buttons get tapped by mistake. */}
      <TextButton label="Call 110" onPress={() => Linking.openURL("tel:110").catch(() => {})} />
    </View>
  );
}

const styles = StyleSheet.create({
  danger: { borderWidth: 1.5, borderColor: color.line, borderRadius: 18, paddingHorizontal: 12, paddingTop: 10 },
});
