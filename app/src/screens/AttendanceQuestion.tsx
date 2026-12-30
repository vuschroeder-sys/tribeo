import { useEffect, useState } from "react";
import { AppState, Pressable, View } from "react-native";
import { ApiError, type AttendanceAnswer, type OpenQuestion, STARS, type Stars } from "../data/api";
import { useQuery, useStore } from "../data/hooks";
import { api } from "../data/index";
import { dayOfMoment } from "../dateTexts";
import { t } from "../i18n";
import { color } from "../theme";
import { Button, Icon, Sheet, T, TextButton } from "../ui";

/**
 * Asks after an Accepted Event whether the User went, and for stars after a yes (SPEC.md, Attendance and Ratings).
 * One Event at a time. Closing the sheet asks again the next time the app comes to the front; any answer ends it for good.
 */
export function AttendanceQuestion() {
  /** Grows each time the app comes to the front. */
  const [visit, setVisit] = useState(0);
  /** Not asked about before the next visit. */
  const [closed, setClosed] = useState<string[]>([]);
  const [answered, setAnswered] = useState<string[]>([]);
  const { data } = useQuery((api) => api.getOpenQuestions({}), [visit]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      setClosed([]);
      setVisit((before) => before + 1);
    });
    return () => listener.remove();
  }, []);
  const questions = data?.questions ?? [];
  const question = questions.find(({ occurrenceId }) => !answered.includes(occurrenceId) && !closed.includes(occurrenceId));
  if (!question) return null;
  return (
    <Question key={question.occurrenceId} question={question} onClose={() => setClosed(questions.map(({ occurrenceId }) => occurrenceId))}
      onAnswered={() => setAnswered((before) => [...before, question.occurrenceId])} />
  );
}

function Question({ question: { occurrenceId, eventTitle, startsAt, providerName, canRate }, onAnswered, onClose }: {
  question: OpenQuestion; onAnswered: () => void; onClose: () => void;
}) {
  const { run } = useStore();
  const [wasThere, setWasThere] = useState(false);
  const [stars, setStars] = useState<Stars | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const answer = async (given: AttendanceAnswer) => {
    if (isSending) return;
    setIsSending(true);
    const refusal = await run((api) => api.answerAttendance({ occurrenceId, ...given }).catch((error) => {
      // The first answer arrived, only the word of it was lost.
      if (!(error instanceof ApiError && error.reason === "already_answered")) throw error;
    }));
    setIsSending(false);
    setProblem(refusal);
    if (!refusal) onAnswered();
  };
  const about = <T as="strong">{eventTitle}, {dayOfMoment(startsAt)}</T>;
  const alert = !!problem && <T as="strong" accessibilityRole="alert">{problem}</T>;

  // canRate can end while the sheet is open: with stars given to another date of the Event.
  if (!wasThere || !canRate) {
    return (
      <Sheet title={t("attendance.ask")} onClose={onClose}>
        {about}
        {canRate && <T>{t("attendance.why")}</T>}
        {alert}
        <Button title={t("attendance.yes")} onPress={() => (canRate ? setWasThere(true) : answer({ went: true }))} />
        <Button title={t("attendance.no")} onPress={() => answer({ went: false })} />
        <TextButton label={t("attendance.dontAsk")} onPress={() => answer({ went: null })} />
      </Sheet>
    );
  }
  return (
    <Sheet title={t("attendance.how")} onClose={onClose}>
      {about}
      <View role="radiogroup" aria-label={t("attendance.how")} style={{ flexDirection: "row", justifyContent: "center" }}>
        {STARS.map((count) => (
          <Pressable key={count} role="radio" aria-checked={stars === count} accessibilityLabel={t("attendance.stars", { count })} onPress={() => setStars(count)}
            style={{ width: 56, height: 56, alignItems: "center", justifyContent: "center" }}>
            <Icon name="star" size={40} tint={color.accent} filled={!!stars && count <= stars} />
          </Pressable>
        ))}
      </View>
      <T>{t("attendance.public", { provider: providerName })}</T>
      {alert}
      <Button title={stars ? t("attendance.send", { count: stars }) : t("attendance.pick")} disabled={!stars || isSending} onPress={() => stars && answer({ went: true, stars })} />
      <TextButton label={t("attendance.without")} onPress={() => answer({ went: true })} />
    </Sheet>
  );
}

/** The day after an Event, in the demo. */
export function DemoDayAfter() {
  const { run } = useStore();
  const [note, setNote] = useState("");
  const jump = api.demoDayAfter;
  if (!jump) return null;
  return (
    <View style={{ borderWidth: 1.5, borderStyle: "dashed", borderColor: color.soft, borderRadius: 18, padding: 12, gap: 8, marginTop: 16 }}>
      <T style={{ fontSize: 14, lineHeight: 19 }}>{t("attendance.demo")}</T>
      <TextButton label={t("attendance.demoJump")} onPress={() => run(async () => setNote(jump() ? "" : t("attendance.demoNone")))} />
      {!!note && <T style={{ fontSize: 14, lineHeight: 19 }}>{note}</T>}
    </View>
  );
}
