import { FlatList, View } from "react-native";
import type { EventCard } from "../data/api";
import { useIsBlocked, useQuery } from "../data/hooks";
import { withGuests } from "../guests";
import { EventRow, Notice, Page, sidePadding, T } from "../ui";

/** The Accepted Events, soonest first. Nothing else is in the calendar. */
export function CalendarScreen({ onOpen }: { onOpen: (event: EventCard) => void }) {
  const { data, error } = useQuery((api) => api.getCalendar({}), []);
  const isBlocked = useIsBlocked();
  return (
    <Page tone="list">
      <FlatList data={data?.entries ?? []} keyExtractor={(entry) => entry.occurrenceId}
        contentContainerStyle={[sidePadding, { paddingBottom: 16 }]}
        ListHeaderComponent={
          <View style={{ paddingTop: 20, paddingBottom: 8 }}>
            <T as="title">Calendar</T>
            <T style={{ marginTop: 6 }}>Events you are going to.</T>
          </View>
        }
        renderItem={({ item }) => (
          <EventRow event={item} onOpen={onOpen} isBlocked={isBlocked(item.provider.id)}
            extra={item.isCancelled ? "This Event does not take place." : `You’re going${item.guests.length ? ` ${withGuests(item.guests)}` : ""}`} />
        )}
        ListEmptyComponent={error ? <Notice>{error}</Notice> : data
          ? <Notice>Nothing here yet. Tap “I’m going” on an Event and it appears here.</Notice> : undefined} />
    </Page>
  );
}
