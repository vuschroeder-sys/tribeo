import { LinearGradient } from "expo-linear-gradient";
import { type ReactNode, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { categoryLook, DRAWING_RATIO } from "../categories";
import { ApiError, type CalendarEntry, CHILD_AGE_BANDS, type ChildAgeBand, type EventCard, type Guest, GUEST_KINDS, type GuestKind } from "../data/api";
import { useIsBlocked, useQuery, useStore } from "../data/hooks";
import { api } from "../data/index";
import { dayAndTime, dayOfMoment, timeSpan } from "../dateTexts";
import { timeOf } from "../dates";
import { number, t } from "../i18n";
import { datesOf, withDate } from "../eventDates";
import { ageBandText, guestName, sameGuests, withGuests } from "../guests";
import { LANGUAGES } from "../languages";
import { color, font, gradient, gutter, radius } from "../theme";
import { Button, Chip, Confirm, Icon, LikeEventButton, Notice, Page, priceOf, Rich, Sheet, sidePadding, T, titleSize, TopLine } from "../ui";
import { BlockProvider } from "./Block";
import { EarlierPairs } from "./EarlierPairs";
import { MeetSection } from "./MeetSection";
import { ReportEvent } from "./ReportSheet";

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
      {data && <Content key={entry ? `going ${event.occurrenceId}` : "open"} event={event} entry={entry} going={data.entries} isBlocked={isBlocked} onChange={setEvent} onOverlay={setOverlay} onOpenChat={onOpenChat} onClosed={onClosed} />}
      {overlay}
    </Page>
  );
}

