import { useRef, useState } from "react";
import { PlaceFields, TimeFields } from "../EventFields.tsx";
import type { MyEvent, Occurrence } from "../data/api.ts";
import { checkPlace, checkTime, type PlaceDraft, type Problems, type TimeDraft, timeAndPlaceDraftOf, toTimeAndPlace } from "../data/draft.ts";
import { dayOf, shortDay, whenText } from "../dates.ts";
import { acceptedIn, isUpcoming, placeOf, upcomingOf } from "../events.ts";
import { type Message, message, t } from "../i18n.ts";
import { to } from "../router.ts";
import { useStore } from "../store.tsx";
import { Alert, Button, Confirm, focusFirstProblem, Icon, PageTitle } from "../ui.tsx";

type Draft = TimeDraft & PlaceDraft;

/** Time and place of one date, or the hours and the place of all upcoming dates. */
export function ChangeScreen({ event, occurrenceId }: { event: MyEvent; occurrenceId: string | undefined }) {
  const back = { href: to("event", event.eventId), label: event.title };
  const targets = occurrenceId === "all" ? upcomingOf(event) : event.occurrences.filter((occurrence) => occurrence.occurrenceId === occurrenceId && isUpcoming(occurrence));
  if (!targets.length) return <><PageTitle back={back}>{t("event.change")}</PageTitle><p>{t("change.tooLate")}</p></>;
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
  const [refusal, setRefusal] = useState<Message | null>(null);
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
    let movedIds: string[] = [];
    const refused = await run(async (open) => { ({ movedIds } = await open.checkOccurrenceChanges(inputOf(changes))); });
    if (refused) setRefusal(refused);
    else if (movedIds.length) setMoving(changes.map(({ old }) => old).filter((old) => movedIds.includes(old.occurrenceId)));
    else setRefusal(await save([]));
    setBusy(false);
  };
  const save = async (movedIds: string[]) => {
    const problem = await run((open) => open.updateOccurrences({ ...inputOf(changesNow()), movedIds }));
    if (!problem) goAndTell(message(movedIds.length ? "change.moved" : "change.corrected"), "event", event.eventId);
    return problem;
  };

  const accepted = acceptedIn(targets);
  const lost = acceptedIn(moving);
  const next = moving[0] && toTimeAndPlace(draftFor(moving[0]));
  return (
    <>
      <PageTitle back={back}>{t(isAll ? "change.titleAll" : "event.change")}</PageTitle>
      <p className="lead">{isAll ? t("change.upcoming", { count: targets.length, first: shortDay(dayOf(first.startsAt)), last: shortDay(dayOf(targets.at(-1)!.startsAt)) }) : `${whenText(first.startsAt, first.endsAt)}, ${placeOf(first)}`}</p>
      <div className="warning">
        <Icon name="alert" size={28} />
        <div>
          <h2>{t("change.warning")}</h2>
          <p>{t(isAll ? "change.cancelsAll" : "change.cancels")}{" "}
            {!accepted ? t("change.nobody") : isAll ? t("change.acceptedAll", { count: accepted }) : t("change.accepted", { count: accepted })}</p>
          <p>{t("change.corrections")}</p>
        </div>
      </div>
      <form ref={form} className="narrow" noValidate onSubmit={(event_) => { event_.preventDefault(); void submit(); }}>
        <h2>{t("change.time")}</h2><TimeFields {...{ draft, problems, change }} everyDate={isAll} />
        {isAll && <p className="hint">{t("change.daysStay")}</p>}
        <h2>{t("fact.place")}</h2><PlaceFields {...{ draft, problems, change }} />
        <Alert message={refusal ?? (nothing ? message("change.nothing") : null)} />
        <div className="actions"><a className="button line" href={back.href}>{t("change.leave")}</a><Button type="submit" busy={busy}>{t("change.continue")}</Button></div>
      </form>
      {next && (
        <Confirm title={moving.length > 1 ? t("change.askAll", { count: moving.length }) : t("change.ask")}
          action={t(moving.length > 1 ? "change.publishAll" : "change.publish")} keep={t("edit.goBack")} onConfirm={() => save(moving.map(({ occurrenceId }) => occurrenceId))} onClose={() => setMoving([])}>
          {moving.length === 1 && (
            <dl className="facts">
              <dt>{t("change.old")}</dt><dd>{whenText(moving[0]!.startsAt, moving[0]!.endsAt)}<br />{placeOf(moving[0]!)}</dd>
              <dt>{t("change.new")}</dt><dd>{whenText(next.startsAt, next.endsAt)}<br />{draft.placeBy === "pin" ? t("fact.pinOnMap") : draft.address}</dd>
            </dl>
          )}
          <p>{!lost ? t("change.lostNobody") : moving.length > 1 ? t("change.lostAll", { count: lost }) : t("change.lost", { count: lost })} {t("event.forGood")}</p>
        </Confirm>
      )}
    </>
  );
}
