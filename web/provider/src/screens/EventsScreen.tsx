import type { MyEvent } from "../data/api.ts";
import { dayOf, daysBetween, shortDay, timeOf, today } from "../dates.ts";
import { mainOccurrence, stateOf, upcomingOf } from "../events.ts";
import { drawingOf, rhythmText } from "../lists.ts";
import { to } from "../router.ts";
import { useData, useStore } from "../store.tsx";
import { DateTile, Icon, PageTitle } from "../ui.tsx";

/** How long a new decision is pointed out here. */
const NEW_FOR_DAYS = 14;

export function EventsScreen() {
  const { events, statements } = useData();
  const { unfinished } = useStore();
  const start = (event: MyEvent) => mainOccurrence(event).startsAt;
  const upcoming = events.filter((event) => upcomingOf(event).length).sort((a, b) => start(a).localeCompare(start(b)));
  const over = events.filter((event) => !upcomingOf(event).length).sort((a, b) => start(b).localeCompare(start(a)));
  const recent = statements.find(({ decidedAt }) => daysBetween(dayOf(decidedAt), today()) <= NEW_FOR_DAYS);

  if (!events.length) return <FirstEvent hasDraft={!!unfinished} />;
  return (
    <>
      <div className="title-line">
        <PageTitle>Your Events</PageTitle>
        <a className="button main" href={to("publish")}><Icon name="plus" />{unfinished ? "Finish your Event" : "Publish an Event"}</a>
      </div>
      <p className="lead">Posting is free during the launch phase.</p>
      {recent && (
        <p className="pointer"><Icon name="alert" /><span>Tribeo deleted {recent.occurrenceStartsAt ? `the date ${shortDay(dayOf(recent.occurrenceStartsAt))} of ` : ""}“{recent.eventTitle}”. <a href={to("decisions")}>Read why</a></span></p>
      )}
      <h2>Coming up</h2>
      {upcoming.length ? <EventList events={upcoming} /> : <p>Nothing is planned at the moment.</p>}
      {over.length > 0 && <><h2>Past and cancelled</h2><EventList events={over} isOver /></>}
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
              <h3><a href={to("event", event.eventId)}>{event.title}</a>{state && state !== "Over" && <>{" "}<span className="state">{state}</span></>}</h3>
              <p>{timeOf(occurrence.startsAt)} · {occurrence.venueName}{event.rhythm && <><br />{rhythmText(event.rhythm, day)}, {isOver ? "ended" : `${upcomingOf(event).length} dates to come`}</>}</p>
            </div>
            <Numbers accepted={occurrence.acceptedCount} taken={occurrence.placesTaken} capacity={event.capacity} liked={event.likeCount} acceptedNote={event.rhythm ? `for ${shortDay(day)}` : undefined} />
          </li>
        );
      })}
    </ul>
  );
}

/** All a Provider learns about Users. */
export function Numbers({ accepted, taken, capacity, liked, acceptedNote }: { accepted: number; taken: number; capacity: number | null; liked: number; acceptedNote?: string | undefined }) {
  return (
    <dl className="numbers">
      <div><dt>accepted{acceptedNote && <small>{acceptedNote}</small>}</dt><dd>{accepted}</dd></div>
      <div><dt>places taken<small>{capacity === null ? "with Guests" : `of ${capacity}, with Guests`}</small></dt><dd>{taken}</dd></div>
      <div><dt>liked</dt><dd>{liked}</dd></div>
    </dl>
  );
}

function FirstEvent({ hasDraft }: { hasDraft: boolean }) {
  const { provider } = useData();
  return (
    <div className="first">
      <div>
        <PageTitle>Your first Event</PageTitle>
        <p className="lead">Welcome, {provider.name}. Tell people what is happening at your place, and those nearby who are looking for just that will find it.</p>
        <ol className="promise">
          <li><strong>Describe it in five short steps.</strong> You see at once how it looks in the app.</li>
          <li><strong>See how many people come.</strong> We show you how many accepted and how many liked it, never who.</li>
          <li><strong>Change your mind.</strong> You can edit your text any time, and move or cancel a date.</li>
        </ol>
        <a className="button main" href={to("publish")}><Icon name="plus" />{hasDraft ? "Finish your Event" : "Publish an Event"}</a>
        <p className="below-button">Posting is free during the launch phase.</p>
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
