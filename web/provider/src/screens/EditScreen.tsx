import { useRef, useState } from "react";
import { AboutFields, AudienceFields, ExtrasFields } from "../EventFields.tsx";
import { Preview, shownFrom } from "../Preview.tsx";
import type { MyEvent, Occurrence } from "../data/api.ts";
import { checkPlace, checkTexts, lateChanges, type Problems, textsDraftOf, timeAndPlaceDraftOf, toTexts, toTimeAndPlace } from "../data/draft.ts";
import { dayOf, shortDay } from "../dates.ts";
import { acceptedIn, placeOf, upcomingOf } from "../events.ts";
import { type Message, message, say, t } from "../i18n.ts";
import { to } from "../router.ts";
import { useData, useStore } from "../store.tsx";
import { Alert, Button, Confirm, focusFirstProblem, PageTitle, Rich, TextField } from "../ui.tsx";

interface Venue { occurrences: Occurrence[]; venueName: string; howToFindUs: string; problems: Problems }

/** The upcoming dates by where they take place. Usually one place; a date that was moved may have its own. */
function venuesOf(event: MyEvent): Venue[] {
  const venues = Map.groupBy(upcomingOf(event), (occurrence) => JSON.stringify([occurrence.venueName, occurrence.address, occurrence.latitude, occurrence.longitude, occurrence.howToFindUs]));
  return [...venues.values()].map((occurrences) => ({ occurrences, venueName: occurrences[0]!.venueName, howToFindUs: occurrences[0]!.howToFindUs ?? "", problems: {} }));
}

export function EditScreen({ event }: { event: MyEvent }) {
  const { provider } = useData();
  const { run, goAndTell } = useStore();
  const [draft, setDraft] = useState(() => textsDraftOf(event));
  const [venues, setVenues] = useState(() => venuesOf(event));
  const [problems, setProblems] = useState<Problems>({});
  const [refusal, setRefusal] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const page = to("event", event.eventId);
  const back = { href: page, label: event.title };
  const accepted = acceptedIn(upcomingOf(event));
  const late = lateChanges(event, toTexts(draft));

  if (!venues[0]) return <><PageTitle back={back}>{t("edit.title")}</PageTitle><p>{t("edit.tooLate")}</p></>;

  const fullest = upcomingOf(event).reduce((most, occurrence) => (occurrence.placesTaken > most.placesTaken ? occurrence : most));
  const check = (texts: typeof draft): Problems => {
    const found = checkTexts(texts);
    if (!found.capacity && texts.capacity.trim() && Number(texts.capacity) < fullest.placesTaken) {
      found.capacity = message(event.rhythm ? "problem.capacityTakenOn" : "problem.capacityTaken", { count: fullest.placesTaken, day: () => shortDay(dayOf(fullest.startsAt)) });
    }
    return found;
  };
  const change = (changes: Partial<typeof draft>) => {
    const next = { ...draft, ...changes };
    setDraft(next);
    const left = check(next);
    setProblems(Object.fromEntries(Object.entries(problems).filter(([field]) => field in left)));
  };
  const changeVenue = (index: number, changes: Partial<Venue>) => setVenues(venues.map((venue, other) => (other === index ? { ...venue, ...changes, problems: {} } : venue)));

  const submit = () => {
    const found = check(draft);
    const checked = venues.map((venue) => {
      const { venueName, howToFindUs } = checkPlace({ ...timeAndPlaceDraftOf(venue.occurrences[0]!), venueName: venue.venueName, howToFindUs: venue.howToFindUs });
      return { ...venue, problems: { ...(venueName && { venueName }), ...(howToFindUs && { howToFindUs }) } };
    });
    setProblems(found);
    setVenues(checked);
    if ([found, ...checked.map((venue) => venue.problems)].some((some) => Object.keys(some).length)) return focusFirstProblem(form.current);
    if (accepted && late.length) setAsking(true);
    else void save();
  };
  const save = async () => {
    // Time and place are sent as they were, so that only the names change.
    const changes = venues.flatMap(({ occurrences, venueName, howToFindUs }) => occurrences
      .filter((old) => old.venueName !== venueName.trim() || (old.howToFindUs ?? "") !== howToFindUs.trim())
      .map((old) => ({ occurrenceId: old.occurrenceId, ...toTimeAndPlace({ ...timeAndPlaceDraftOf(old), venueName, howToFindUs }) })));
    setBusy(true);
    const problem = await run(async (api) => {
      await api.updateEvent({ eventId: event.eventId, ...toTexts(draft) });
      // No date may be cancelled from this page.
      if (changes.length) await api.updateOccurrences({ changes, movedIds: [] });
    });
    setBusy(false);
    setRefusal(problem);
    if (!problem) goAndTell(message("edit.saved"), "event", event.eventId);
    return problem;
  };

  const first = venues[0];
  const { startsAt, endsAt, address } = first.occurrences[0]!;
  return (
    <>
      <PageTitle back={back}>{t("edit.title")}</PageTitle>
      <p className="lead">{t(accepted ? "edit.leadAccepted" : "edit.leadNobody")}{event.rhythm && ` ${t("edit.allDates")}`}</p>
      <div className="with-preview">
        <form ref={form} noValidate onSubmit={(submitted) => { submitted.preventDefault(); submit(); }}>
          <h2>{t("publish.about")}</h2><AboutFields {...{ draft, problems, change }} />
          <h2>{t("publish.audience")}</h2><AudienceFields {...{ draft, problems, change }} />
          <h2>{t("publish.extras")}</h2><ExtrasFields {...{ draft, problems, change }} />
          <h2>{t("edit.venue")}</h2>
          {venues.map((venue, index) => (
            <div key={venue.occurrences[0]!.occurrenceId}>
              {venues.length > 1 && <p><strong>{venue.occurrences.length > 3 ? t("date.count", { count: venue.occurrences.length }) : venue.occurrences.map((occurrence) => shortDay(dayOf(occurrence.startsAt))).join(" · ")}</strong><br />{placeOf(venue.occurrences[0]!)}</p>}
              <TextField label={t("form.venueName")} problem={venue.problems.venueName} value={venue.venueName} onText={(venueName) => changeVenue(index, { venueName })} />
              <TextField label={t("fact.howToFindYou")} optional problem={venue.problems.howToFindUs} value={venue.howToFindUs} onText={(howToFindUs) => changeVenue(index, { howToFindUs })} />
            </div>
          ))}
          <p className="pointer"><span><Rich text="edit.notHere" parts={{ change: <a href={to("event", event.eventId, "change", event.rhythm ? "all" : first.occurrences[0]!.occurrenceId)} /> }} /></span></p>
          <Alert message={refusal} />
          <div className="actions"><a className="button line" href={page}>{t("edit.discard")}</a><Button type="submit" busy={busy}>{t("edit.save")}</Button></div>
        </form>
        <Preview event={shownFrom(draft, { startsAt, endsAt, address, venueName: first.venueName, howToFindUs: first.howToFindUs || null })} provider={provider} />
      </div>
      {asking && (
        <Confirm title={t("edit.lateTitle")} action={t("edit.saveAnyway")} keep={t("edit.goBack")} onConfirm={save} onClose={() => setAsking(false)}>
          <p>{t("edit.lateLead")}</p>
          <ul>{late.map((line) => <li key={line.key}>{say(line)}</li>)}</ul>
          <p>{t("edit.lateEnd")}</p>
        </Confirm>
      )}
    </>
  );
}
