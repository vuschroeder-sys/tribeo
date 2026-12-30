import { useEffect, useState } from "react";
import { AppState, View } from "react-native";
import type { EventCard, Notice } from "../data/api";
import { useIsBlocked } from "../data/hooks";
import { api } from "../data/index";
import { dayAndTime } from "../dateTexts";
import { t } from "../i18n";
import { color } from "../theme";
import { Button, Rich, Sheet, T, TextButton } from "../ui";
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
    <Sheet title={t("notices.title")} onClose={close}>
      {notices.map((notice) => (
        <View key={notice.noticeId} style={{ borderBottomWidth: 1.5, borderBottomColor: color.line, paddingBottom: 10, gap: 2 }}>
          <T as="strong">{headline(notice)}</T>
          {notice.kind === "report_resolved" ? <T>{notice.outcome}</T>
            : notice.kind === "reported_person_left" ? <T>{t("notices.personLeft")}</T>
            : notice.movedTo && closedTo.includes(notice.movedTo.occurrenceId)
              ? <T>{t("notices.closedText", { when: dayAndTime(notice.startsAt) })}</T>
            : notice.movedTo ? (
              <Moved from={notice.startsAt} to={notice.movedTo} isBlocked={isBlocked(notice.movedTo.provider.id)} onOpen={open} onOpenBlocked={onOpenBlocked} />
            )
            : <T>{t("notices.cancelledText", { when: dayAndTime(notice.startsAt) })}</T>}
        </View>
      ))}
      <Button title={t("common.gotIt")} onPress={dismiss} />
    </Sheet>
  );
}

/** Time, place or both may be new, so both are named. */
function Moved({ from, to, isBlocked, onOpen, onOpenBlocked }: {
  from: string; to: EventCard; /** The User blocked its Provider. */ isBlocked: boolean; onOpen: (event: EventCard) => void; onOpenBlocked: () => void;
}) {
  return (
    <>
      <T>{t("notices.planned", { when: dayAndTime(from) })}</T>
      <Rich text="notices.now" values={{ when: dayAndTime(to.startsAt), place: `${to.venueName}, ${placeOf(to)}` }} />
      {isBlocked && !to.acceptedByMe ? (
        <>
          <T>{t("refusal.provider_blocked")}</T>
          <TextButton label={t("notices.seeBlocked")} onPress={onOpenBlocked} />
        </>
      ) : (
        <>
          <T>{t(to.acceptedByMe ? "notices.goingToNew" : "notices.answerAgain")}</T>
          <TextButton label={t(to.acceptedByMe ? "event.open" : "notices.answerFor", { title: to.title })} onPress={() => onOpen(to)} />
        </>
      )}
    </>
  );
}

const headline = (notice: Notice) => {
  if (notice.kind === "event_cancelled") return t(notice.movedTo ? "notices.changed" : "notices.cancelled", { title: notice.eventTitle });
  return notice.kind === "reported_person_left" || notice.eventTitle === null ? t("notices.yourReportPerson") : t("notices.yourReport", { title: notice.eventTitle });
};
