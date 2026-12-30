import { useEffect, useRef, useState } from "react";
import { DEMO_ADMIN } from "../data/demo-data.ts";
import { IS_DEMO } from "../data/index.ts";
import { useStore } from "../store.tsx";
import { Alert, Button, PageTitle, TextField } from "../ui.tsx";

export function SignInScreen() {
  const { run, signedIn } = useStore();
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
      else setChallenge((await api.signInAdmin({ email, password })).challenge);
    });
    setBusy(false);
    setRefusal(problem);
    if (adminName) signedIn(adminName);
  };
  return (
    <div className="sign-in">
      <PageTitle>{challenge ? "Enter your code" : "Sign in"}</PageTitle>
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
          <Button type="submit" busy={busy}>{challenge ? "Sign in" : "Next"}</Button>
          {challenge && <Button look="plain" onClick={() => { setChallenge(null); setCode(""); setRefusal(null); }}>Start again</Button>}
        </div>
      </form>
      {IS_DEMO && challenge && <p>In the demo, the code is always {DEMO_ADMIN.code}.</p>}
      {!challenge && <p className="hint">Only for employees of Tribeo. An Admin Login is set up by hand; you cannot register here.</p>}
    </div>
  );
}
