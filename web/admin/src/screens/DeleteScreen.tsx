import { useRef, useState } from "react";
import type { Api, Statement } from "../data/api.ts";
import { CONTEST } from "../data/demo-data.ts";
import { count } from "../lists.ts";
import { to } from "../router.ts";
import { useAnswer, useStore } from "../store.tsx";
import { Button, Confirm, focusFirstProblem, moment, PageTitle, StatementText, TextField, Tick, Waiting } from "../ui.tsx";

interface Plan {
  title: string;
  /** As the person reads it. */
  what: string;
  effects: string[];
  /** Who reads the Statement, and where. */
  reader: string;
  action: string;
  /** For a Login: has to be typed before it is deleted. */
  email: string | null;
  back: { href: string; label: string };
  done: string;
  run: (api: Api, statement: Statement) => Promise<unknown>;
}

const told = (accepted: number) => (accepted ? `${count(accepted, "acceptance")} will be cancelled, and the Users are told as for any cancellation.` : "Nobody has accepted, so no User is told.");

async function planFor(api: Api, kind: string, id: string, occurrenceId: string | undefined): Promise<Plan | null> {
  if (kind === "login") {
    const { email, user, provider, upcoming } = await api.getLogin({ loginId: id });
    return {
      title: "Delete a Login", action: "Delete the Login", email, done: `The Login ${email} is deleted.`, back: { href: to("login", id), label: email },
      what: `Your Login with ${[user && "your User account", provider && "your Provider account"].filter(Boolean).join(" and ") || "everything in it"}.`,
      reader: `Sent by email to ${email}, because the person can no longer sign in.`,
      effects: [
        `${[user && "The User account", provider && `${user ? "the" : "The"} Provider account “${provider.name}”`].filter(Boolean).join(" and ") || "The Login"} will be gone, with everything in it.`,
        ...(provider ? [`${count(upcoming.dates, "upcoming date")} will disappear. ${told(upcoming.accepted)}`] : []),
        "Messages in chats stay, without the name.",
        "This Statement and the email address are kept for six months.",
        "The person can register again. Nothing prevents that.",
      ],
      run: (open, statement) => open.deleteLogin({ loginId: id, statement }),
    };
  }
  const event = await api.getEvent({ eventId: id });
  const back = { href: to("event", id), label: event.title };
  const upcoming = event.occurrences.filter((occurrence) => !occurrence.isCancelled && new Date(occurrence.startsAt) > new Date());
  const reader = `Shown to ${event.provider.name} in the Provider Dashboard. No email is sent.`;
  if (kind === "event") {
    return {
      title: "Delete an Event", action: "Delete the Event", email: null, done: `The Event “${event.title}” is deleted.`, back, reader, what: `The whole Event “${event.title}”.`,
      effects: [`The Event will be gone, with ${count(upcoming.length, "upcoming date")}. ${told(upcoming.reduce((sum, { acceptedCount }) => sum + acceptedCount, 0))}`, "The Provider keeps the account and the other Events."],
      run: (open, statement) => open.deleteEvent({ eventId: id, statement }),
    };
  }
  const occurrence = upcoming.find((other) => other.occurrenceId === occurrenceId);
  if (kind !== "occurrence" || !occurrence) return null;
  return {
    title: "Delete one date", action: "Delete this date", email: null, done: `${moment(occurrence.startsAt)} of “${event.title}” is deleted.`, back, reader, what: `Only the date ${moment(occurrence.startsAt)} of “${event.title}”. The other dates stay.`,
    effects: [`Only ${moment(occurrence.startsAt)} will be gone. ${told(occurrence.acceptedCount)}`, `${count(upcoming.length - 1, "other upcoming date")} will stay.`],
    run: (open, statement) => open.deleteOccurrence({ occurrenceId: occurrence.occurrenceId, statement }),
  };
}

export function DeleteScreen({ kind, id, occurrenceId, reportId }: { kind: string; id: string; occurrenceId: string | undefined; reportId: string | undefined }) {
  // Kept from the first answer: after the deletion there is nothing left to ask about.
  const { answer, refusal } = useAnswer(`delete ${kind} ${id} ${occurrenceId}`, async (api) => ({ plan: await planFor(api, kind, id, occurrenceId) }));
  const [first, setFirst] = useState<Plan | null>(null);
  if (answer?.plan && !first) setFirst(answer.plan);
  const plan = first ?? answer?.plan;
  if (!plan) return <Waiting refusal={answer ? "This date is over, or already deleted." : refusal} />;
  return <DeleteForm plan={plan} reportId={reportId} />;
}

