import { LinearGradient } from "expo-linear-gradient";
import { type ReactNode, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { categoryLook, DRAWING_RATIO } from "../categories";
import { ApiError, type CalendarEntry, CHILD_AGE_BANDS, type ChildAgeBand, type EventCard, type Guest, GUEST_KINDS, type GuestKind } from "../data/api";
import { PROVIDER_BLOCKED, useIsBlocked, useQuery, useStore } from "../data/hooks";
import { api } from "../data/index";
import { dayOf, shortDay, timeOf } from "../dates";
import { ageBandText, guestName, sameGuests, withGuests } from "../guests";
import { color, font, gradient, gutter, radius } from "../theme";
import { Button, Chip, Confirm, Icon, LikeEventButton, Notice, Page, priceOf, Sheet, sidePadding, T, titleSize, TopLine } from "../ui";
import { BlockProvider } from "./Block";
import { EarlierPairs } from "./EarlierPairs";
import { MeetSection } from "./MeetSection";
import { ReportEvent } from "./ReportSheet";

const LANGUAGES: Record<string, string> = { de: "In German", en: "In English" };
const MOST_GUESTS = 20;

/** A Guest while being added: the age band of a child may still be missing. */
type Draft = { kind: "child"; ageBand: ChildAgeBand | null } | { kind: Exclude<GuestKind, "child"> };
const isComplete = (draft: Draft): draft is Guest => draft.kind !== "child" || draft.ageBand !== null;

export function EventScreen({ event: opened, backTo, onBack, onOpenChat, onClosed }: {
  event: EventCard; backTo: string; onBack: () => void; onOpenChat: (chatId: string) => void;
  /** The server no longer lets this User accept this date. */
  onClosed: (occurrenceId: string) => void;
}) {
  const { data, error } = useQuery((api) => api.getCalendar({}), []);
  // The server has no query for a single Event, so the open page keeps the card it came with
  // and follows its own changes.
  const [event, setEvent] = useState(opened);
  /** Lies over the whole page: a question, or the steps before meeting people. */
  const [overlay, setOverlay] = useState<ReactNode>(null);
  const isBlocked = useIsBlocked()(event.provider.id);
  const entry = data?.entries.find(({ occurrenceId }) => occurrenceId === event.occurrenceId);

  return (
    <Page tone="event">
      <View style={sidePadding}>
        <TopLine back={backTo} onBack={onBack} 
          right={!isBlocked && <LikeEventButton event={event} size={28} onLiked={(likedByMe) => setEvent({ ...event, likedByMe })} />} />
      </View>
      {!data && !!error && <View style={sidePadding}><Notice>{error}</Notice></View>}
      {data && <Content key={entry ? "going" : "open"} event={event} entry={entry} isBlocked={isBlocked} onChange={setEvent} onOverlay={setOverlay} onOpenChat={onOpenChat} onClosed={onClosed} />}
      {overlay}
    </Page>
  );
}

function Content({ event, entry, isBlocked, onChange, onOverlay, onOpenChat, onClosed }: {
  event: EventCard; entry: CalendarEntry | undefined; /** The User blocked its Provider. */ isBlocked: boolean; onChange: (event: EventCard) => void;
  onOverlay: (overlay: ReactNode) => void; onOpenChat: (chatId: string) => void; onClosed: (occurrenceId: string) => void;
}) {
  const { run } = useStore();
  const { bottom } = useSafeAreaInsets();
  const saved = entry?.guests ?? [];
  const [guests, setGuests] = useState<Draft[]>(saved);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [isClosed, setIsClosed] = useState(false);

  const isGoing = !!entry;
  const complete = guests.every(isComplete);
  const isChanged = !complete || !sameGuests(guests as Guest[], saved);
  // Someone who is going may still change their Guests when the Event is full.
  const canGo = !event.isCancelled && !isClosed && (isGoing || !event.isFull);
  const { occurrenceId, provider } = event;
  const ages = event.maxAge !== null ? `Ages ${event.minAge} to ${event.maxAge}` : event.minAge ? `From ${event.minAge} years` : null;

  const accept = async () => {
    if (!guests.every(isComplete)) return;
    let isNowClosed = false;
    const problem = await run((api) => api.acceptEvent({ occurrenceId, guests }).catch((error) => {
      isNowClosed = !isGoing && error instanceof ApiError && error.reason === "event_not_available";
      throw error;
    }));
    setRefusal(isNowClosed ? null : problem);
    if (isNowClosed) {
      setIsClosed(true);
      onClosed(occurrenceId);
    }
  };
  const { data: meeting } = useQuery((api) => api.getMeeting({ occurrenceId }), [occurrenceId]);
  const withdraw = async () => {
    onOverlay(null);
    setRefusal(await run((api) => api.withdrawAcceptance({ occurrenceId })));
  };
  /** Warns first when the User would leave people behind. */
  const askToWithdraw = () => {
    const lines = event.isCancelled || !meeting ? [] : [
      ...(meeting.eventChat?.isMember ? ["You leave the Event Chat."] : []),
      ...(meeting.pair.state === "paired"
        ? [`Your Pair with ${meeting.pair.person.firstName} ends, and the chat is deleted for you both. ${meeting.pair.person.firstName} is told that it ended, not why.`]
        : meeting.pair.state !== "off" ? ["Tribeo stops looking for a Pair for you here."] : []),
    ];
    if (!lines.length) return withdraw();
    onOverlay(<Confirm title="Not going after all?" lines={lines} action="Withdraw" stay="I’m still going" onConfirm={withdraw} onClose={() => onOverlay(null)} />);
  };
  const report = () => onOverlay(<ReportEvent eventId={event.eventId} title={event.title} onClose={() => onOverlay(null)} />);
  const { data: ended } = useQuery((api) => api.getEndedPairs({}), []);
  const earlierPairs = ended?.pairs.filter((pair) => pair.occurrenceId === occurrenceId) ?? [];
  const showEarlierPairs = () => onOverlay(
    <Sheet title="Earlier Pairs here" onClose={() => onOverlay(null)}>
      <T>You can still block or report someone after your Pair has ended.</T>
      <EarlierPairs pairs={earlierPairs} onOverlay={onOverlay} />
    </Sheet>,
  );
  const block = () => onOverlay(<BlockProvider provider={provider} isGoing={isGoing} onClose={() => onOverlay(null)} />);
  const unblock = async () => setRefusal(await run((api) => api.unblockProvider({ providerId: provider.id })));
  const likeProvider = async () => {
    const likedByMe = !provider.likedByMe;
    const problem = await run((api) =>
      (likedByMe ? api.likeProvider({ providerId: provider.id }) : api.unlikeProvider({ providerId: provider.id })));
    if (!problem) onChange({ ...event, provider: { ...provider, likedByMe, likeCount: provider.likeCount + (likedByMe ? 1 : -1) } });
  };

  return (
    <>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
        <View style={sidePadding}><T as="title" style={[{ marginBottom: 12 }, titleSize(event.title)]}>{event.title}</T></View>
        <LinearGradient colors={gradient.intoEvent} locations={[0, 0.25, 0.96]}>
        <View style={styles.picture}>
          {event.image ? <Image source={event.image.source} alt={event.image.alt} resizeMode="cover" style={{ width: "100%", height: "100%" }} /> : (
            <>
              <LinearGradient colors={gradient.sceneWall} style={{ flex: 62 }} />
              <LinearGradient colors={gradient.sceneFloor} style={{ flex: 38 }} />
              <Image source={categoryLook[event.category].drawing} alt="" style={styles.drawing} />
            </>
          )}
        </View>
        </LinearGradient>
        <LinearGradient colors={gradient.eventFacts} style={styles.facts}>
          <View style={{ flex: 1 }}>
            <T as="strong" style={onOrange}>{shortDay(dayOf(event.startsAt))}, {timeOf(event.startsAt)} – {timeOf(event.endsAt)}</T>
            <T style={[onOrange, styles.fact]}>{event.venueName}</T>
            <T style={[onOrange, styles.fact]}>{placeOf(event)}</T>
          </View>
          <T as="title" style={[onOrange, { fontSize: 30 }]}>{priceOf(event)}</T>
        </LinearGradient>
        <View style={styles.behindSheet}>
        <LinearGradient colors={gradient.sheet} style={styles.sheet}>
          {api.canMeet && isGoing && !event.isCancelled && (
            <>
              <Heading>Meet people there</Heading>
              <MeetSection occurrenceId={occurrenceId} onOverlay={onOverlay} onOpenChat={onOpenChat} />
            </>
          )}
          {/* Also after withdrawing, which someone may do because of the other person. */}
          {earlierPairs.length > 0 && <View style={styles.earlier}><Link label="Something wrong with an earlier Pair?" onPress={showEarlierPairs} /></View>}
          <Heading>About</Heading>
          <T style={onOrange}>{event.description}</T>
          <T as="strong" style={[onOrange, { marginTop: 6 }]}>{event.whoIsItFor}</T>
          <T style={[onOrange, { marginTop: 6 }]}>{[LANGUAGES[event.language], ages, `${event.distanceKm} km away`].filter(Boolean).join(" · ")}</T>
          {!!event.howToFindUs && <T style={[onOrange, { marginTop: 6 }]}>{event.howToFindUs}</T>}
          {!!event.notes && <T style={[onOrange, { marginTop: 6 }]}>{event.notes}</T>}

          <View style={styles.provider}>
            <View style={{ flex: 1 }}>
              <T as="strong" style={onOrange}>{provider.name}</T>
              <Rating rating={provider.rating} />
              {isBlocked && isGoing && <T style={onOrange}>{PROVIDER_BLOCKED}</T>}
              <T style={onOrange}>Liked by {provider.likeCount} {provider.likeCount === 1 ? "User" : "Users"}</T>
            </View>
            {isBlocked ? <Chip label="Unblock" spoken={`Unblock ${provider.name}`} onPress={unblock} />
              : <Chip label={provider.likedByMe ? "Liked" : "Like Provider"} icon="heart" on={provider.likedByMe} onPress={likeProvider} />}
          </View>

          <View style={styles.links}>
            <Link label="Report this Event" onPress={report} />
            {api.canBlock && !isBlocked && <Link label="Block this Provider" onPress={block} />}
          </View>

          {canGo && !(isBlocked && !isGoing) && (
            <>
              <Heading>{isGoing ? "Your Guests" : "Bringing Guests?"}</Heading>
              <View style={styles.chips}>
                {GUEST_KINDS.map((kind) => (
                  <Chip key={kind} label={guestName[kind]} spoken={`Add ${guestName[kind]}`} icon="plus" grow disabled={guests.length >= MOST_GUESTS}
                    onPress={() => setGuests([...guests, kind === "child" ? { kind, ageBand: null } : { kind }])} />
                ))}
              </View>
              {guests.map((guest, index) => (
                <View key={index} style={styles.guest}>
                  <View style={styles.guestLine}>
                    <T as="strong" style={onOrange}>{guestName[guest.kind]}{guest.kind === "child" && !guest.ageBand ? ": how old?" : ""}</T>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${guestName[guest.kind]}`} style={styles.remove}
                      onPress={() => setGuests(guests.filter((_, other) => other !== index))}>
                      <Icon name="cross" size={18} tint={color.eventInk} />
                    </Pressable>
                  </View>
                  {guest.kind === "child" && (
                    <View style={[styles.chips, { marginBottom: 10 }]}>
                      {CHILD_AGE_BANDS.map((ageBand) => (
                        <Chip key={ageBand} label={ageBandText(ageBand)} spoken={`${ageBand} years`} grow on={guest.ageBand === ageBand}
                          onPress={() => setGuests(guests.map((other, i) => (i === index ? { kind: "child", ageBand } : other)))} />
                      ))}
                    </View>
                  )}
                </View>
              ))}
            </>
          )}
        </LinearGradient>
        </View>
      </ScrollView>

      <View style={[styles.actions, { paddingBottom: Math.max(bottom, 16) }]}>
        {/* The line below says it already. */}
        {!!refusal && !(isBlocked && refusal === PROVIDER_BLOCKED) && <T as="strong" accessibilityRole="alert" style={[onOrange, { textAlign: "center" }]}>{refusal}</T>}
        {event.isCancelled ? (
          <T as="strong" style={[onOrange, styles.status]}>This Event was cancelled.</T>
        ) : isClosed ? (
          // The reason stays unsaid, because it could be gender or age.
          <T as="strong" accessibilityRole="alert" style={[onOrange, styles.status]}>This Event is no longer open to you.</T>
        ) : isBlocked && !isGoing ? (
          <T as="strong" style={[onOrange, styles.status]}>{PROVIDER_BLOCKED}</T>
        ) : !canGo ? (
          <T as="strong" style={[onOrange, styles.status]}>This Event is full.</T>
        ) : !isGoing || isChanged ? (
          <Button light title={isGoing ? "Save Guests" : "I’m going"} disabled={!complete} onPress={accept}
            detail={complete ? withGuests(guests) : "Pick the child’s age"} />
        ) : null}
        {isGoing && (
          <View style={styles.going}>
            {!event.isCancelled && (
              <View style={{ flex: 1 }}>
                <T as="heading" style={onOrange}>You’re going</T>
                {saved.length > 0 && <T style={onOrange}>{withGuests(saved)}</T>}
              </View>
            )}
            <Chip label={event.isCancelled ? "Remove from calendar" : "Withdraw"} onPress={askToWithdraw} grow={event.isCancelled} />
          </View>
        )}
      </View>
    </>
  );
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.link}>
      <T style={[onOrange, { textDecorationLine: "underline" }]}>{label}</T>
    </Pressable>
  );
}

/** Most addresses name the town already. */
export const placeOf = ({ address, townName }: EventCard) => (!address ? townName : address.includes(townName) ? address : `${address}, ${townName}`);

function Rating({ rating }: Pick<EventCard["provider"], "rating">) {
  if (!rating) return <T style={onOrange}>Not enough ratings yet</T>;
  const { average, count } = rating;
  return (
    <View accessible accessibilityLabel={`Rated ${average.toFixed(1)} of 5 stars, from ${count} ratings`} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Icon name="star" size={17} tint={color.eventInk} weight={2} filled />
      <T style={onOrange}><T as="strong" style={onOrange}>{average.toFixed(1)}</T> from {count} ratings</T>
    </View>
  );
}

function Heading({ children }: { children: string }) {
  return <View style={styles.heading}><T as="heading" style={onOrange}>{children}</T></View>;
}

const onOrange = { color: color.eventInk };
const styles = StyleSheet.create({
  picture: { height: 208, marginHorizontal: gutter, borderRadius: radius.photo, overflow: "hidden" },
  drawing: { position: "absolute", bottom: 4, alignSelf: "center", height: 189, width: 189 * DRAWING_RATIO },
  facts: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: gutter + 4, paddingVertical: 12 },
  fact: { fontFamily: font.medium },
  /** Shows behind the round corners of the sheet. */
  behindSheet: { flexGrow: 1, backgroundColor: gradient.eventFacts[1] },
  sheet: { flexGrow: 1, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: gutter, paddingTop: 16, paddingBottom: 20 },
  heading: { borderBottomWidth: 1.5, borderBottomColor: color.eventLine, paddingBottom: 6, marginBottom: 10 },
  provider: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 16 },
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: 24, marginBottom: 12 },
  earlier: { marginBottom: 16 },
  link: { minHeight: 44, justifyContent: "center" },
  chips: { flexDirection: "row", gap: 7 },
  guest: { marginTop: 6 },
  guestLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  remove: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: -10 },
  actions: { backgroundColor: gradient.sheet[1], paddingHorizontal: gutter, paddingTop: 10, gap: 10, borderTopWidth: 1.5, borderTopColor: color.eventLine },
  status: { textAlign: "center", paddingVertical: 12, fontSize: 17 },
  going: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
});