function Content({ event, entry, going, isBlocked, onChange, onOverlay, onOpenChat, onClosed }: {
  event: EventCard; entry: CalendarEntry | undefined; /** The whole calendar. */ going: CalendarEntry[]; /** The User blocked its Provider. */ isBlocked: boolean; onChange: (event: EventCard) => void;
  onOverlay: (overlay: ReactNode) => void; onOpenChat: (chatId: string) => void; onClosed: (occurrenceId: string) => void;
}) {
  const { run } = useStore();
  const { bottom } = useSafeAreaInsets();
  const saved = entry?.guests ?? [];
  const [guests, setGuests] = useState<Draft[]>(saved);
  const [refusal, setRefusal] = useState<string | null>(null);
  /** The date the server no longer lets this User accept. */
  const [closed, setClosed] = useState<string | null>(null);

  const { occurrenceId, provider } = event;
  const isClosed = closed === occurrenceId;
  const isGoing = !!entry;
  const complete = guests.every(isComplete);
  const isChanged = !complete || !sameGuests(guests as Guest[], saved);
  // Someone who is going may still change their Guests when the Event is full.
  const canGo = !event.isCancelled && !isClosed && (isGoing || !event.isFull);
  const pickDate = (id: string) => {
    setRefusal(null);
    onChange(withDate(event, id));
  };
  // Beside date and place there is only room for something like "8 €"; Providers may write whole sentences.
  const price = priceOf(event);
  const isShortPrice = price.length <= 8;
  const ages = event.maxAge !== null ? t("event.agesBetween", { min: event.minAge, max: event.maxAge }) : event.minAge ? t("event.agesFrom", { min: event.minAge }) : null;

  const accept = async () => {
    if (!guests.every(isComplete)) return;
    let isNowClosed = false;
    const problem = await run((api) => api.acceptEvent({ occurrenceId, guests }).catch((error) => {
      isNowClosed = !isGoing && error instanceof ApiError && error.reason === "event_not_available";
      throw error;
    }));
    setRefusal(isNowClosed ? null : problem);
    if (isNowClosed) {
      setClosed(occurrenceId);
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
      ...(meeting.eventChat?.isMember ? [t("event.leaveChat")] : []),
      ...(meeting.pair.state === "paired"
        ? [t("event.pairEnds", { name: meeting.pair.person.firstName })]
        : meeting.pair.state !== "off" ? [t("event.stopsLooking")] : []),
    ];
    if (!lines.length) return withdraw();
    onOverlay(<Confirm title={t("event.askWithdraw")} lines={lines} action={t("event.withdraw")} stay={t("event.stillGoing")} onConfirm={withdraw} onClose={() => onOverlay(null)} />);
  };
  const report = () => onOverlay(<ReportEvent eventId={event.eventId} title={event.title} onClose={() => onOverlay(null)} />);
  const { data: ended } = useQuery((api) => api.getEndedPairs({}), []);
  const earlierPairs = ended?.pairs.filter((pair) => pair.occurrenceId === occurrenceId) ?? [];
  const showEarlierPairs = () => onOverlay(
    <Sheet title={t("earlierPairs.titleHere")} onClose={() => onOverlay(null)}>
      <T>{t("earlierPairs.text")}</T>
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
            <T as="strong" style={onOrange}>{dayOfMoment(event.startsAt)}, {timeSpan(event.startsAt, event.endsAt)}</T>
            <T style={[onOrange, styles.fact]}>{event.venueName}</T>
            <T style={[onOrange, styles.fact]}>{placeOf(event)}</T>
            {!isShortPrice && <T as="strong" style={onOrange}>{price}</T>}
          </View>
          {isShortPrice && <T as="title" style={[onOrange, { fontSize: 30 }]}>{price}</T>}
        </LinearGradient>
        <View style={styles.behindSheet}>
        <LinearGradient colors={gradient.sheet} style={styles.sheet}>
          {!!event.moreDates?.length && (
            <Dates event={event} isGoingTo={(id) => going.some((other) => other.occurrenceId === id)} onPick={pickDate} />
          )}
          {api.canMeet && isGoing && !event.isCancelled && (
            <>
              <Heading>{t("meet.title")}</Heading>
              <MeetSection key={occurrenceId} occurrenceId={occurrenceId} onOverlay={onOverlay} onOpenChat={onOpenChat} />
            </>
          )}
          {/* Also after withdrawing, which someone may do because of the other person. */}
          {earlierPairs.length > 0 && <View style={styles.earlier}><Link label={t("earlierPairs.link")} onPress={showEarlierPairs} /></View>}
          <Heading>{t("event.about")}</Heading>
          <T style={onOrange}>{event.description}</T>
          <T as="strong" style={[onOrange, { marginTop: 6 }]}>{event.whoIsItFor}</T>
          <T style={[onOrange, { marginTop: 6 }]}>{[languageOf(event), ages, t("event.kmAway", { km: number(event.distanceKm, event.distanceKm % 1 ? 1 : 0) })].filter(Boolean).join(" · ")}</T>
          {!!event.howToFindUs && <T style={[onOrange, { marginTop: 6 }]}>{event.howToFindUs}</T>}
          {!!event.notes && <T style={[onOrange, { marginTop: 6 }]}>{event.notes}</T>}

          <View style={styles.provider}>
            <View style={{ flex: 1 }}>
              <T as="strong" style={onOrange}>{provider.name}</T>
              <Rating rating={provider.rating} />
              {isBlocked && isGoing && <T style={onOrange}>{t("refusal.provider_blocked")}</T>}
              <T style={onOrange}>{t("event.likedBy", { count: provider.likeCount })}</T>
            </View>
            {isBlocked ? <Chip label={t("block.unblock")} spoken={t("block.unblockName", { name: provider.name })} onPress={unblock} />
              : <Chip label={t(provider.likedByMe ? "event.providerLiked" : "event.likeProvider")} icon="heart" on={provider.likedByMe} onPress={likeProvider} />}
          </View>

          <View style={styles.links}>
            <Link label={t("event.report")} onPress={report} />
            {api.canBlock && !isBlocked && <Link label={t("event.blockProvider")} onPress={block} />}
          </View>

          {canGo && !(isBlocked && !isGoing) && (
            <>
              <Heading>{t(isGoing ? "event.yourGuests" : "event.bringingGuests")}</Heading>
              <View style={styles.chips}>
                {GUEST_KINDS.map((kind) => (
                  <Chip key={kind} label={guestName(kind)} spoken={t("event.addGuest", { guest: guestName(kind) })} icon="plus" half disabled={guests.length >= MOST_GUESTS}
                    onPress={() => setGuests([...guests, kind === "child" ? { kind, ageBand: null } : { kind }])} />
                ))}
              </View>
              {guests.map((guest, index) => (
                <View key={index} style={styles.guest}>
                  <View style={styles.guestLine}>
                    <T as="strong" style={onOrange}>{guest.kind === "child" && !guest.ageBand ? t("event.howOld") : guestName(guest.kind)}</T>
                    <Pressable accessibilityRole="button" accessibilityLabel={t("event.removeGuest", { guest: guestName(guest.kind) })} style={styles.remove}
                      onPress={() => setGuests(guests.filter((_, other) => other !== index))}>
                      <Icon name="cross" size={18} tint={color.eventInk} />
                    </Pressable>
                  </View>
                  {guest.kind === "child" && (
                    <View style={[styles.chips, { marginBottom: 10 }]}>
                      {CHILD_AGE_BANDS.map((ageBand) => (
                        <Chip key={ageBand} label={ageBandText(ageBand)} spoken={t("event.years", { band: ageBand })} grow on={guest.ageBand === ageBand}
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
        {!!refusal && !(isBlocked && refusal === t("refusal.provider_blocked")) && <T as="strong" accessibilityRole="alert" style={[onOrange, { textAlign: "center" }]}>{refusal}</T>}
        {event.isCancelled ? (
          <T as="strong" style={[onOrange, styles.status]}>{t("event.isCancelled")}</T>
        ) : isClosed ? (
          // The reason stays unsaid, because it could be gender or age.
          <T as="strong" accessibilityRole="alert" style={[onOrange, styles.status]}>{t("event.isClosed")}</T>
        ) : isBlocked && !isGoing ? (
          <T as="strong" style={[onOrange, styles.status]}>{t("refusal.provider_blocked")}</T>
        ) : !canGo ? (
          <T as="strong" style={[onOrange, styles.status]}>{t("event.isFull")}</T>
        ) : !isGoing || isChanged ? (
          <Button light title={t(isGoing ? "event.saveGuests" : "event.imGoing")} disabled={!complete} onPress={accept}
            detail={complete ? withGuests(guests) : t("event.pickAge")} />
        ) : null}
        {isGoing && (
          <View style={styles.going}>
            {!event.isCancelled && (
              <View style={{ flex: 1 }}>
                <T as="heading" style={onOrange}>{t("event.youreGoing")}</T>
                {saved.length > 0 && <T style={onOrange}>{withGuests(saved)}</T>}
              </View>
            )}
            <Chip label={t(event.isCancelled ? "event.removeFromCalendar" : "event.withdraw")} onPress={askToWithdraw} grow={event.isCancelled} />
          </View>
        )}
      </View>
    </>
  );
}

const FEW_DATES = 6;

/** The dates of an Event that takes place more than once. Each is accepted on its own. */
function Dates({ event, isGoingTo, onPick }: { event: EventCard; isGoingTo: (occurrenceId: string) => boolean; onPick: (occurrenceId: string) => void }) {
  const dates = datesOf(event);
  const [showsAll, setShowsAll] = useState(false);
  const shown = dates.filter(({ occurrenceId }, index) => showsAll || index < FEW_DATES || occurrenceId === event.occurrenceId);
  const sameTime = dates.every(({ startsAt }) => timeOf(startsAt) === timeOf(event.startsAt));
  return (
    <View style={{ marginBottom: 20 }}>
      <Heading>{t("event.dates")}</Heading>
      <T style={[onOrange, { marginBottom: 10 }]}>{t("event.datesText")}</T>
      <View style={styles.chips}>
        {shown.map(({ occurrenceId, startsAt, isFull }) => {
          const date = sameTime ? dayOfMoment(startsAt) : dayAndTime(startsAt);
          const label = isFull ? t("event.dateFull", { date }) : date;
          const isMine = isGoingTo(occurrenceId);
          return (
            <Chip key={occurrenceId} label={label} spoken={isMine ? t("event.dateGoing", { date: label }) : label} icon={isMine ? "tick" : undefined}
              on={occurrenceId === event.occurrenceId} onPress={() => onPick(occurrenceId)} />
          );
        })}
      </View>
      {shown.length < dates.length && <Link label={t("event.allDates", { count: dates.length })} onPress={() => setShowsAll(true)} />}
    </View>
  );
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.link}>
      <T style={[onOrange, { textDecorationLine: "underline" }]}>{label}</T>
    </Pressable>
  );
}

/** null for a language the app has no word for. */
const languageOf = ({ language }: EventCard) => (language in LANGUAGES ? t("event.inLanguage", { language: t(`spoken.${language as "de"}`) }) : null);

/** Most addresses name the town already. */
export const placeOf = ({ address, townName }: EventCard) => (!address ? townName : address.includes(townName) ? address : `${address}, ${townName}`);

function Rating({ rating }: Pick<EventCard["provider"], "rating">) {
  if (!rating) return <T style={onOrange}>{t("event.notRated")}</T>;
  const shown = { average: number(rating.average, 1), count: rating.count };
  return (
    <View accessible accessibilityLabel={t("event.rated", shown)} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Icon name="star" size={17} tint={color.eventInk} weight={2} filled />
      <Rich text="event.rating" values={shown} style={onOrange} />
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
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  guest: { marginTop: 6 },
  guestLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  remove: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: -10 },
  actions: { backgroundColor: gradient.sheet[1], paddingHorizontal: gutter, paddingTop: 10, gap: 10, borderTopWidth: 1.5, borderTopColor: color.eventLine },
  status: { textAlign: "center", paddingVertical: 12, fontSize: 17 },
  going: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
});
