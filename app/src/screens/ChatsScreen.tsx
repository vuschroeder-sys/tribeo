import { useState } from "react";
import { FlatList, Image, Pressable, StyleSheet, View } from "react-native";
import { categoryLook, DRAWING_RATIO } from "../categories";
import { useQuery } from "../data/hooks";
import type { ChatSummary } from "../data/meeting";
import { dayAndTime, dayOfMoment } from "../dateTexts";
import { t } from "../i18n";
import { color } from "../theme";
import { Chip, Notice, Page, Portrait, sidePadding, T } from "../ui";
import { DetailsScreen } from "./DetailsScreen";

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
              <T as="title">{t("tabs.chats")}</T>
              <Chip label={t("details.title")} onPress={() => setShowsDetails(true)} />
            </View>
            <T style={{ marginTop: 6 }}>{t("chats.text")}</T>
          </View>
        }
        renderItem={({ item }) => <ChatRow chat={item} onOpen={() => onOpen(item.chatId)} />}
        ListEmptyComponent={error ? <Notice>{error}</Notice> : data ? <Notice>{t("chats.nothing")}</Notice> : undefined} />
    </Page>
  );
}

function ChatRow({ chat: { event, pairedWith, intent, endsAt, lastMessage }, onOpen }: { chat: ChatSummary; onOpen: () => void }) {
  const name = pairedWith?.firstName ?? event.title;
  const last = lastMessage && (!lastMessage.from ? t("chats.you", { text: lastMessage.text })
    : pairedWith ? lastMessage.text : `${lastMessage.from.firstName}: ${lastMessage.text}`);
  const day = dayOfMoment(event.startsAt);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t("chats.chat", { name })} onPress={onOpen} style={styles.row}>
      {pairedWith ? <Portrait person={pairedWith} size={64} /> : (
        <View style={styles.tile}>
          <Image source={categoryLook[event.category].drawing} alt="" style={{ width: 58, height: 58 / DRAWING_RATIO }} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <T as="row">{name}</T>
        <T style={styles.small}>{pairedWith ? t("chats.yourPair", { intent: t(`intent.${intent!}`), title: event.title, day }) : t("chats.eventChat", { day })}</T>
        <T testID="preview" numberOfLines={1} style={{ color: color.soft }}>{last ?? t("chats.sayHello")}</T>
        {!!endsAt && <T as="label" style={styles.small}>{t("chats.bothWriteBy", { when: dayAndTime(endsAt) })}</T>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, borderBottomWidth: 1.5, borderBottomColor: color.line },
  tile: { width: 64, height: 64, borderRadius: 23, backgroundColor: color.sheet, alignItems: "center", justifyContent: "center" },
  small: { fontSize: 14.5, lineHeight: 20 },
});
