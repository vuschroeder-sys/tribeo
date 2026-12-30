import { useEffect, useState } from "react";
import { AppState, View } from "react-native";
import type { EventCard, Notice } from "../data/api";
import { PROVIDER_BLOCKED, useIsBlocked } from "../data/hooks";
import { api } from "../data/index";
import { dayOf, shortDay, timeOf } from "../dates";
import { color } from "../theme";
import { Button, Sheet, T, TextButton } from "../ui";
import { placeOf } from "./EventScreen";

/**
 * What the User should know, asked for when the app opens and each time it comes to the front.
 * Closing the sheet without "Got it" leaves the notices for the next time.
 */
export function Notices({ closedTo, onOpen, onOpenBlocked }: {
  /** Dates the server has just refused to this User. They are not offered again. */
  closedTo: string[]; onOpen: (event: EventCard) => void;
  /** Shows whom the User has blocked, over the notices, so that these are still there afterwards. */
  onOpenBlocked: () => void;
}) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const isBlocked = useIsBlocked([notices]);
  useEffect(() => {
    let isThere = true;
    // Without an answer there is simply no news; the next time will do.
    const ask = () => api.getNotices({}).then(({ notices }) => isThere && setNotices(notices), () => {});
    ask();
    const listener = AppState.addEventListener("change", (state) => state === "active" && ask());
    return () => {
      isThere = false;
      listener.remove();
    };
  }, []);

  if (!notices.length) return null;
  const close = () => setNotices([]);
  const dismiss = () => {
    close();
    // One that could not be dismissed comes again.
    for (const { noticeId } of notices) api.dismissNotice({ noticeId }).catch(() => {});
  };
  /** The Event's page takes the answer, with Guests. The notice stays until "Got it". */
  const open = (event: EventCard) => {
    close();
    onOpen(event);
  };
  return (
    <Sheet title="Good to know" onClose={close}>
      {notices.map((notice) => (
        <View key={notice.noticeId} style={{ borderBottomWidth: 1.5, borderBottomColor: color.line, paddingBottom: 10, gap: 2 }}>
          <T as="strong">{headline(notice)}</T>
          {notice.kind === "report_resolved" ? <T>{notice.outcome}</T>
            : notice.movedTo && closedTo.includes(notice.movedTo.occurrenceId)
              ? <T>It was planned for {moment(notice.startsAt)}. The new date is no longer open to you.</T>
            : notice.movedTo ? (
              <Moved from={notice.startsAt} to={notice.movedTo} isBlocked={isBlocked(notice.movedTo.provider.id)} onOpen={open} onOpenBlocked={onOpenBlocked} />
            )
            : <T>It was planned for {moment(notice.startsAt)}, and does not take place.</T>}
        </View>
      ))}
      <Button title="Got it" onPress={dismiss} />
    </Sheet>
  );
}

/** Time, place or both may be new, so both are named. */
function Moved({ from, to, isBlocked, onOpen, onOpenBlocked }: {
  from: string; to: EventCard; /** The User blocked its Provider. */ isBlocked: boolean; onOpen: (event: EventCard) => void; onOpenBlocked: () => void;
}) {
  return (
    <>
      <T>It was planned for {moment(from)}.</T>
      <T><T as="strong">Now:</T> {moment(to.startsAt)}, {to.venueName}, {placeOf(to)}</T>
      {isBlocked && !to.acceptedByMe ? (
        <>
          <T>{PROVIDER_BLOCKED}</T>
          <TextButton label="See whom you blocked" onPress={onOpenBlocked} />
        </>
      ) : (
        <>
          <T>{to.acceptedByMe ? "You are going to the new date." : "Your yes was for the old date. Please say again whether you’re going."}</T>
          <TextButton label={to.acceptedByMe ? `Open ${to.title}` : `Answer for ${to.title}`} onPress={() => onOpen(to)} />
        </>
      )}
    </>
  );
}

const moment = (iso: string) => `${shortDay(dayOf(iso))}, ${timeOf(iso)}`;
const headline = (notice: Notice) => {
  if (notice.kind === "event_cancelled") return `${notice.movedTo ? "Changed" : "Cancelled"}: ${notice.eventTitle}`;
  return notice.eventTitle === null ? "Your report about a person" : `Your report about “${notice.eventTitle}”`;
};
