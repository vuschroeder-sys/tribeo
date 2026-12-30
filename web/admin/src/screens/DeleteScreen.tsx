import { useRef, useState } from "react";
import { type Api, type Ground, GROUNDS, type InterfaceLanguage, MAX_TEXT, type Statement } from "../data/api.ts";
import { CONTEST, germanMoment, inLanguage } from "../letter.ts";
import { count, groundName } from "../lists.ts";
import { to } from "../router.ts";
import { useAnswer, useStore } from "../store.tsx";
import { Button, Confirm, focusFirstProblem, moment, PageTitle, Picture, PictureRules, StatementText, TextField, Tick, Waiting } from "../ui.tsx";

interface Plan {
  title: string;
  /** What will be gone, for the Admin. */
  what: string;
  /** The same as the person reads it. */
  read: Record<InterfaceLanguage, string>;
  /** The language the person uses Tribeo in. */
  language: InterfaceLanguage;
  effects: string[];
  /** Who reads the Statement, and where. */
  reader: string;
  action: string;
  isLogin: boolean;
  /** The photo alone is removed. */
  isPhoto?: boolean;
  /** Of a Login: has to be typed before it is deleted. */
  email: string | null;
  /** Nobody would hear about it. */
  cannotTell?: boolean;
  /** The photo of the User, to look at while writing about it. */
  photo?: { url: string; alt: string };
  back: { href: string; label: string };
  done: string;
  /** `ground` is only null when no Login is deleted. */
  run: (api: Api, statement: Statement, ground: Ground | null) => Promise<{ hasAddress?: boolean }>;
}

const told = (accepted: number) => (accepted ? `${count(accepted, "acceptance")} will be cancelled, and the Users are told as for any cancellation.` : "Nobody has accepted, so no User is told.");

