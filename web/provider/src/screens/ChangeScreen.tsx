import { useRef, useState } from "react";
import { PlaceFields, TimeFields } from "../EventFields.tsx";
import { ApiError, type MyEvent, type Occurrence } from "../data/api.ts";
import { checkPlace, checkTime, type PlaceDraft, type Problems, type TimeDraft, timeAndPlaceDraftOf, toTimeAndPlace } from "../data/draft.ts";
import { dayOf, shortDay, whenText } from "../dates.ts";
import { acceptedIn, isUpcoming, placeOf, upcomingOf } from "../events.ts";
import { count } from "../lists.ts";
import { to } from "../router.ts";
import { useStore } from "../store.tsx";
import { api } from "../data/index.ts";
import { Alert, Button, Confirm, focusFirstProblem, Icon, PageTitle } from "../ui.tsx";

type Draft = TimeDraft & PlaceDraft;

/** Time and place of one date, or the hours and the place of all upcoming dates. */
export function ChangeScreen({ event, occurrenceId }: { event: MyEvent; occurrenceId: string | undefined }) {
  const back = { href: to("event", event.eventId), label: event.title };
  const targets = occurrenceId === "all" ? upcomingOf(event) : event.occurrences.filter((occurrence) => occurrence.occurrenceId === occurrenceId && isUpcoming(occurrence));
  if (!targets.length) return <><PageTitle back={back}>Change time or place</PageTitle><p>This date is over or cancelled, so it can no longer be changed.</p></>;
  return <ChangeForm event={event} targets={targets} isAll={occurrenceId === "all" && event.rhythm !== null} back={back} />;
}

