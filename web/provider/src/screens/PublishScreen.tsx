import { useEffect, useRef, useState } from "react";
import { AboutFields, AudienceFields, ExtrasFields, PlaceFields, RepeatFields, TimeFields } from "../EventFields.tsx";
import { Preview, shownFrom } from "../Preview.tsx";
import { checkAbout, checkAudience, checkExtras, checkPlace, checkRepeat, checkTime, datesOf, emptyDraft, type EventDraft, type Problems, toNewEvent, toTimeAndPlace } from "../data/draft.ts";
import { dayOf, whenText } from "../dates.ts";
import { agesText, categoryLook, count, languageName, openToName, rhythmText } from "../lists.ts";
import { to } from "../router.ts";
import { useData, useStore } from "../store.tsx";
import { Alert, Button, focusFirstProblem, PageTitle } from "../ui.tsx";

const checkWhen = (draft: EventDraft): Problems => {
  const time = checkTime(draft);
  return { ...checkPlace(draft), ...time, ...(Object.keys(time).length ? {} : checkRepeat(draft)) };
};
const STEPS: { name: string; check: (draft: EventDraft) => Problems }[] = [
  { name: "Your Event", check: checkAbout },
  { name: "For whom", check: checkAudience },
  { name: "Place and time", check: checkWhen },
  { name: "Price and picture", check: checkExtras },
  { name: "Check", check: () => ({}) },
];
const LAST = STEPS.length - 1;

export function PublishScreen() {
  const { provider } = useData();
  const { run, goAndTell, unfinished, keep } = useStore();
  const [draft, setDraft] = useState(() => unfinished ?? emptyDraft(provider));
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [problems, setProblems] = useState<Problems>({});
  const [refusal, setRefusal] = useState<string | null>(null);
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
    goAndTell(`“${draft.title.trim()}” is published. It appears in searches around ${result.townName}.`, "event", result.eventId);
  };

  const fields = { draft, problems, change };
  return (
    <>
      <PageTitle back={{ href: to("events"), label: "Your Events" }}>Publish an Event</PageTitle>
      <nav aria-label="Steps">
        <ol className="steps">
          {STEPS.map(({ name }, index) => (
            <li key={name}>
              <button type="button" disabled={index > reached} aria-current={index === step ? "step" : undefined} onClick={() => open(index)}>
                <span className="step-number">{index + 1}</span> <span className="step-name">{name}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div className="with-preview">
        <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); if (step === LAST) void publish(); else open(step + 1); }}>
          <h2 ref={heading} tabIndex={-1}>{STEPS[step]!.name}<span className="unseen">, step {step + 1} of {STEPS.length}</span></h2>
          <div className="step" key={step}>
            {step === 0 && <AboutFields {...fields} />}
            {step === 1 && <AudienceFields {...fields} />}
            {step === 2 && <><PlaceFields {...fields} /><TimeFields {...fields} /><RepeatFields {...fields} /></>}
            {step === 3 && <ExtrasFields {...fields} />}
            {step === LAST && <Summary draft={draft} onEdit={open} />}
          </div>
          <Alert>{refusal}</Alert>
          <div className="actions">
            {step > 0 && <Button look="line" onClick={() => open(step - 1)}>Back</Button>}
            <Button type="submit" busy={busy}>{step === LAST ? "Publish" : "Next"}</Button>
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
    [0, [["Title", draft.title], ["Category", draft.category ? categoryLook[draft.category].name : ""], ["Description", draft.description]]],
    [1, [["Who it is for", draft.whoIsItFor], ["Open to", `${openToName[draft.openToGender]} · ${agesText(draft) ?? "every age"}`], ["Language", languageName(draft.language)]]],
    [2, [
      ["Place", `${draft.venueName}, ${draft.placeBy === "pin" ? "pin on the map" : draft.address}`],
      ...(draft.howToFindUs ? [["How to find you", draft.howToFindUs] as [string, string]] : []),
      [draft.repeats ? "First date" : "Date", whenText(startsAt, endsAt)],
      ...(draft.repeats ? [["Repeats", `${rhythmText(draft.rhythm, dayOf(startsAt))}, ${count(datesOf(draft).length, "date")} in all`] as [string, string]] : []),
    ]],
    [3, [
      ["Price", draft.isFree ? "Free" : draft.priceNote], ["Places", draft.capacity || "No limit"],
      ...(draft.notes ? [["Good to know", draft.notes] as [string, string]] : []),
      ["Picture", draft.image ? draft.image.alt : "None, the app shows the drawing of the category"],
    ]],
  ];
  return (
    <>
      {parts.map(([step, facts]) => (
        <section key={step} className="summary">
          <div className="summary-head"><h3>{STEPS[step]!.name}</h3><Button look="plain" className="small" aria-label={`Edit: ${STEPS[step]!.name}`} onClick={() => onEdit(step)}>Edit</Button></div>
          <dl className="facts">{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd className="as-typed">{value}</dd></div>)}</dl>
        </section>
      ))}
      <p>Posting is free during the launch phase. Your Event is visible as soon as you publish it.</p>
    </>
  );
}
