import { useState } from "react";
import { FlatList, Image, Pressable, StyleSheet, View } from "react-native";
import { categoryLook, DRAWING_RATIO } from "../categories";
import { useQuery } from "../data/hooks";
import type { ChatSummary } from "../data/meeting";
import { dayOf, shortDay, timeOf } from "../dates";
import { color } from "../theme";
import { Chip, Notice, Page, Portrait, sidePadding, T } from "../ui";
import { DetailsScreen } from "./DetailsScreen";
import { intentName } from "./MeetSection";

/** All open chats, those of the soonest Event first. */
export function ChatsScreen({ onOpen }: { onOpen: (chatId: string) => void }) {
  const { data, error } = useQuery((api) => api.getChats({}), [], { everySeconds: 10 });
  const [showsDetails, setShowsDetails] = useState(false);
  if (showsDetails) return <DetailsScreen onBack={() => setShowsDetails(false)} />;
  return (
    <Page tone="list">
      <FlatList data={data?.chats ?? []} keyExtractor={({ chatId }) => chatId} contentContainerStyle={[sidePadding, { paddingBottom: 16 }]}
        ListHeaderComponent={
          <View style={{ paddingTop: 20, paddingBottom: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <T as="title">Chats</T>
              <Chip label="Your details" onPress={() => setShowsDetails(true)} />
            </View>
            <T style={{ marginTop: 6 }}>Each chat belongs to an Event and is deleted 24 hours after it.</T>
          </View>
        }
        renderItem={({ item }) => <ChatRow chat={item} onOpen={() => onOpen(item.chatId)} />}
        ListEmptyComponent={error ? <Notice>{error}</Notice> : data ? <Notice>No chats yet. Open an Event you are going to and pick “Get in touch” or “Dating”.</Notice> : undefined} />
    </Page>
  );
}

function ChatRow({ chat: { event, pairedWith, intent, endsAt, lastMessage }, onOpen }: { chat: ChatSummary; onOpen: () => void }) {
  const name = pairedWith?.firstName ?? event.title;
  const last = lastMessage && `${lastMessage.from ? (pairedWith ? "" : `${lastMessage.from.firstName}: `) : "You: "}${lastMessage.text}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Chat ${name}`} onPress={onOpen} style={styles.row}>
      {pairedWith ? <Portrait person={pairedWith} size={64} /> : (
        <View style={styles.tile}>
          <Image source={categoryLook[event.category].drawing} alt="" style={{ width: 58, height: 58 / DRAWING_RATIO }} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <T as="row">{name}</T>
        <T style={styles.small}>{pairedWith ? `Your Pair, ${intentName[intent!]} · ${event.title}` : "Event Chat"}, {shortDay(dayOf(event.startsAt))}</T>
        <T numberOfLines={1} style={{ color: color.soft }}>{last ?? "Say hello!"}</T>
        {!!endsAt && <T as="label" style={styles.small}>Both write by {shortDay(dayOf(endsAt))}, {timeOf(endsAt)}</T>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, borderBottomWidth: 1.5, borderBottomColor: color.line },
  tile: { width: 64, height: 64, borderRadius: 23, backgroundColor: color.sheet, alignItems: "center", justifyContent: "center" },
  small: { fontSize: 14.5, lineHeight: 20 },
});
