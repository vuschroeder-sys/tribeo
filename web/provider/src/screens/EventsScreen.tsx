import type { MyEvent } from "../data/api.ts";
import { dayOf, daysBetween, shortDay, timeOf, today } from "../dates.ts";
import { mainOccurrence, stateOf, upcomingOf } from "../events.ts";
import { t } from "../i18n.ts";
import { drawingOf, rhythmText } from "../lists.ts";
import { to } from "../router.ts";
import { useData, useStore } from "../store.tsx";
import { DateTile, Icon, PageTitle, Rich } from "../ui.tsx";

/** How long a new decision is pointed out here. */
const NEW_FOR_DAYS = 14;

export function EventsScreen() {
  const { events, statements, provider } = useData();
  const { unfinished } = useStore();
  const start = (event: MyEvent) => mainOccurrence(event).startsAt;
  const upcoming = events.filter((event) => upcomingOf(event).length).sort((a, b) => start(a).localeCompare(start(b)));
  const over = events.filter((event) => !upcomingOf(event).length).sort((a, b) => start(b).localeCompare(start(a)));
  const recent = statements.find(({ decidedAt }) => daysBetween(dayOf(decidedAt), today()) <= NEW_FOR_DAYS);

  if (!events.length) return <FirstEvent hasDraft={!!unfinished} />;
  return (
    <>
      <div className="title-line">
        <PageTitle>{t("events.title")}</PageTitle>
        <a className="button main" href={to("publish")}><Icon name="plus" />{t(unfinished ? "events.finish" : "events.publish")}</a>
      </div>
      <p className="lead">{t("events.free")}</p>
      {recent && (
        <p className="pointer"><Icon name="alert" /><span>
          <Rich text={recent.occurrenceStartsAt ? "events.deletedDate" : "events.deletedEvent"} parts={{ why: <a href={to("decisions")} /> }}
            values={{ title: recent.eventTitle, day: recent.occurrenceStartsAt ? shortDay(dayOf(recent.occurrenceStartsAt)) : "" }} />
        </span></p>
      )}
      <Likes count={provider.likeCount} />
      <h2>{t("events.upcoming")}</h2>
      {upcoming.length ? <EventList events={upcoming} /> : <p>{t("events.nothing")}</p>}
      {over.length > 0 && <><h2>{t("events.past")}</h2><EventList events={over} isOver /></>}
    </>
  );
}

function EventList({ events, isOver = false }: { events: MyEvent[]; isOver?: boolean }) {
  return (
    <ul className="events">
      {events.map((event) => {
        const occurrence = mainOccurrence(event);
        const state = stateOf(occurrence);
        const day = dayOf(occurrence.startsAt);
        return (
          <li key={event.eventId} className="event">
            <DateTile category={event.category} startsAt={occurrence.startsAt} isQuiet={isOver} />
            <img className={event.image ? "thumb" : "thumb drawn"} src={event.image?.url ?? drawingOf(event.category)} alt="" />
            <div className="event-text">
              <h3><a href={to("event", event.eventId)}>{event.title}</a>{state && state !== "over" && <>{" "}<span className="state">{t(`state.${state}`)}</span></>}</h3>
              <p>{timeOf(occurrence.startsAt)} · {occurrence.venueName}{event.rhythm && <><br />{t(isOver ? "events.ended" : "events.toCome", { rhythm: rhythmText(event.rhythm, day), count: upcomingOf(event).length })}</>}</p>
            </div>
            <Numbers accepted={occurrence.acceptedCount} taken={occurrence.placesTaken} capacity={event.capacity} liked={event.likeCount} isSeries={!!event.rhythm} acceptedNote={event.rhythm ? t("events.forDay", { day: shortDay(day) }) : undefined} />
          </li>
        );
      })}
    </ul>
  );
}

/** Users who like the Provider itself. The likes of an Event are in its Numbers. */
const Likes = ({ count }: { count: number }) => (
  <div className="likes">
    <Icon name="heart" size={34} />
    <div>
      <p className="likes-count">{count ? <Rich text="events.likeYou" values={{ count }} parts={{ strong: <strong /> }} /> : t("events.noLikes")}</p>
      <p className="hint">{t("events.likesHint")}</p>
    </div>
  </div>
);

/** All a Provider learns about Users. */
export function Numbers({ accepted, taken, capacity, liked, isSeries, acceptedNote }: { accepted: number; taken: number; capacity: number | null; liked: number; isSeries: boolean; acceptedNote?: string | undefined }) {
  return (
    <dl className="numbers">
      <div><dt>{t("events.accepted")}{acceptedNote && <small>{acceptedNote}</small>}</dt><dd>{accepted}</dd></div>
      <div><dt>{t("events.placesTaken")}<small>{capacity === null ? t("events.withGuests") : t("events.ofPlaces", { capacity })}</small></dt><dd>{taken}</dd></div>
      <div><dt>{t("events.liked")}{isSeries && <small>{t("events.allDates")}</small>}</dt><dd>{liked}</dd></div>
    </dl>
  );
}

function FirstEvent({ hasDraft }: { hasDraft: boolean }) {
  const { provider } = useData();
  return (
    <div className="first">
      <div>
        <PageTitle>{t("events.firstTitle")}</PageTitle>
        <p className="lead">{t("events.firstLead", { name: provider.name })}</p>
        <ol className="promise">
          {(["events.first1", "events.first2", "events.first3"] as const).map((text) => <li key={text}><Rich text={text} parts={{ strong: <strong /> }} /></li>)}
        </ol>
        <a className="button main" href={to("publish")}><Icon name="plus" />{t(hasDraft ? "events.finish" : "events.publish")}</a>
        <p className="below-button">{t("events.free")}</p>
      </div>
      <Drawings />
    </div>
  );
}

export const Drawings = () => (
  <div className="drawings" aria-hidden="true">
    {(["culture_stage", "going_out_social", "sport_outdoors", "learning_creative", "community_engagement", "kids_family"] as const).map((category) => <img key={category} src={drawingOf(category)} alt="" />)}
  </div>
);
