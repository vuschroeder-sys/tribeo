import { useRef, useState } from "react";
import { type Api, type Ground, GROUNDS, MAX_TEXT, type Report, reportsAfterWarning, type Statement, type Warning } from "../data/api.ts";
import { CONTEST, count, groundName } from "../lists.ts";
import { to } from "../router.ts";
import { useAnswer, useStore } from "../store.tsx";
import { Button, Confirm, focusFirstProblem, moment, PageTitle, StatementText, TextField, Tick, Waiting, WarningList } from "../ui.tsx";

interface Plan {
  title: string;
  /** As the person reads it. */
  what: string;
  effects: string[];
  /** Who reads the Statement, and where. */
  reader: string;
  action: string;
  isLogin: boolean;
  /** Of a Login: has to be typed before it is deleted. */
  email: string | null;
  /** Only for a Login: harassment is a ground only after one of them. */
  warnings: Warning[];
  /** Harassment reported after a Warning, newest first. */
  later: Report[];
  /** Open Reports whose chat goes with the deletion. */
  openChatReports: number;
  back: { href: string; label: string };
  done: string;
  /** `ground` is only null when no Login is deleted. */
  run: (api: Api, statement: Statement, ground: Ground | null) => Promise<{ hasAddress?: boolean }>;
}

const told = (accepted: number) => (accepted ? `${count(accepted, "acceptance")} will be cancelled, and the Users are told as for any cancellation.` : "Nobody has accepted, so no User is told.");

async function planFor(api: Api, kind: string, id: string, occurrenceId: string | undefined): Promise<Plan | null> {
  if (kind === "login") {
    const { email, firstName, providerName, user, provider, upcoming, warnings, reportsAgainst } = await api.getLogin({ loginId: id });
    const later = await Promise.all(reportsAfterWarning({ warnings, reportsAgainst }).sort((a, b) => b.filedAt.localeCompare(a.filedAt)).slice(0, 5).map(({ reportId }) => api.getReport({ reportId })));
    const name = email ?? firstName ?? providerName ?? "without an email";
    return {
      title: "Delete a Login", action: "Delete the Login", isLogin: true, email, warnings, later, openChatReports: upcoming.openChatReports, done: `The Login ${name} is deleted.`, back: { href: to("login", id), label: name },
      what: `Your Login with ${[user && "your User account", provider && "your Provider account"].filter(Boolean).join(" and ") || "everything in it"}.`,
      reader: email ? `Sent by email to ${email}, because the person can no longer sign in.` : "No email address is known, so nothing can be sent.",
      effects: [
        `${[user && "The User account", provider && `${user ? "the" : "The"} Provider account “${provider.name}”`].filter(Boolean).join(" and ") || "The Login"} will be gone, with everything in it. Pictures follow within about a minute.`,
        ...(provider ? [`${count(upcoming.dates, "upcoming date")} will disappear. ${told(upcoming.accepted)}`] : []),
        "Messages in chats stay, without the name.",
        "This Statement and the email address are kept for six months.",
        "The person can register again. Nothing prevents that.",
      ],
      run: (open, statement, ground) => open.deleteLogin({ loginId: id, ground: ground!, statement }),
    };
  }
  const event = await api.getEvent({ eventId: id });
  const back = { href: to("event", id), label: event.title };
  const upcoming = event.occurrences.filter((occurrence) => !occurrence.isCancelled && new Date(occurrence.endsAt) > new Date());
  const reader = `Shown to ${event.provider.name} in the Provider Dashboard. No email is sent.`;
  if (kind === "event") {
    return {
      title: "Delete an Event", action: "Delete the Event", isLogin: false, email: null, warnings: [], later: [], openChatReports: upcoming.reduce((sum, one) => sum + one.openChatReports, 0), done: `The Event “${event.title}” is deleted.`, back, reader, what: `The whole Event “${event.title}”.`,
      effects: [`The Event will be gone, with ${count(upcoming.length, "upcoming date")}. ${told(upcoming.reduce((sum, { acceptedCount }) => sum + acceptedCount, 0))}`, "The Provider keeps the account and the other Events."],
      run: (open, statement) => open.deleteEvent({ eventId: id, statement }),
    };
  }
  const occurrence = upcoming.find((other) => other.occurrenceId === occurrenceId);
  if (kind !== "occurrence" || !occurrence) return null;
  return {
    title: "Delete one date", action: "Delete this date", isLogin: false, email: null, warnings: [], later: [], openChatReports: occurrence.openChatReports, done: `${moment(occurrence.startsAt)} of “${event.title}” is deleted.`, back, reader, what: `Only the date ${moment(occurrence.startsAt)} of “${event.title}”. The other dates stay.`,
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

type Problems = Partial<Record<keyof Statement | "ground" | "decided", string>>;

function DeleteForm({ plan, reportId }: { plan: Plan; reportId: string | undefined }) {
  const { run, goAndTell } = useStore();
  const [statement, setStatement] = useState<Statement>({ facts: "", ruleBroken: "", howToContest: CONTEST });
  const [ground, setGround] = useState<Ground | null>(null);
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
      else if (statement[part].trim().length > MAX_TEXT) found[part] = "Please shorten it.";
    }
    if (plan.isLogin && !ground) found.ground = "Pick the ground. Without one of these, a Login may not be deleted.";
    if (!hasDecided) found.decided = "Please confirm this.";
    setProblems(found);
    if (Object.keys(found).length) focusFirstProblem(form.current);
    else setAsking(true);
  };
  const remove = async () => {
    if (plan.email && typedEmail.trim().toLowerCase() !== plan.email) return "Type the email address exactly as shown.";
    let wasSent = true;
    const refusal = await run(async (api) => { wasSent = (await plan.run(api, statement, ground)).hasAddress !== false; });
    const done = wasSent ? plan.done : `${plan.done} The Statement of Reasons could not be sent, because no email address is known.`;
    if (!refusal) {
      if (reportId) goAndTell(`${done} The Report it came from is still open: close it below.`, "report", reportId);
      else goAndTell(done, "sanctions");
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
      {plan.openChatReports > 0 && (
        <p className="note">
          <strong>{count(plan.openChatReports, "open Report")} {plan.openChatReports === 1 ? "names" : "name"} a chat that will be gone.</strong> Read and decide {plan.openChatReports === 1 ? "it" : "them"} first.
          {reportId && ` The Report you came from may be ${plan.openChatReports === 1 ? "this one" : "one of them"}.`} You find open Reports under <a href={to("reports")}>Reports</a>.
        </p>
      )}
      {plan.isLogin && !plan.email && <p className="note"><strong>The person cannot be told.</strong> No email address is known for this Login, so the Statement of Reasons cannot be sent.</p>}
      <div className="two">
        <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); check(); }}>
          {plan.isLogin && <GroundField ground={ground} warnings={plan.warnings} later={plan.later} problem={problems.ground} onGround={(value) => { setGround(value); setProblems({ ...problems, ground: undefined }); }} />}
          <h2>Statement of Reasons</h2>
          <p className="hint">Nothing can be deleted without it. Write so that the person understands it without knowing Tribeo from the inside. Never name who reported it.</p>
          <TextField label="What did you find?" rows={5} maxLetters={MAX_TEXT} hint="The facts: what happened, where and when" problem={problems.facts} value={statement.facts} onText={change("facts")} />
          <TextField label="Which rule was broken?" rows={3} maxLetters={MAX_TEXT} problem={problems.ruleBroken} value={statement.ruleBroken} onText={change("ruleBroken")} />
          <TextField label="How can the person contest it?" rows={4} maxLetters={MAX_TEXT} hint="Usually the text below, unchanged" problem={problems.howToContest} value={statement.howToContest} onText={change("howToContest")} />
          <Tick label="I have checked this myself, and I decide it." problem={problems.decided} value={hasDecided} onTick={(value) => { setHasDecided(value); setProblems({ ...problems, decided: undefined }); }} />
          <Button type="submit" look="danger">{plan.action} …</Button>
        </form>
        <aside aria-label="Preview of the Statement of Reasons">
          <h2>What the person reads</h2>
          <p className="hint">{plan.reader}</p>
          <div className="letter"><StatementText {...statement} what={plan.what} ground={ground} decidedAt={today} /></div>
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