function ChangeForm({ event, targets, isAll, back }: { event: MyEvent; targets: Occurrence[]; isAll: boolean; back: { href: string; label: string } }) {
  const { run, goAndTell } = useStore();
  const first = targets[0]!;
  const [original] = useState<Draft>(() => timeAndPlaceDraftOf(first));
  const [draft, setDraft] = useState(original);
  const [problems, setProblems] = useState<Problems>({});
  const [nothing, setNothing] = useState(false);
  /** The Occurrences that this change cancels, once the server has said so. */
  const [moving, setMoving] = useState<Occurrence[]>([]);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  /** For all dates only what was changed here is carried over, so that a date with its own place or hours keeps the rest. */
  const draftFor = (occurrence: Occurrence): Draft => {
    if (!isAll) return draft;
    const own = timeAndPlaceDraftOf(occurrence);
    const isNewPlace = draft.placeBy !== original.placeBy || draft.address !== original.address || draft.pin !== original.pin;
    return {
      ...own,
      ...(draft.from !== original.from && { from: draft.from }), ...(draft.to !== original.to && { to: draft.to }),
      ...(isNewPlace && { placeBy: draft.placeBy, address: draft.address, pin: draft.pin }),
      ...((isNewPlace || draft.venueName !== original.venueName) && { venueName: draft.venueName }),
      ...((isNewPlace || draft.howToFindUs !== original.howToFindUs) && { howToFindUs: draft.howToFindUs }),
    };
  };
  const changesNow = () => targets.map((old) => ({ old, next: toTimeAndPlace(draftFor(old)) }))
    .filter(({ old, next }) => next.startsAt !== old.startsAt || next.endsAt !== old.endsAt || JSON.stringify(next.location) !== JSON.stringify(toTimeAndPlace(timeAndPlaceDraftOf(old)).location) || old.venueName !== next.venueName || old.howToFindUs !== next.howToFindUs);
  const change = (changes: Partial<Draft>) => { setDraft({ ...draft, ...changes }); setProblems({}); setNothing(false); setRefusal(null); };

  const inputOf = (changes: ReturnType<typeof changesNow>) => ({ changes: changes.map(({ old, next }) => ({ occurrenceId: old.occurrenceId, ...next })) });

  const submit = async () => {
    const found = { ...checkPlace(draft), ...targets.map((old) => checkTime(draftFor(old))).find((some) => Object.keys(some).length) };
    setProblems(found);
    if (Object.keys(found).length) return focusFirstProblem(form.current);
    const changes = changesNow();
    if (!changes.length) return setNothing(true);
    setBusy(true);
    try {
      const { movedIds } = await api.checkOccurrenceChanges(inputOf(changes));
      if (movedIds.length) setMoving(changes.map(({ old }) => old).filter((old) => movedIds.includes(old.occurrenceId)));
      else setRefusal(await save([]));
    } catch (error) {
      setRefusal(error instanceof ApiError ? error.message : "Something went wrong. Please try again.");
    }
    setBusy(false);
  };
  const save = async (movedIds: string[]) => {
    const problem = await run((open) => open.updateOccurrences({ ...inputOf(changesNow()), movedIds }));
    if (!problem) goAndTell(movedIds.length ? "The new time and place are published. Everyone has to accept again." : "Your changes are saved. Nobody has to accept again.", "event", event.eventId);
    return problem;
  };

  const accepted = acceptedIn(targets);
  const lost = acceptedIn(moving);
  const next = moving[0] && toTimeAndPlace(draftFor(moving[0]));
  return (
    <>
      <PageTitle back={back}>{isAll ? "Change all dates" : "Change time or place"}</PageTitle>
      <p className="lead">{isAll ? `${count(targets.length, "upcoming date")}, ${shortDay(dayOf(first.startsAt))} to ${shortDay(dayOf(targets.at(-1)!.startsAt))}` : `${whenText(first.startsAt, first.endsAt)}, ${placeOf(first)}`}</p>
      <div className="warning">
        <Icon name="alert" size={28} />
        <div>
          <h2>This counts as a cancellation</h2>
          <p>A new start, end or place cancels {isAll ? "each old date" : "the old date"} and publishes a new one.{" "}
            {accepted ? `${isAll ? `There are ${count(accepted, "acceptance")} so far` : `${count(accepted, "User")} accepted so far`}. They are told that it is cancelled and have to accept again.` : "Nobody has accepted yet, so nobody is affected."}</p>
          <p>Correcting the name of the venue, a typo in the address or how to find you changes nothing for them.</p>
        </div>
      </div>
      <form ref={form} className="narrow" noValidate onSubmit={(event_) => { event_.preventDefault(); void submit(); }}>
        <h2>Time</h2><TimeFields {...{ draft, problems, change }} everyDate={isAll} />
        {isAll && <p className="hint">The days stay the same. To change a day, change that date on its own.</p>}
        <h2>Place</h2><PlaceFields {...{ draft, problems, change }} />
        <Alert>{refusal ?? (nothing ? "You have not changed anything yet." : null)}</Alert>
        <div className="actions"><a className="button line" href={back.href}>Leave as it is</a><Button type="submit" busy={busy}>Continue</Button></div>
      </form>
      {next && (
        <Confirm title={moving.length > 1 ? `Cancel ${count(moving.length, "date")} and publish new ones?` : "Cancel the old date and publish the new one?"}
          action={moving.length > 1 ? "Publish the new dates" : "Publish the new date"} keep="Go back" onConfirm={() => save(moving.map(({ occurrenceId }) => occurrenceId))} onClose={() => setMoving([])}>
          {moving.length === 1 && (
            <dl className="facts">
              <dt>Old</dt><dd>{whenText(moving[0]!.startsAt, moving[0]!.endsAt)}<br />{placeOf(moving[0]!)}</dd>
              <dt>New</dt><dd>{whenText(next.startsAt, next.endsAt)}<br />{draft.placeBy === "pin" ? "Pin on the map" : draft.address}</dd>
            </dl>
          )}
          <p>{!lost ? "Nobody has accepted yet." : moving.length > 1
            ? `${count(lost, "acceptance")} will be lost. People are told and have to accept again.`
            : `${count(lost, "User")} accepted. They are told and have to accept again.`} You cannot undo this.</p>
        </Confirm>
      )}
    </>
  );
}
