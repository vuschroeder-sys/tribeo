import { useState } from "react";
import type { MyEvent, Occurrence } from "../data/api.ts";
import { dayOf, shortDay, whenText } from "../dates.ts";
import { acceptedIn, isUpcoming, mainOccurrence, placeOf, stateOf, upcomingOf } from "../events.ts";
import { languageName, message, t } from "../i18n.ts";
import { audienceText, categoryName, drawingOf, rhythmText } from "../lists.ts";
import { to } from "../router.ts";
import { useStore } from "../store.tsx";
import { Button, Confirm, PageTitle, Rich } from "../ui.tsx";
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
      goAndTell(isAll ? message("event.isCancelled", { title: event.title }) : message("event.dayIsCancelled", { day: () => shortDay(dayOf((cancelling as Occurrence).startsAt)) }), "event", event.eventId);
    }
    return refusal;
  };
  const affected = cancelling === "all" ? upcoming : cancelling ? [cancelling] : [];

  return (
    <>
      <PageTitle back={{ href: to("events"), label: t("events.title") }}>{event.title}</PageTitle>
      <div className="event-head">
        <img className={event.image ? "event-photo" : "event-photo drawn"} src={event.image?.url ?? drawingOf(event.category)} alt={event.image?.alt ?? ""} />
        <div>
          <p className="when">{isSeries ? rhythmText(event.rhythm!, dayOf(main.startsAt)) : whenText(main.startsAt, main.endsAt)}{state && !isSeries && <>{" "}<span className="state">{t(`state.${state}`)}</span></>}</p>
          <p>{main.venueName}<br />{placeOf(main)}</p>
          <Numbers accepted={main.acceptedCount} taken={main.placesTaken} capacity={event.capacity} liked={event.likeCount} isSeries={isSeries} acceptedNote={isSeries ? t("events.forDay", { day: shortDay(dayOf(main.startsAt)) }) : undefined} />
          <p className="hint">{t("event.numbersHint")}{isSeries && ` ${t("event.likedOnce")}`}</p>
        </div>
      </div>
      {upcoming.length > 0 && (
        <div className="actions start">
          <a className="button main" href={to("event", event.eventId, "edit")}>{t("event.edit")}</a>
          <a className="button line" href={to("event", event.eventId, "change", isSeries ? "all" : main.occurrenceId)}>{t(isSeries ? "event.changeAll" : "event.change")}</a>
          <Button look="line" onClick={() => setCancelling("all")}>{t(isSeries ? "event.cancelAll" : "event.cancel")}</Button>
        </div>
      )}

      {(isSeries || event.occurrences.length > 1) && (
        <>
          <h2>{t("event.dates")}</h2>
          <ul className="dates">
            {[...upcoming, ...event.occurrences.filter((occurrence) => !isUpcoming(occurrence)).reverse()].map((occurrence) => {
              const day = shortDay(dayOf(occurrence.startsAt));
              const label = stateOf(occurrence);
              return (
                <li key={occurrence.occurrenceId} className={isUpcoming(occurrence) ? "" : "quiet"}>
                  <p><strong>{whenText(occurrence.startsAt, occurrence.endsAt)}</strong>{label && <>{" "}<span className="state">{t(`state.${label}`)}</span></>}<br />{occurrence.venueName}, {placeOf(occurrence)}</p>
                  <p className="accepted"><Rich text="event.acceptedCount" values={{ count: occurrence.acceptedCount }} parts={{ strong: <strong /> }} /><br />{t("event.takenCount", { count: occurrence.placesTaken })}</p>
                  {isUpcoming(occurrence) && isSeries && (
                    <p className="row-actions">
                      <a className="button line small" href={to("event", event.eventId, "change", occurrence.occurrenceId)} aria-label={t("event.changeDay", { day })}>{t("event.changeShort")}</a>
                      <Button look="line" className="small" aria-label={t("event.cancelDay", { day })} onClick={() => setCancelling(occurrence)}>{t("event.cancelShort")}</Button>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      <h2>{t("event.details")}</h2>
      <dl className="facts">
        <dt>{t("fact.category")}</dt><dd>{categoryName(event.category)}</dd>
        <dt>{t("fact.description")}</dt><dd className="as-typed">{event.description}</dd>
        <dt>{t("fact.whoItIsFor")}</dt><dd>{event.whoIsItFor}</dd>
        <dt>{t("fact.openTo")}</dt><dd>{audienceText(event)}</dd>
        <dt>{t("fact.language")}</dt><dd>{languageName(event.language)}</dd>
        <dt>{t("fact.price")}</dt><dd>{event.isFree ? t("fact.free") : event.priceNote}</dd>
        <dt>{t("fact.places")}</dt><dd>{event.capacity ?? t("fact.noLimit")}</dd>
        {main.howToFindUs && <><dt>{t("fact.howToFindYou")}</dt><dd className="as-typed">{main.howToFindUs}</dd></>}
        {event.notes && <><dt>{t("fact.goodToKnow")}</dt><dd className="as-typed">{event.notes}</dd></>}
      </dl>

      {cancelling && (
        <Confirm title={cancelling === "all" ? t(isSeries ? "event.askCancelAll" : "event.askCancel") : t("event.askCancelDay", { day: shortDay(dayOf(cancelling.startsAt)) })}
          action={cancelling !== "all" ? t("event.doCancelDate") : isSeries ? t("event.doCancelDates", { count: upcoming.length }) : t("event.cancel")} keep={t("event.keep")} onConfirm={cancel} onClose={() => setCancelling(null)}>
          <p><strong>{event.title}</strong><br />{affected.length > 1 ? t("date.countAndSpan", { count: affected.length, first: shortDay(dayOf(affected[0]!.startsAt)), last: shortDay(dayOf(affected.at(-1)!.startsAt)) }) : affected[0] && whenText(affected[0].startsAt, affected[0].endsAt)}</p>
          <p>{told(affected)} {t("event.forGood")}{cancelling !== "all" && ` ${t("event.othersStay")}`}</p>
        </Confirm>
      )}
    </>
  );
}

const told = (occurrences: Occurrence[]) => {
  const accepted = acceptedIn(occurrences);
  if (!accepted) return t("event.toldNobody");
  // Someone who accepted several dates is counted for each.
  return occurrences.length > 1 ? t("event.toldAll", { count: accepted }) : t("event.told", { count: accepted });
};
