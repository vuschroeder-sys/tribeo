import { useState } from "react";
import type { LoginLine } from "../data/api.ts";
import { go, to } from "../router.ts";
import { useAnswer } from "../store.tsx";
import { Alert, Button, PageTitle, Table, TextField } from "../ui.tsx";
import { EventTable } from "./EventScreens.tsx";

export function SearchScreen({ text }: { text: string }) {
  const [typed, setTyped] = useState(text);
  const [problem, setProblem] = useState<string | undefined>();
  const search = () => {
    const isShort = typed.trim().length < 2;
    setProblem(isShort ? "Enter at least two letters." : undefined);
    if (!isShort) go("search", typed.trim());
  };
  return (
    <>
      <PageTitle>Search</PageTitle>
      <form className="search" role="search" onSubmit={(event) => { event.preventDefault(); search(); }}>
        <TextField label="Email, first name or title of an Event" type="search" maxLength={100} problem={problem} value={typed} onText={setTyped} />
        <Button type="submit">Search</Button>
      </form>
      {text && <Found text={text} />}
    </>
  );
}

function Found({ text }: { text: string }) {
  const { answer, refusal } = useAnswer(`find ${text}`, (api) => api.find({ text }));
  if (!answer) return refusal ? <Alert>{refusal}</Alert> : <p role="status">Loading …</p>;
  return (
    <>
      <p className="hint after">At most 50 of each are shown. If something is missing, type more of it.</p>
      <h2>Logins ({answer.logins.length})</h2>
      {answer.logins.length ? <LoginTable logins={answer.logins} /> : <p>No Login has this email or first name.</p>}
      <h2>Events ({answer.events.length})</h2>
      {answer.events.length ? <EventTable caption="Events found" events={answer.events} /> : <p>No Event has this title.</p>}
    </>
  );
}

const LoginTable = ({ logins }: { logins: LoginLine[] }) => (
  <Table caption="Logins found" heads={["Email", "First name", "Provider"]} rows={logins.map(({ loginId, email, firstName, providerName }) => ({
    key: loginId, cells: [<a href={to("login", loginId)}>{email ?? firstName ?? providerName ?? "Login without an email"}</a>, firstName ?? "–", providerName ?? "–"],
  }))} />
);
