import { useState } from "react";
import { FlatList, View } from "react-native";
import type { EventCard } from "../data/api";
import { useQuery } from "../data/hooks";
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
            <T as="title">Liked</T>
            <T style={{ marginTop: 6 }}>Events you like, and all Events of Providers you like.</T>
          </View>
        }
        renderItem={({ item }) => <EventRow event={item} onOpen={onOpen} />}
        ListEmptyComponent={error ? <Notice>{error}</Notice> : data
          ? <Notice>Nothing here yet. Tap the heart on an Event, or like a Provider on an Event’s page.</Notice> : undefined}
        ListFooterComponent={data?.nextCursor && pageSize < MOST
          ? <View style={{ paddingTop: 16 }}><Button title="Show more" onPress={() => setPageSize(Math.min(pageSize + PAGE, MOST))} /></View> : undefined} />
    </Page>
  );
}