async function planFor(api: Api, kind: string, id: string, occurrenceId: string | undefined): Promise<Plan | null> {
  if (kind === "login") {
    const { email, firstName, providerName, interfaceLanguage: language, user, provider, upcoming } = await api.getLogin({ loginId: id });
    const name = email ?? firstName ?? providerName ?? "without an email";
    return {
      ...(user?.photo && { photo: { url: user.photo.url, alt: `Photo of ${firstName ?? "this person"}` } }),
      cannotTell: !email, title: "Delete a Login", action: "Delete the Login", isLogin: true, email, done: `The Login ${name} is deleted.`, back: { href: to("login", id), label: name },
      what: `The Login with ${[user && "the User account", provider && "the Provider account"].filter(Boolean).join(" and ") || "everything in it"}.`, language,
      read: {
        en: `Your Login with ${[user && "your User account", provider && "your Provider account"].filter(Boolean).join(" and ") || "everything in it"}.`,
        de: `Dein Login mit ${[user && "deinem Konto in der App", provider && "deinem Veranstalterkonto"].filter(Boolean).join(" und ") || "allem, was dazugehört"}.`,
      },
      reader: email ? `Sent by email to ${email}, because the person can no longer sign in.` : "No email address is known, so nothing can be sent.",
      effects: [
        `${[user && "The User account", provider && `${user ? "the" : "The"} Provider account “${provider.name}”`].filter(Boolean).join(" and ") || "The Login"} will be gone, with everything in it. Pictures follow within about a minute.`,
        ...(provider ? [`${count(upcoming.dates, "upcoming date")} will disappear. ${told(upcoming.accepted)}`] : []),
        ...(user ? ["Pair Chats are deleted at once. Messages in Event Chats stay for now, without the name."] : []),
        "This Statement and the email address are kept for six months.",
        "The person can register again. Nothing prevents that.",
      ],
      run: (open, statement, ground) => open.deleteLogin({ loginId: id, ground: ground!, statement }),
    };
  }
  if (kind === "photo") {
    const { email, firstName, interfaceLanguage: language, user } = await api.getLogin({ loginId: id });
    if (!user?.photo) return null;
    const { photoId, url } = user.photo;
    const name = email ?? firstName ?? "without an email";
    return {
      title: "Remove a photo", action: "Remove the photo", isLogin: false, isPhoto: true, email: null, cannotTell: !email, photo: { url, alt: `Photo of ${firstName ?? "this person"}` },
      done: `The photo of ${name} is removed. The account stays.`, back: { href: to("login", id), label: name }, what: `Only the photo of ${name}. The account stays.`, language,
      read: { en: "Your photo. Your account stays as it is.", de: "Dein Foto. Dein Konto bleibt, wie es ist." },
      reader: email ? `Sent by email to ${email}.` : "No email address is known, so nothing can be sent.",
      effects: [
        "Only the photo will be gone. The account stays, with everything else in it.",
        "Nobody can open the photo afterwards, Admins included.",
        "The person can add another photo at any time. Until then, Tribeo looks for no new Pairs for them.",
        "This Statement and the email address are kept for six months.",
      ],
      run: (open, statement) => open.removePhoto({ loginId: id, photoId, statement }),
    };
  }
  const event = await api.getEvent({ eventId: id });
  const back = { href: to("event", id), label: event.title };
  const upcoming = event.occurrences.filter((occurrence) => !occurrence.isCancelled && new Date(occurrence.endsAt) > new Date());
  const language = event.provider.interfaceLanguage;
  const reader = `Shown to ${event.provider.name} in the Provider Dashboard. No email is sent.`;
  if (kind === "event") {
    return {
      title: "Delete an Event", action: "Delete the Event", isLogin: false, email: null, done: `The Event “${event.title}” is deleted.`, back, reader, what: `The whole Event “${event.title}”.`, language,
      read: { en: `The whole Event “${event.title}”.`, de: `Das ganze Event „${event.title}“.` },
      effects: [`The Event will be gone, with ${count(upcoming.length, "upcoming date")}. ${told(upcoming.reduce((sum, { acceptedCount }) => sum + acceptedCount, 0))}`, "The Provider keeps the account and the other Events."],
      run: (open, statement) => open.deleteEvent({ eventId: id, statement }),
    };
  }
  const occurrence = upcoming.find((other) => other.occurrenceId === occurrenceId);
  if (kind !== "occurrence" || !occurrence) return null;
  return {
    title: "Delete one date", action: "Delete this date", isLogin: false, email: null, done: `${moment(occurrence.startsAt)} of “${event.title}” is deleted.`, back, reader, what: `Only the date ${moment(occurrence.startsAt)} of “${event.title}”. The other dates stay.`, language,
    read: { en: `Only the date ${moment(occurrence.startsAt)} of “${event.title}”. The other dates stay.`, de: `Nur der Termin am ${germanMoment(occurrence.startsAt)} von „${event.title}“. Die anderen Termine bleiben.` },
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
  if (!plan) return <Waiting refusal={answer ? kind === "photo" ? "There is no photo any more." : "This date is over, or already deleted." : refusal} />;
  return <DeleteForm plan={plan} reportId={reportId} />;
}

const GONE = "Nobody can open the photo afterwards, Admins included.";

type Problems = Partial<Record<keyof Statement | "ground" | "decided", string>>;

function DeleteForm({ plan, reportId }: { plan: Plan; reportId: string | undefined }) {
  const { run, goAndTell } = useStore();
  const [statement, setStatement] = useState<Statement>({ facts: "", ruleBroken: "", howToContest: CONTEST[plan.language] });
  const [ground, setGround] = useState<Ground | null>(null);
  const [hasDecided, setHasDecided] = useState(false);
  const [problems, setProblems] = useState<Problems>({});
  const [asking, setAsking] = useState(false);
  const [typedEmail, setTypedEmail] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const [today] = useState(() => new Date().toISOString());

  const isAboutPhoto = plan.isPhoto || ground === "explicit_photo";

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
      {plan.photo && isAboutPhoto && <div className="shown-photo"><Picture {...plan.photo} /><PictureRules of="user" /></div>}
      {plan.cannotTell && <p className="note"><strong>The person cannot be told.</strong> No email address is known for this Login, so the Statement of Reasons cannot be sent.</p>}
      <div className="two">
        <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); check(); }}>
          {plan.isLogin && <GroundField ground={ground} problem={problems.ground} onGround={(value) => { setGround(value); setProblems({ ...problems, ground: undefined }); }} />}
          <h2>Statement of Reasons</h2>
          <p className="hint">Nothing can be {plan.isPhoto ? "removed" : "deleted"} without it. Write so that the person understands it without knowing Tribeo from the inside.</p>
          <p className="note"><strong>Write in {inLanguage[plan.language]}.</strong> The person uses Tribeo in this language. Do not write that somebody reported this, or anything that only that person can know.</p>
          {isAboutPhoto && <p className="note"><strong>Describe clearly what the photo shows.</strong> {GONE} Your words are all that remains of it.</p>}
          <TextField label="What did you find?" rows={5} maxLetters={MAX_TEXT} hint={isAboutPhoto ? "The facts: what can be seen in the photo" : "The facts: what happened, where and when"} problem={problems.facts} value={statement.facts} onText={change("facts")} />
          <TextField label="Which rule was broken?" rows={3} maxLetters={MAX_TEXT} problem={problems.ruleBroken} value={statement.ruleBroken} onText={change("ruleBroken")} />
          <TextField label="How can the person contest it?" rows={4} maxLetters={MAX_TEXT} hint={`Usually the text below, unchanged. It is in ${inLanguage[plan.language]} already.`} problem={problems.howToContest} value={statement.howToContest} onText={change("howToContest")} />
          <Tick label="I have checked this myself, and I decide it." problem={problems.decided} value={hasDecided} onTick={(value) => { setHasDecided(value); setProblems({ ...problems, decided: undefined }); }} />
          <Button type="submit" look="danger">{plan.action} …</Button>
        </form>
        <aside aria-label="Preview of the Statement of Reasons">
          <h2>What the person reads</h2>
          <p className="hint">{plan.reader}</p>
          <div className="letter"><StatementText {...statement} language={plan.language} what={plan.read[plan.language]} ground={ground} decidedAt={today} /></div>
        </aside>
      </div>
      {asking && (
        <Confirm title={`${plan.action} for good?`} action={plan.action} danger onConfirm={remove} onClose={() => setAsking(false)}>
          <p>{plan.what}</p>
          {isAboutPhoto && <p>{GONE} Does your text say clearly what it shows?</p>}
          <p>Nothing can be restored, even if the person contests it successfully.</p>
          {plan.email && <><p>To confirm, type <strong>{plan.email}</strong></p><TextField label="Email address of the Login" autoComplete="off" value={typedEmail} onText={setTypedEmail} /></>}
        </Confirm>
      )}
    </>
  );
}

function GroundField({ ground, problem, onGround }: { ground: Ground | null; problem: string | undefined; onGround: (ground: Ground) => void }) {
  return (
    <>
      <h2 id="ground">Ground</h2>
      <fieldset className="field" aria-labelledby="ground" aria-describedby={problem ? "ground-hint ground-problem" : "ground-hint"}>
        <p className="hint" id="ground-hint">Only these grounds are allowed. Criminal content in a photo or an Event is criminal conduct. Harassment or a dispute is no ground by itself; Tribeo does not judge it.</p>
        {GROUNDS.map((value) => (
          <label key={value} className="tick">
            <input type="radio" name="ground" checked={ground === value} aria-invalid={problem ? true : undefined} onChange={() => onGround(value)} />
            <span>{groundName[value]}{value === "explicit_photo" && ", one that shows genitals or a sexual act"}</span>
          </label>
        ))}
        {problem && <p className="problem" id="ground-problem">{problem}</p>}
      </fieldset>
    </>
  );
}
