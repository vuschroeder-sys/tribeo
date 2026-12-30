import { useState } from "react";
import type { EventDate, SeriesAnswer } from "../data/api";
import { useStore } from "../data/hooks";
import { dayOfMoment } from "../dateTexts";
import { withGuests } from "../guests";
import { listed, t } from "../i18n";
import { Button, Sheet, T, TextButton } from "../ui";
import { areComplete, type GuestDraft, GuestPicker } from "./GuestPicker";

/** The dates that accepting all at once would add. */
export const openDates = (dates: EventDate[], isGoingTo: (occurrenceId: string) => boolean) =>
  dates.filter(({ occurrenceId, isFull }) => !isFull && !isGoingTo(occurrenceId));

/** Accepts all dates the User has seen, with the same Guests. Says before how many they are, and afterwards what came of it. */
export function AcceptSeries({ eventId, dates, isGoingTo, onClose }: {
  /** Soonest first. */
  eventId: string; dates: EventDate[]; isGoingTo: (occurrenceId: string) => boolean; onClose: () => void;
}) {
  const { run } = useStore();
  const [guests, setGuests] = useState<GuestDraft[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [answer, setAnswer] = useState<SeriesAnswer | null>(null);
  const daysOf = (some: EventDate[]) => listed(some.map(({ startsAt }) => dayOfMoment(startsAt)));
  const byId = (ids: string[]) => dates.filter(({ occurrenceId }) => ids.includes(occurrenceId));

  // As it was when the sheet opened: accepting changes both.
  const [{ open, mine, full }] = useState(() => ({
    open: openDates(dates, isGoingTo), mine: dates.filter(({ occurrenceId }) => isGoingTo(occurrenceId)),
    full: dates.filter(({ occurrenceId, isFull }) => isFull && !isGoingTo(occurrenceId)),
  }));
  const isComplete = areComplete(guests);
  const accept = async () => {
    if (!areComplete(guests) || isSending) return;
    setIsSending(true);
    setProblem(await run(async (api) => setAnswer(await api.acceptSeries({ eventId, occurrenceIds: open.map(({ occurrenceId }) => occurrenceId), guests }))));
    setIsSending(false);
  };

  if (answer) {
    const going = byId(answer.accepted);
    // After a lost answer and a second try, or accepted elsewhere in the meantime. They keep the Guests they had.
    const before = byId(answer.alreadyAccepted);
    return (
      <Sheet title={t(going.length + before.length ? "series.done" : "series.nothing")} onClose={onClose}>
        {going.length > 0 && <T>{t("series.going", { count: going.length, days: daysOf(going) })}</T>}
        {before.length > 0 && <T>{t("series.mine", { days: daysOf(before) })}</T>}
        {answer.full.length > 0 && <T>{t("series.noPlaces", { days: daysOf(byId(answer.full)) })}</T>}
        {answer.notAvailable.length > 0 && <T>{t("series.notAvailable", { days: daysOf(byId(answer.notAvailable)) })}</T>}
        <Button title={t("common.gotIt")} onPress={onClose} />
      </Sheet>
    );
  }
  return (
    <Sheet title={t("series.ask", { count: open.length })} onClose={onClose}>
      <T>{t("series.range", { first: dayOfMoment(open[0]!.startsAt), last: dayOfMoment(open.at(-1)!.startsAt) })}</T>
      {full.length > 0 && <T>{t("series.full", { days: daysOf(full) })}</T>}
      {mine.length > 0 && <T>{t("series.mine", { days: daysOf(mine) })}</T>}
      <T as="label">{t("series.guests")}</T>
      <GuestPicker guests={guests} onChange={setGuests} />
      {!!problem && <T as="strong" accessibilityRole="alert">{problem}</T>}
      <Button title={t(isSending ? "common.oneMoment" : "series.accept", { count: open.length })} disabled={!isComplete || isSending} onPress={accept}
        detail={isComplete ? withGuests(guests) : t("event.pickAge")} />
      <TextButton label={t("common.cancel")} onPress={onClose} />
    </Sheet>
  );
}
