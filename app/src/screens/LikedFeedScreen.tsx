import { useState } from "react";
import { FlatList, View } from "react-native";
import type { EventCard } from "../data/api";
import { useQuery } from "../data/hooks";
import { t } from "../i18n";
import { Button, EventRow, Notice, Page, sidePadding, T } from "../ui";

const PAGE = 20;
const MOST = 100;

/** Liked Events and the upcoming Events of Liked Providers, soonest first. */
export function LikedFeedScreen({ onOpen }: { onOpen: (event: EventCard) => void }) {
  const [pageSize, setPageSize] = useState(PAGE);
  const { data, error } = useQuery((api) => api.getLikedFeed({ pageSize }), [pageSize]);
  return (
    <Page tone="list">
      <FlatList data={data?.events ?? []} keyExtractor={(event) => event.occurrenceId}
        contentContainerStyle={[sidePadding, { paddingBottom: 16 }]}
        ListHeaderComponent={
          <View style={{ paddingTop: 20, paddingBottom: 8 }}>
            <T as="title">{t("tabs.liked")}</T>
            <T style={{ marginTop: 6 }}>{t("liked.text")}</T>
          </View>
        }
        renderItem={({ item }) => <EventRow event={item} onOpen={onOpen} />}
        ListEmptyComponent={error ? <Notice>{error}</Notice> : data
          ? <Notice>{t("liked.nothing")}</Notice> : undefined}
        ListFooterComponent={data?.nextCursor && pageSize < MOST
          ? <View style={{ paddingTop: 16 }}><Button title={t("common.showMore")} onPress={() => setPageSize(Math.min(pageSize + PAGE, MOST))} /></View> : undefined} />
    </Page>
  );
}