function GroundField({ ground, warnings, later, problem, onGround }: { ground: Ground | null; warnings: Warning[]; later: Report[]; problem: string | undefined; onGround: (ground: Ground) => void }) {
  const hasContinued = later.length > 0;
  return (
    <>
      <h2 id="ground">Ground</h2>
      <fieldset className="field" aria-labelledby="ground" aria-describedby={problem ? "ground-hint ground-problem" : "ground-hint"}>
        <p className="hint" id="ground-hint">
          {hasContinued ? "Harassment only counts here if it happened after the Warning."
            : warnings.length ? "Harassment cannot be picked, because nobody has reported any since the Warning. It needs a new Report; if you learned of it outside the app, file one yourself."
            : "Harassment cannot be picked, because this Login has no earlier Warning."} Harassment that is itself a crime is criminal conduct and needs no Warning.
        </p>
        {GROUNDS.map((value) => (
          <label key={value} className="tick">
            <input type="radio" name="ground" checked={ground === value} disabled={value === "continued_harassment" && !hasContinued} aria-invalid={problem ? true : undefined} onChange={() => onGround(value)} />
            <span>{groundName[value]}</span>
          </label>
        ))}
        {warnings.length > 0 && (ground === "continued_harassment" || !hasContinued) && <WarningList warnings={warnings} />}
        {hasContinued && ground === "continued_harassment" && (
          <ul className="warnings">
            {later.map((report) => (
              <li key={report.reportId}>
                <p className="from"><strong>Reported again {moment(report.filedAt)}</strong>{report.filedByAdmin && ", by an Admin"}. {report.resolvedAt ? `Closed ${moment(report.resolvedAt)}.` : "Still open."}</p>
                <p className="as-typed">{report.description}</p>
                {report.outcome && <p>Outcome: <strong>{report.outcome}</strong></p>}
              </li>
            ))}
          </ul>
        )}
        {problem && <p className="problem" id="ground-problem">{problem}</p>}
      </fieldset>
    </>
  );
}
