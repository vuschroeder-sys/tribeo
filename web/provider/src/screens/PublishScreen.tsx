import { useEffect, useRef, useState } from "react";
import { AboutFields, AudienceFields, ExtrasFields, PlaceFields, RepeatFields, TimeFields } from "../EventFields.tsx";
import { Preview, shownFrom } from "../Preview.tsx";
import { checkAbout, checkAudience, checkExtras, checkPlace, checkRepeat, checkTime, datesOf, emptyDraft, type EventDraft, type Problems, toNewEvent, toTimeAndPlace } from "../data/draft.ts";
import { dayOf, whenText } from "../dates.ts";
import { languageName, type Message, message, t } from "../i18n.ts";
import { audienceText, categoryName, rhythmText } from "../lists.ts";
import { to } from "../router.ts";
import { useData, useStore } from "../store.tsx";
import { Alert, Button, focusFirstProblem, PageTitle } from "../ui.tsx";

const checkWhen = (draft: EventDraft): Problems => {
  const time = checkTime(draft);
  return { ...checkPlace(draft), ...time, ...(Object.keys(time).length ? {} : checkRepeat(draft)) };
};
const STEPS: { name: "about" | "audience" | "when" | "extras" | "check"; check: (draft: EventDraft) => Problems }[] = [
  { name: "about", check: checkAbout },
  { name: "audience", check: checkAudience },
  { name: "when", check: checkWhen },
  { name: "extras", check: checkExtras },
  { name: "check", check: () => ({}) },
];
const LAST = STEPS.length - 1;

export function PublishScreen() {
  const { provider } = useData();
  const { run, goAndTell, unfinished, keep } = useStore();
  const [draft, setDraft] = useState(() => unfinished ?? emptyDraft(provider));
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [problems, setProblems] = useState<Problems>({});
  const [refusal, setRefusal] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const isFirst = useRef(true);

  useEffect(() => {
    if (isFirst.current) { isFirst.current = false; return; }
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  const change = (changes: Partial<EventDraft>) => {
    const next = { ...draft, ...changes };
    setDraft(next);
    keep(next);
    // A problem goes away while it is being fixed; new ones only appear on "Next".
    if (Object.keys(problems).length) {
      const left = STEPS[step]!.check(next);
      setProblems(Object.fromEntries(Object.entries(problems).filter(([field]) => field in left)));
    }
  };
  /** Forward only past steps without a problem. */
  const open = (target: number) => {
    setRefusal(null);
    for (let index = step; index < target; index++) {
      const found = STEPS[index]!.check(draft);
      if (Object.keys(found).length) {
        setStep(index);
        setProblems(found);
        focusFirstProblem(form.current);
        return;
      }
    }
    setProblems({});
    setStep(target);
    setReached(Math.max(reached, target));
  };
  const publish = async () => {
    // Time has passed since the steps were filled in, so the start may lie in the past by now.
    const wrong = STEPS.findIndex(({ check }) => Object.keys(check(draft)).length);
    if (wrong >= 0) { setStep(wrong); setProblems(STEPS[wrong]!.check(draft)); return; }
    setBusy(true);
    let result = { eventId: "", townName: "" };
    const problem = await run(async (api) => { result = await api.publishEvent(toNewEvent(draft)); });
    setBusy(false);
    if (problem) return setRefusal(problem);
    keep(null);
    goAndTell(message("publish.isPublished", { title: draft.title.trim(), town: result.townName }), "event", result.eventId);
  };

  const fields = { draft, problems, change };
  return (
    <>
      <PageTitle back={{ href: to("events"), label: t("events.title") }}>{t("events.publish")}</PageTitle>
      <nav aria-label={t("publish.steps")}>
        <ol className="steps">
          {STEPS.map(({ name }, index) => (
            <li key={name}>
              <button type="button" disabled={index > reached} aria-current={index === step ? "step" : undefined} onClick={() => open(index)}>
                <span className="step-number">{index + 1}</span> <span className="step-name">{t(`publish.${name}`)}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div className="with-preview">
        <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); if (step === LAST) void publish(); else open(step + 1); }}>
          <h2 ref={heading} tabIndex={-1}>{t(`publish.${STEPS[step]!.name}`)}<span className="unseen">{t("publish.stepOf", { step: step + 1, steps: STEPS.length })}</span></h2>
          <div className="step" key={step}>
            {step === 0 && <AboutFields {...fields} />}
            {step === 1 && <AudienceFields {...fields} />}
            {step === 2 && <><PlaceFields {...fields} /><TimeFields {...fields} /><RepeatFields {...fields} /></>}
            {step === 3 && <ExtrasFields {...fields} />}
            {step === LAST && <Summary draft={draft} onEdit={open} />}
          </div>
          <Alert message={refusal} />
          <div className="actions">
            {step > 0 && <Button look="line" onClick={() => open(step - 1)}>{t("publish.back")}</Button>}
            <Button type="submit" busy={busy}>{t(step === LAST ? "publish.publish" : "publish.next")}</Button>
          </div>
        </form>
        <Preview event={shownFrom(draft)} provider={provider} />
      </div>
    </>
  );
}

function Summary({ draft, onEdit }: { draft: EventDraft; onEdit: (step: number) => void }) {
  const { startsAt, endsAt } = toTimeAndPlace(draft);
  const parts: [step: number, facts: [string, string][]][] = [
    [0, [[t("fact.title"), draft.title], [t("fact.category"), draft.category ? categoryName(draft.category) : ""], [t("fact.description"), draft.description]]],
    [1, [[t("fact.whoItIsFor"), draft.whoIsItFor], [t("fact.openTo"), audienceText(draft)], [t("fact.language"), languageName(draft.language)]]],
    [2, [
      [t("fact.place"), `${draft.venueName}, ${draft.placeBy === "pin" ? t("fact.pinOnMap") : draft.address}`],
      ...(draft.howToFindUs ? [[t("fact.howToFindYou"), draft.howToFindUs] as [string, string]] : []),
      [t(draft.repeats ? "fact.firstDate" : "fact.date"), whenText(startsAt, endsAt)],
      ...(draft.repeats ? [[t("fact.repeats"), t("fact.repeatsAll", { rhythm: rhythmText(draft.rhythm, dayOf(startsAt)), count: datesOf(draft).length })] as [string, string]] : []),
    ]],
    [3, [
      [t("fact.price"), draft.isFree ? t("fact.free") : draft.priceNote], [t("fact.places"), draft.capacity || t("fact.noLimit")],
      ...(draft.notes ? [[t("fact.goodToKnow"), draft.notes] as [string, string]] : []),
      [t("fact.picture"), draft.image ? draft.image.alt : t("fact.noPicture")],
    ]],
  ];
  return (
    <>
      {parts.map(([step, facts]) => (
        <section key={step} className="summary">
          <div className="summary-head"><h3>{t(`publish.${STEPS[step]!.name}`)}</h3><Button look="plain" className="small" aria-label={t("publish.editStep", { step: t(`publish.${STEPS[step]!.name}`) })} onClick={() => onEdit(step)}>{t("publish.edit")}</Button></div>
          <dl className="facts">{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd className="as-typed">{value}</dd></div>)}</dl>
        </section>
      ))}
      <p>{t("publish.visible")}</p>
    </>
  );
}
