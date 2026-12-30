import { type ReactNode, useRef, useState } from "react";
import { checkProvider, isEmail, ProviderFields, providerDraftOf, type ProviderProblems, toProviderDetails } from "../ProviderFields.tsx";
import { DEMO_LOGIN, NEW_PROVIDER_LOGIN } from "../data/demo-data.ts";
import { ApiError } from "../data/api.ts";
import { api, IS_DEMO } from "../data/index.ts";
import { language, type Message, message, refusalFor, t } from "../i18n.ts";
import { go, to, useRoute } from "../router.ts";
import { useStore } from "../store.tsx";
import { Alert, Button, focusFirstProblem, PageTitle, Rich, TextField } from "../ui.tsx";
import { Drawings } from "./EventsScreen.tsx";

export function WelcomeScreen() {
  const [page] = useRoute();
  return (
    <div className="welcome">
      <div className="welcome-side">
        <p className="logo">Tribeo <span>{t("site.forProviders")}</span></p>
        <p className="promise-line">{t("welcome.promise")}</p>
        <Drawings />
      </div>
      <div className="welcome-form">{page === "register" ? <Register /> : <SignIn />}</div>
    </div>
  );
}

/** Runs one command at a time and keeps its refusal. */
function useCommand() {
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Message | null>(null);
  const start = async (command: () => Promise<Message | null>) => {
    setBusy(true);
    const problem = await command();
    setBusy(false);
    setRefusal(problem);
    return problem === null;
  };
  return { busy, refusal, start };
}

function SignIn() {
  /** The address typed so far. Not a page of its own, so that signing in still leads back to where someone was. */
  const [forgotten, setForgotten] = useState<string | null>(null);
  return forgotten === null ? <SignInForm onForgotten={setForgotten} /> : <Forgotten typed={forgotten} onBack={() => setForgotten(null)} />;
}

function Forgotten({ typed, onBack }: { typed: string; onBack: () => void }) {
  const [email, setEmail] = useState(typed);
  const [isSent, setIsSent] = useState(false);
  const [problem, setProblem] = useState<Message | undefined>();
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const refuse = (text: Message) => { setProblem(text); focusFirstProblem(form.current); };
  const send = async () => {
    if (!isEmail(email)) return refuse(message("problem.email"));
    setProblem(undefined);
    setBusy(true);
    try { await api.requestPasswordReset({ email: email.trim() }); setIsSent(true); } catch (error) { refuse(refusalFor(error instanceof ApiError ? error.reason : "internal")); }
    setBusy(false);
  };
  const back = <Button look="plain" className="inline" onClick={onBack} />;
  return isSent ? (
    <>
      <PageTitle key="sent">{t("welcome.sentTitle")}</PageTitle>
      <p><Rich text="welcome.forgottenSent" values={{ email: email.trim() }} parts={{ strong: <strong /> }} /></p>
      {IS_DEMO && <p>{t("welcome.forgottenDemo")}</p>}
      <p><Rich text="welcome.forgottenThen" parts={{ signIn: back }} /></p>
      <p><Rich text="welcome.forgottenNothing" parts={{ again: <Button look="plain" className="inline" onClick={() => setIsSent(false)} /> }} /></p>
      <p><Rich text="welcome.forgottenUnconfirmed" parts={{ register: <a href={to("register")} /> }} /></p>
    </>
  ) : (
    <>
      <PageTitle key="email">{t("welcome.forgottenTitle")}</PageTitle>
      <p>{t("welcome.forgottenLead")}</p>
      <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); void send(); }}>
        <TextField label={t("welcome.email")} type="email" autoComplete="username" problem={problem} value={email} onText={(text) => { setEmail(text); setProblem(undefined); }} />
        <div className="actions start"><Button type="submit" busy={busy}>{t("welcome.sendLink")}</Button></div>
      </form>
      <p><Rich text="welcome.remembered" parts={{ signIn: back }} /></p>
    </>
  );
}

function SignInForm({ onForgotten }: { onForgotten: (email: string) => void }) {
  const { busy, refusal, start } = useCommand();
  const { hasEnded, signIn } = useStore();
  const [email, setEmail] = useState(IS_DEMO ? DEMO_LOGIN.email : "");
  const [password, setPassword] = useState(IS_DEMO ? DEMO_LOGIN.password : "");
  return (
    <>
      <PageTitle>{t("welcome.signIn")}</PageTitle>
      {hasEnded && <p>{t("welcome.ended")}</p>}
      <form noValidate onSubmit={(event) => { event.preventDefault(); void start(() => signIn({ email, password })); }}>
        <TextField label={t("welcome.email")} type="email" autoComplete="username" value={email} onText={setEmail} />
        <TextField label={t("welcome.password")} type="password" autoComplete="current-password" value={password} onText={setPassword} />
        <Alert message={refusal} />
        <div className="actions start"><Button type="submit" busy={busy}>{t("welcome.signIn")}</Button></div>
      </form>
      <p><Button look="plain" className="inline" onClick={() => onForgotten(email)}>{t("welcome.forgotten")}</Button></p>
      {IS_DEMO && <p><Rich text="welcome.demoHint" parts={{ new: <Button look="plain" className="inline" onClick={() => void start(() => signIn(NEW_PROVIDER_LOGIN))} /> }} /></p>}
      <p><Rich text="welcome.newHere" parts={{ register: <a href={to("register")} /> }} /></p>
    </>
  );
}

