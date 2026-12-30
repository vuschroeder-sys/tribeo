import { useEffect, useState } from "react";
import { AppState, View } from "react-native";
import type { Notice } from "../data/api";
import { api } from "../data/index";
import { dayOf, shortDay, timeOf } from "../dates";
import { color } from "../theme";
import { Button, Sheet, T } from "../ui";

/**
 * What the User should know, asked for when the app opens and each time it comes to the front.
 * Closing the sheet without "Got it" leaves the notices for the next time.
 */
export function Notices() {
  const [notices, setNotices] = useState<Notice[]>([]);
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
  return (
    <Sheet title="Good to know" onClose={close}>
      {notices.map((notice) => (
        <View key={notice.noticeId} style={{ borderBottomWidth: 1.5, borderBottomColor: color.line, paddingBottom: 10, gap: 2 }}>
          <T as="strong">{headline(notice)}</T>
          <T>{notice.kind === "event_cancelled"
            ? `It was planned for ${shortDay(dayOf(notice.startsAt))}, ${timeOf(notice.startsAt)}, and does not take place.` : notice.outcome}</T>
        </View>
      ))}
      <Button title="Got it" onPress={dismiss} />
    </Sheet>
  );
}

const headline = (notice: Notice) => {
  if (notice.kind === "event_cancelled") return `Cancelled: ${notice.eventTitle}`;
  return notice.eventTitle === null ? "Your report about a person" : `Your report about “${notice.eventTitle}”`;
};
