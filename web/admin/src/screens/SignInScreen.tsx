import { useEffect, useRef, useState } from "react";
import { DEMO_ADMIN } from "../data/demo-data.ts";
import { IS_DEMO } from "../data/index.ts";
import { useStore } from "../store.tsx";
import { Alert, Button, focusFirstProblem, PageTitle, TextField } from "../ui.tsx";

export function SignInScreen() {
  /** The address typed so far. Not a page of its own, so that signing in still leads back to where someone was. */
  const [forgotten, setForgotten] = useState<string | null>(null);
  return <div className="sign-in">{forgotten === null ? <SignInForm onForgotten={setForgotten} /> : <Forgotten typed={forgotten} onBack={() => setForgotten(null)} />}</div>;
}

function Forgotten({ typed, onBack }: { typed: string; onBack: () => void }) {
  const { run } = useStore();
  const [email, setEmail] = useState(typed);
  const [isSent, setIsSent] = useState(false);
  const [problem, setProblem] = useState<string | undefined>();
  const [refusal, setRefusal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const send = async () => {
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    setProblem(isEmail ? undefined : "Enter an email address such as name@example.com.");
    if (!isEmail) return focusFirstProblem(form.current);
    setBusy(true);
    const refused = await run((api) => api.requestPasswordReset({ email: email.trim() }));
    setBusy(false);
    setRefusal(refused);
    setIsSent(!refused);
  };
  return isSent ? (
    <>
      <PageTitle key="sent">Look into your email</PageTitle>
      <p>If <strong>{email.trim()}</strong> has a confirmed Login, you get an email with a link in a moment. The link works once and for one hour.</p>
      {IS_DEMO && <p>No email is sent in the demo.</p>}
      <p>Your new password ends every sign-in, also on other devices.</p>
      <div className="actions start"><Button onClick={onBack}>Back to the sign-in</Button><Button look="plain" onClick={() => setIsSent(false)}>Send it again</Button></div>
    </>
  ) : (
    <>
      <PageTitle key="email">New password</PageTitle>
      <p>We send you a link, and there you choose a new password.</p>
      <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); void send(); }}>
        <TextField label="Email" type="email" autoComplete="username" problem={problem} value={email} onText={(text) => { setEmail(text); setProblem(undefined); }} />
        <Alert>{refusal}</Alert>
        <div className="actions start"><Button type="submit" busy={busy}>Send me the link</Button><Button look="plain" onClick={onBack}>Back to the sign-in</Button></div>
      </form>
    </>
  );
}

function SignInForm({ onForgotten }: { onForgotten: (email: string) => void }) {
  const { run, signedIn, hasEnded } = useStore();
  const [email, setEmail] = useState(IS_DEMO ? DEMO_ADMIN.email : "");
  const [password, setPassword] = useState(IS_DEMO ? DEMO_ADMIN.password : "");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [refusal, setRefusal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (challenge) form.current?.querySelector("input")?.focus(); }, [challenge]);

  const submit = async () => {
    setBusy(true);
    let adminName: string | null = null;
    const problem = await run(async (api) => {
      if (challenge) ({ adminName } = await api.confirmSecondFactor({ challenge, code: code.replace(/\s/g, "") }));
      else {
        const answer = await api.signInAdmin({ email, password });
        if ("challenge" in answer) setChallenge(answer.challenge);
        else ({ adminName } = answer);
      }
    });
    setBusy(false);
    setRefusal(problem);
    if (adminName) signedIn(adminName);
  };
  return (
    <>
      <PageTitle>{challenge ? "Enter your code" : "Sign in"}</PageTitle>
      {hasEnded && !challenge && <p className="note">Your sign-in has ended. Sign in again to go back to the page you were on.</p>}
      <form ref={form} key={challenge} noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        {challenge ? (
          <TextField label="Code from your authenticator app" hint="Six digits. A new code appears every 30 seconds." inputMode="numeric" autoComplete="one-time-code" maxLength={7} className="code" value={code} onText={setCode} />
        ) : (
          <>
            <TextField label="Email" type="email" autoComplete="username" value={email} onText={setEmail} />
            <TextField label="Password" type="password" autoComplete="current-password" value={password} onText={setPassword} />
          </>
        )}
        <Alert>{refusal}</Alert>
        <div className="actions start">
          <Button type="submit" busy={busy}>{challenge || !IS_DEMO ? "Sign in" : "Next"}</Button>
          {!challenge && <Button look="plain" onClick={() => onForgotten(email)}>Forgotten your password?</Button>}
          {challenge && <Button look="plain" onClick={() => { setChallenge(null); setCode(""); setRefusal(null); }}>Start again</Button>}
        </div>
      </form>
      {IS_DEMO && challenge && <p>In the demo, the code is always {DEMO_ADMIN.code}.</p>}
      {!challenge && <p className="hint">Only for employees of Tribeo. An Admin Login is set up by hand; you cannot register here.</p>}
    </>
  );
}