function Register() {
  const [step, setStep] = useState<"email" | "sent" | "password">("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<Message | undefined>();
  const [busy, setBusy] = useState(false);
  const { signIn } = useStore();
  const form = useRef<HTMLFormElement>(null);

  const refuse = (text: Message) => { setProblem(text); focusFirstProblem(form.current); };
  const sendLink = async () => {
    if (!isEmail(email)) return refuse(message("problem.email"));
    setProblem(undefined);
    setBusy(true);
    try { await api.registerLogin({ email, interfaceLanguage: language() }); } catch (error) {
      setBusy(false);
      return refuse(refusalFor(error instanceof ApiError ? error.reason : "internal"));
    }
    setBusy(false);
    setStep("sent");
  };
  const choosePassword = async () => {
    if (password.length < 8) return refuse(message("problem.password"));
    setBusy(true);
    // The real link carries the token.
    const refusal = await signIn({ email, password }, (open) => open.confirmEmail({ token: "demo", password }));
    setBusy(false);
    if (refusal) return refuse(refusal);
    go("");
  };

  const back: ReactNode = <p><Rich text="welcome.already" parts={{ signIn: <a href={to("")} /> }} /></p>;
  if (step === "sent") {
    return (
      <>
        <PageTitle key="sent">{t("welcome.sentTitle")}</PageTitle>
        <p><Rich text="welcome.sent" values={{ email: email.trim() }} parts={{ strong: <strong /> }} /></p>
        {!IS_DEMO && <p><Rich text="welcome.thenSignIn" parts={{ signIn: <a href={to("")} /> }} /></p>}
        {IS_DEMO && <p><Rich text="welcome.demoLink" parts={{ open: <Button look="plain" className="inline" onClick={() => setStep("password")} /> }} /></p>}
        <p><Rich text="welcome.nothingArrived" parts={{ again: <Button look="plain" className="inline" onClick={() => setStep("email")} /> }} /></p>
      </>
    );
  }
  return step === "email" ? (
    <>
      <PageTitle key="email">{t("welcome.registerTitle")}</PageTitle>
      <p>{t("welcome.registerLead")}</p>
      <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); void sendLink(); }}>
        <TextField label={t("welcome.email")} type="email" autoComplete="email" problem={problem} value={email} onText={(text) => { setEmail(text); setProblem(undefined); }} />
        <div className="actions start"><Button type="submit" busy={busy}>{t("welcome.sendLink")}</Button></div>
      </form>
      {back}
    </>
  ) : (
    <>
      <PageTitle key="password">{t("welcome.passwordTitle")}</PageTitle>
      <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); void choosePassword(); }}>
        <TextField label={t("welcome.password")} type="password" autoComplete="new-password" hint={t("welcome.passwordHint")} problem={problem} value={password} onText={(text) => { setPassword(text); setProblem(undefined); }} />
        <div className="actions start"><Button type="submit" busy={busy}>{t("welcome.continue")}</Button></div>
      </form>
      {back}
    </>
  );
}

/** Adds the Provider account to a Login that has none. */
export function NewProviderScreen() {
  const { busy, refusal, start } = useCommand();
  const { signOut, run } = useStore();
  const [draft, setDraft] = useState(() => providerDraftOf());
  const [problems, setProblems] = useState<ProviderProblems>({});
  const form = useRef<HTMLFormElement>(null);
  const submit = async () => {
    const found = checkProvider(draft);
    setProblems(found);
    if (Object.keys(found).length) return focusFirstProblem(form.current);
    if (await start(() => run((open) => open.registerProvider(toProviderDetails(draft))))) go("events");
  };
  return (
    <div className="narrow">
      <PageTitle>{t("welcome.whoTitle")}</PageTitle>
      <p className="lead">{t("welcome.whoLead")}</p>
      <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <ProviderFields draft={draft} problems={problems} change={(changes) => { setDraft({ ...draft, ...changes }); setProblems({}); }} />
        <Alert message={refusal} />
        <div className="actions start"><Button type="submit" busy={busy}>{t("welcome.finish")}</Button><Button look="plain" onClick={signOut}>{t("site.signOut")}</Button></div>
      </form>
    </div>
  );
}
