import { useEffect, useState } from "react";
import { FlatList, Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { categoryLook, DRAWING_RATIO } from "../categories";
import type { Category, EventCard } from "../data/api";
import { useQuery } from "../data/hooks";
import { dayRange } from "../dates";
import type { FeedRequest } from "../feedRequest";
import { color } from "../theme";
import { Button, EventRow, Notice, Page, sidePadding, T, titleSize, TopLine } from "../ui";
import { AiExplanation } from "./AiExplanation";
import { FeedRequestPanel } from "./FeedRequestPanel";

const PAGE = 20;
const MOST = 100;

/** The Feed Request, and below it one Category Feed per picked category, one at a time. */
export function FeedsScreen({ from, to, categories, request, shown, onShow, onBack, onOpen }: {
  from: string; to: string; categories: Category[]; request: FeedRequest; shown: Category; onShow: (category: Category) => void;
  onBack: () => void; onOpen: (event: EventCard) => void;
}) {
  const { answer, isWaiting } = request;
  const [ownPageSize, setPageSize] = useState(PAGE);
  const [isExplaining, setIsExplaining] = useState(false);
  // Fitting Events may sit on any page, so an answer needs all of them.
  const pageSize = answer ? MOST : ownPageSize;
  const { data, error } = useQuery((api) => api.search({ from, to, categories, pageSize }), [from, to, categories, pageSize]);
  const { data: profile } = useQuery((api) => api.getMyProfile({}), []);
  const { width } = useWindowDimensions();
  const look = categoryLook[shown];

  const eventsOf = (category: Category): EventCard[] => {
    const events = data?.feeds.find((feed) => feed.category === category)?.events ?? [];
    if (!answer) return events;
    return (answer.fitting[category] ?? []).flatMap((id) => events.find((event) => event.occurrenceId === id) ?? []);
  };
  const events = eventsOf(shown);
  const nextCursor = data?.feeds.find((feed) => feed.category === shown)?.nextCursor;
  const elsewhere = answer ? categories.filter((category) => category !== shown && eventsOf(category).length) : [];

  // An answer opens on a category that has something, not on an empty one.
  useEffect(() => {
    const fits = (category: Category) => !!answer?.fitting[category]?.length;
    const first = categories.find(fits);
    if (first && !fits(shown)) onShow(first);
  }, [answer]);

  const nothing = () => {
    if (error) return <Notice>{error}</Notice>;
    if (!data) return undefined;
    if (!answer) return <Notice>There are no Events here on these days. Try other dates or another category.</Notice>;
    if (!elsewhere.length) return <Notice>Nothing in this Search fits your words. Change them, or clear them to see all Events again.</Notice>;
    return (
      <View style={{ gap: 10 }}>
        <Notice>Nothing here fits your words, but there is something in:</Notice>
        {elsewhere.map((category) => (
          <Button key={category} title={categoryLook[category].name} detail={`${eventsOf(category).length}`} onPress={() => onShow(category)} />
        ))}
      </View>
    );
  };

  return (
    <Page tone="list">
      <View style={sidePadding}>
        <TopLine back={dayRange(from, to)} onBack={onBack}
          right={profile && `${profile.town.name}, ${profile.radiusKm} km`} />
      </View>
      <FeedRequestPanel request={request} search={{ from, to, categories }} onExplain={() => setIsExplaining(true)} />
      <View style={styles.tabs}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[sidePadding, { gap: 18 }]}>
          {categories.map((category) => {
            const { name, short } = categoryLook[category];
            const count = answer ? eventsOf(category).length : null;
            return (
              <Pressable key={category} role="tab" aria-selected={category === shown}
                accessibilityLabel={count === null ? name : `${name}, ${count} fitting`}
                onPress={() => onShow(category)} style={[styles.tab, category === shown && styles.tabShown]}>
                <T as="label" style={{ color: category === shown ? color.ink : color.soft }}>{short}{count === null ? "" : ` ${count}`}</T>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      {/* A new key starts the list at the top again. */}
      <FlatList key={`${shown} ${answer?.text ?? ""}`} data={events} keyExtractor={(event) => event.occurrenceId}
        style={isWaiting && { opacity: 0.4 }} contentContainerStyle={[sidePadding, { paddingBottom: 16 }]}
        ListHeaderComponent={
          <View style={styles.head}>
            <T as="title" style={[styles.title, titleSize(look.name, width < 400 ? 25 : 30)]}>{look.name}</T>
            <Image source={look.drawing} alt="" style={styles.drawing} />
          </View>
        }
        renderItem={({ item }) => <EventRow event={item} onOpen={onOpen} />}
        ListEmptyComponent={nothing()}
        ListFooterComponent={!answer && nextCursor && pageSize < MOST
          ? <View style={{ paddingTop: 16 }}><Button title="Show more" onPress={() => setPageSize(Math.min(pageSize + PAGE, MOST))} /></View> : undefined} />
      {isExplaining && <AiExplanation about="request" onClose={() => setIsExplaining(false)} />}
    </Page>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 8 },
  title: { flex: 1 },
  drawing: { width: 84, height: 84 / DRAWING_RATIO, marginRight: -10 },
  tabs: { borderBottomWidth: 1.5, borderBottomColor: color.line },
  tab: { minHeight: 44, justifyContent: "center", borderBottomWidth: 4, borderBottomColor: "transparent" },
  tabShown: { borderBottomColor: color.accent },
});
