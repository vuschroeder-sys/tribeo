import { FlatList, View } from "react-native";
import type { EventCard } from "../data/api";
import { useIsBlocked, useQuery } from "../data/hooks";
import { withGuests } from "../guests";
import { t } from "../i18n";
import { EventRow, Notice, Page, sidePadding, T } from "../ui";
import { DemoDayAfter } from "./AttendanceQuestion";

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
            <T as="title">{t("tabs.calendar")}</T>
            <T style={{ marginTop: 6 }}>{t("calendar.text")}</T>
          </View>
        }
        renderItem={({ item }) => (
          <EventRow event={item} onOpen={onOpen} isBlocked={isBlocked(item.provider.id)}
            extra={item.isCancelled ? t("calendar.cancelled")
              : item.guests.length ? t("calendar.goingWith", { guests: withGuests(item.guests) }) : t("calendar.going")} />
        )}
        ListEmptyComponent={error ? <Notice>{error}</Notice> : data
          ? <Notice>{t("calendar.nothing")}</Notice> : undefined}
        ListFooterComponent={<DemoDayAfter />} />
    </Page>
  );
}
