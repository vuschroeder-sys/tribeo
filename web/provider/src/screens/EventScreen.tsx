import { useState } from "react";
import type { MyEvent, Occurrence } from "../data/api.ts";
import { dayOf, shortDay, whenText } from "../dates.ts";
import { acceptedIn, isUpcoming, mainOccurrence, placeOf, stateOf, upcomingOf } from "../events.ts";
import { agesText, categoryLook, count, drawingOf, languageName, openToName, rhythmText } from "../lists.ts";
import { to } from "../router.ts";
import { useStore } from "../store.tsx";
import { Button, Confirm, PageTitle } from "../ui.tsx";
import { Numbers } from "./EventsScreen.tsx";

export function EventScreen({ event }: { event: MyEvent }) {
  const { run, goAndTell } = useStore();
  const [cancelling, setCancelling] = useState<Occurrence | "all" | null>(null);
  const upcoming = upcomingOf(event);
  const main = mainOccurrence(event);
  const isSeries = event.rhythm !== null;
  const state = stateOf(main);

  const cancel = async () => {
    const isAll = cancelling === "all";
    const refusal = await run((api) => (cancelling && !isAll
      ? api.cancelOccurrence({ occurrenceId: (cancelling as Occurrence).occurrenceId }) : api.cancelEvent({ eventId: event.eventId })));
    if (!refusal) {
      setCancelling(null);
      goAndTell(isAll ? `“${event.title}” is cancelled.` : `${shortDay(dayOf((cancelling as Occurrence).startsAt))} is cancelled.`, "event", event.eventId);
    }
    return refusal;
  };
  const affected = cancelling === "all" ? upcoming : cancelling ? [cancelling] : [];

  return (
    <>
      <PageTitle back={{ href: to("events"), label: "Your Events" }}>{event.title}</PageTitle>
      <div className="event-head">
        <img className={event.image ? "event-photo" : "event-photo drawn"} src={event.image?.url ?? drawingOf(event.category)} alt={event.image?.alt ?? ""} />
        <div>
          <p className="when">{isSeries ? rhythmText(event.rhythm!, dayOf(main.startsAt)) : whenText(main.startsAt, main.endsAt)}{state && !isSeries && <>{" "}<span className="state">{state}</span></>}</p>
          <p>{main.venueName}<br />{placeOf(main)}</p>
          <Numbers accepted={main.acceptedCount} taken={main.placesTaken} capacity={event.capacity} liked={event.likeCount} acceptedNote={isSeries ? `for ${shortDay(dayOf(main.startsAt))}` : undefined} />
          <p className="hint">These numbers are all we show about Users, never who they are.</p>
        </div>
      </div>
      {upcoming.length > 0 && (
        <div className="actions start">
          <a className="button main" href={to("event", event.eventId, "edit")}>Edit texts and details</a>
          <a className="button line" href={to("event", event.eventId, "change", isSeries ? "all" : main.occurrenceId)}>{isSeries ? "Change time or place of all dates" : "Change time or place"}</a>
          <Button look="line" onClick={() => setCancelling("all")}>{isSeries ? "Cancel all dates" : "Cancel Event"}</Button>
        </div>
      )}

      {(isSeries || event.occurrences.length > 1) && (
        <>
          <h2>Dates</h2>
          <ul className="dates">
            {[...upcoming, ...event.occurrences.filter((occurrence) => !isUpcoming(occurrence)).reverse()].map((occurrence) => {
              const day = shortDay(dayOf(occurrence.startsAt));
              const label = stateOf(occurrence);
              return (
                <li key={occurrence.occurrenceId} className={isUpcoming(occurrence) ? "" : "quiet"}>
                  <p><strong>{whenText(occurrence.startsAt, occurrence.endsAt)}</strong>{label && <>{" "}<span className="state">{label}</span></>}<br />{occurrence.venueName}, {placeOf(occurrence)}</p>
                  <p className="accepted"><strong>{occurrence.acceptedCount}</strong> accepted<br />{occurrence.placesTaken} places taken</p>
                  {isUpcoming(occurrence) && isSeries && (
                    <p className="row-actions">
                      <a className="button line small" href={to("event", event.eventId, "change", occurrence.occurrenceId)} aria-label={`Change time or place of ${day}`}>Change</a>
                      <Button look="line" className="small" aria-label={`Cancel ${day}`} onClick={() => setCancelling(occurrence)}>Cancel</Button>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      <h2>Details</h2>
      <dl className="facts">
        <dt>Category</dt><dd>{categoryLook[event.category].name}</dd>
        <dt>Description</dt><dd className="as-typed">{event.description}</dd>
        <dt>Who it is for</dt><dd>{event.whoIsItFor}</dd>
        <dt>Open to</dt><dd>{openToName[event.openToGender]} · {agesText(event) ?? "every age"}</dd>
        <dt>Language</dt><dd>{languageName(event.language)}</dd>
        <dt>Price</dt><dd>{event.isFree ? "Free" : event.priceNote}</dd>
        <dt>Places</dt><dd>{event.capacity ?? "No limit"}</dd>
        {main.howToFindUs && <><dt>How to find you</dt><dd className="as-typed">{main.howToFindUs}</dd></>}
        {event.notes && <><dt>Good to know</dt><dd className="as-typed">{event.notes}</dd></>}
      </dl>

      {cancelling && (
        <Confirm title={cancelling === "all" ? (isSeries ? "Cancel all dates?" : "Cancel this Event?") : `Cancel ${shortDay(dayOf(cancelling.startsAt))}?`}
          action={cancelling === "all" ? (isSeries ? `Cancel ${count(upcoming.length, "date")}` : "Cancel Event") : "Cancel this date"} keep="Keep it" onConfirm={cancel} onClose={() => setCancelling(null)}>
          <p><strong>{event.title}</strong><br />{affected.length > 1 ? `${count(affected.length, "date")}, ${shortDay(dayOf(affected[0]!.startsAt))} to ${shortDay(dayOf(affected.at(-1)!.startsAt))}` : affected[0] && whenText(affected[0].startsAt, affected[0].endsAt)}</p>
          <p>{told(affected)} You cannot undo this.{cancelling !== "all" && " The other dates stay as they are."}</p>
        </Confirm>
      )}
    </>
  );
}

const told = (occurrences: Occurrence[]) => {
  const accepted = acceptedIn(occurrences);
  if (!accepted) return "Nobody has accepted yet, so nobody is told.";
  // Someone who accepted several dates is counted for each.
  return occurrences.length > 1 ? `Everyone who accepted is told, ${count(accepted, "acceptance")} in all.` : `${count(accepted, "User")} accepted and will be told.`;
};
