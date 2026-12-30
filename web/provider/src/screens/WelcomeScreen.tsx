import { type ReactNode, useRef, useState } from "react";
import { checkProvider, isEmail, ProviderFields, providerDraftOf, type ProviderProblems, toProviderDetails } from "../ProviderFields.tsx";
import { DEMO_LOGIN, NEW_PROVIDER_LOGIN } from "../data/demo-data.ts";
import { ApiError } from "../data/api.ts";
import { api, IS_DEMO } from "../data/index.ts";
import { go, to, useRoute } from "../router.ts";
import { useStore } from "../store.tsx";
import { Alert, Button, focusFirstProblem, PageTitle, TextField } from "../ui.tsx";
import { Drawings } from "./EventsScreen.tsx";

export function WelcomeScreen() {
  const [page] = useRoute();
  return (
    <div className="welcome">
      <div className="welcome-side">
        <p className="logo">Tribeo <span>for Providers</span></p>
        <p className="promise-line">Fill your place with people who really want to come.</p>
        <Drawings />
      </div>
      <div className="welcome-form">{page === "register" ? <Register /> : <SignIn />}</div>
    </div>
  );
}

/** Runs one command at a time and keeps its refusal. */
function useCommand() {
  const { run } = useStore();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const start = async (action: Parameters<typeof run>[0]) => {
    setBusy(true);
    const problem = await run(action);
    setBusy(false);
    setRefusal(problem);
    return problem === null;
  };
  return { busy, refusal, start };
}

function SignIn() {
  const { busy, refusal, start } = useCommand();
  const { hasEnded } = useStore();
  const [email, setEmail] = useState(IS_DEMO ? DEMO_LOGIN.email : "");
  const [password, setPassword] = useState(IS_DEMO ? DEMO_LOGIN.password : "");
  return (
    <>
      <PageTitle>Sign in</PageTitle>
      {hasEnded && <p>Your sign-in has ended. Sign in again to go back to the page you were on.</p>}
      <form noValidate onSubmit={(event) => { event.preventDefault(); void start((api) => api.signIn({ email, password })); }}>
        <TextField label="Email" type="email" autoComplete="username" value={email} onText={setEmail} />
        <TextField label="Password" type="password" autoComplete="current-password" value={password} onText={setPassword} />
        <Alert>{refusal}</Alert>
        <div className="actions start"><Button type="submit" busy={busy}>Sign in</Button></div>
      </form>
      {IS_DEMO && <p>In the demo, a made-up café is already filled in. <Button look="plain" className="inline" onClick={() => void start((api) => api.signIn(NEW_PROVIDER_LOGIN))}>See it as a new Provider without Events</Button></p>}
      <p>New here? <a href={to("register")}>Register as a Provider</a></p>
    </>
  );
}

function Register() {
  const [step, setStep] = useState<"email" | "sent" | "password">("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const { run } = useStore();
  const form = useRef<HTMLFormElement>(null);

  const refuse = (text: string) => { setProblem(text); focusFirstProblem(form.current); };
  const sendLink = async () => {
    if (!isEmail(email)) return refuse("Enter an email address such as name@example.com.");
    setProblem(undefined);
    setBusy(true);
    try { await api.registerLogin({ email }); } catch (error) {
      setBusy(false);
      return refuse(error instanceof ApiError ? error.message : "Something went wrong. Please try again.");
    }
    setBusy(false);
    setStep("sent");
  };
  const choosePassword = async () => {
    if (password.length < 8) return refuse("Use at least 8 characters.");
    setBusy(true);
    // The real link carries the token.
    const refusal = await run(async (open) => { await open.confirmEmail({ token: "demo", password }); await open.signIn({ email, password }); });
    setBusy(false);
    if (refusal) return refuse(refusal);
    go("");
  };

  const back: ReactNode = <p>Already registered? <a href={to("")}>Sign in</a></p>;
  if (step === "sent") {
    return (
      <>
        <PageTitle>Look into your email</PageTitle>
        <p>We sent a link to <strong>{email.trim()}</strong>. Open it within 24 hours to choose your password.</p>
        {!IS_DEMO && <p>Then come back here and <a href={to("")}>sign in</a>.</p>}
        {IS_DEMO && <p>No email is sent in the demo. <Button look="plain" className="inline" onClick={() => setStep("password")}>Open the link</Button></p>}
        <p>Nothing arrived? <Button look="plain" className="inline" onClick={() => setStep("email")}>Send it again</Button></p>
      </>
    );
  }
  return step === "email" ? (
    <>
      <PageTitle>Register</PageTitle>
      <p>For venues, organizers and businesses that publish Events. If you already use the Tribeo app, sign in with the same email address instead.</p>
      <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); void sendLink(); }}>
        <TextField label="Email" type="email" autoComplete="email" problem={problem} value={email} onText={(text) => { setEmail(text); setProblem(undefined); }} />
        <div className="actions start"><Button type="submit" busy={busy}>Send me the link</Button></div>
      </form>
      {back}
    </>
  ) : (
    <>
      <PageTitle>Choose your password</PageTitle>
      <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); void choosePassword(); }}>
        <TextField label="Password" type="password" autoComplete="new-password" hint="At least 8 characters" problem={problem} value={password} onText={(text) => { setPassword(text); setProblem(undefined); }} />
        <div className="actions start"><Button type="submit" busy={busy}>Continue</Button></div>
      </form>
      {back}
    </>
  );
}

/** Adds the Provider account to a Login that has none. */
export function NewProviderScreen() {
  const { busy, refusal, start } = useCommand();
  const { signOut } = useStore();
  const [draft, setDraft] = useState(() => providerDraftOf());
  const [problems, setProblems] = useState<ProviderProblems>({});
  const form = useRef<HTMLFormElement>(null);
  const submit = async () => {
    const found = checkProvider(draft);
    setProblems(found);
    if (Object.keys(found).length) return focusFirstProblem(form.current);
    if (await start((api) => api.registerProvider(toProviderDetails(draft)))) go("events");
  };
  return (
    <div className="narrow">
      <PageTitle>Who are you?</PageTitle>
      <p className="lead">Users see your name with every Event. You can change all of this later.</p>
      <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <ProviderFields draft={draft} problems={problems} change={(changes) => { setDraft({ ...draft, ...changes }); setProblems({}); }} />
        <Alert>{refusal}</Alert>
        <div className="actions start"><Button type="submit" busy={busy}>Finish</Button><Button look="plain" onClick={signOut}>Sign out</Button></div>
      </form>
    </div>
  );
}