type Problems = Partial<Record<keyof Statement | "criminal" | "decided", string>>;
const MAX_LETTERS = 2_000;

function DeleteForm({ plan, reportId }: { plan: Plan; reportId: string | undefined }) {
  const { run, goAndTell } = useStore();
  const [statement, setStatement] = useState<Statement>({ facts: "", ruleBroken: "", howToContest: CONTEST });
  const [isCriminal, setIsCriminal] = useState(false);
  const [hasDecided, setHasDecided] = useState(false);
  const [problems, setProblems] = useState<Problems>({});
  const [asking, setAsking] = useState(false);
  const [typedEmail, setTypedEmail] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const [today] = useState(() => new Date().toISOString());

  const change = (part: keyof Statement) => (text: string) => { setStatement({ ...statement, [part]: text }); setProblems({ ...problems, [part]: undefined }); };
  const check = () => {
    const missing = { facts: "Say what you found.", ruleBroken: "Name the rule.", howToContest: "Say how to contest the decision." };
    const found: Problems = {};
    for (const part of ["facts", "ruleBroken", "howToContest"] as const) {
      if (!statement[part].trim()) found[part] = missing[part];
      else if (statement[part].trim().length > MAX_LETTERS) found[part] = "Please shorten it.";
    }
    if (plan.email && !isCriminal) found.criminal = "A Login may only be deleted for criminal conduct.";
    if (!hasDecided) found.decided = "Please confirm this.";
    setProblems(found);
    if (Object.keys(found).length) focusFirstProblem(form.current);
    else setAsking(true);
  };
  const remove = async () => {
    if (plan.email && typedEmail.trim().toLowerCase() !== plan.email) return "Type the email address exactly as shown.";
    const refusal = await run((api) => plan.run(api, statement));
    if (!refusal) {
      if (reportId) goAndTell(`${plan.done} The Report it came from is still open: close it below.`, "report", reportId);
      else goAndTell(plan.done, "sanctions");
    }
    return refusal;
  };

  return (
    <>
      <PageTitle back={reportId ? { href: to("report", reportId), label: "Back to the Report" } : plan.back}>{plan.title}</PageTitle>
      <p className="lead"><strong>{plan.back.label}</strong></p>
      <section className="effects">
        <h2>What will happen</h2>
        <ul>{plan.effects.map((effect) => <li key={effect}>{effect}</li>)}</ul>
      </section>
      <div className="two">
        <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); check(); }}>
          <h2>Statement of Reasons</h2>
          <p className="hint">Nothing can be deleted without it. Write so that the person understands it without knowing Tribeo from the inside. Never name who reported it.</p>
          <TextField label="What did you find?" rows={5} maxLetters={MAX_LETTERS} hint="The facts: what happened, where and when" problem={problems.facts} value={statement.facts} onText={change("facts")} />
          <TextField label="Which rule was broken?" rows={3} maxLetters={MAX_LETTERS} problem={problems.ruleBroken} value={statement.ruleBroken} onText={change("ruleBroken")} />
          <TextField label="How can the person contest it?" rows={4} maxLetters={MAX_LETTERS} hint="Usually the text below, unchanged" problem={problems.howToContest} value={statement.howToContest} onText={change("howToContest")} />
          {plan.email && <Tick label="This is about criminal conduct." problem={problems.criminal} value={isCriminal} onTick={(value) => { setIsCriminal(value); setProblems({ ...problems, criminal: undefined }); }} />}
          <Tick label="I have checked this myself, and I decide it." problem={problems.decided} value={hasDecided} onTick={(value) => { setHasDecided(value); setProblems({ ...problems, decided: undefined }); }} />
          <Button type="submit" look="danger">{plan.action} …</Button>
        </form>
        <aside aria-label="Preview of the Statement of Reasons">
          <h2>What the person reads</h2>
          <p className="hint">{plan.reader}</p>
          <div className="letter"><StatementText {...statement} what={plan.what} decidedAt={today} /></div>
        </aside>
      </div>
      {asking && (
        <Confirm title={`${plan.action} for good?`} action={plan.action} danger onConfirm={remove} onClose={() => setAsking(false)}>
          <p>{plan.what.replace("Your Login with your", "The Login with the").replace(" and your ", " and the ")}</p>
          <p>Nothing can be restored, even if the person contests it successfully.</p>
          {plan.email && <><p>To confirm, type <strong>{plan.email}</strong></p><TextField label="Email address of the Login" autoComplete="off" value={typedEmail} onText={setTypedEmail} /></>}
        </Confirm>
      )}
    </>
  );
}
