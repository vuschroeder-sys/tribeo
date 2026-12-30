import { useRef, useState } from "react";
import { checkProvider, ProviderFields, providerDraftOf, type ProviderProblems, toProviderDetails } from "../ProviderFields.tsx";
import { acceptedIn, upcomingOf } from "../events.ts";
import { count } from "../lists.ts";
import { useData, useStore } from "../store.tsx";
import { Alert, Button, Confirm, focusFirstProblem, PageTitle } from "../ui.tsx";

export function ProfileScreen() {
  const { provider, events } = useData();
  const { run, goAndTell, signOut } = useStore();
  const [draft, setDraft] = useState(() => providerDraftOf(provider));
  const [problems, setProblems] = useState<ProviderProblems>({});
  const [refusal, setRefusal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const save = async () => {
    const found = checkProvider(draft);
    setProblems(found);
    if (Object.keys(found).length) return focusFirstProblem(form.current);
    setBusy(true);
    const problem = await run((api) => api.updateProvider(toProviderDetails(draft)));
    setBusy(false);
    setRefusal(problem);
    if (!problem) { goAndTell("Your profile is saved.", "profile"); window.scrollTo(0, 0); }
  };
  const upcoming = events.flatMap(upcomingOf);
  const remove = async () => {
    // Reading the data again afterwards is refused, since nobody is signed in any more.
    let isDone = false;
    const problem = await run(async (api) => { await api.deleteProvider({}); isDone = true; });
    if (!isDone) return problem;
    signOut();
    goAndTell("Your Provider account is deleted.", "");
    return null;
  };

  return (
    <>
      <PageTitle>Profile</PageTitle>
      <form ref={form} className="narrow" noValidate onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <ProviderFields draft={draft} problems={problems} change={(changes) => { setDraft({ ...draft, ...changes }); setProblems({}); }} />
        <p className="hint">A new address here does not move Events you have already published.</p>
        <Alert>{refusal}</Alert>
        <div className="actions start"><Button type="submit" busy={busy}>Save</Button></div>
      </form>
      <section className="delete narrow">
        <h2>Delete the account</h2>
        <p>Your profile, your Events and your Provider Rating disappear. If you also use the Tribeo app, your User account there stays. If not, your Login is deleted too.</p>
        <Button look="line" onClick={() => setDeleting(true)}>Delete Provider account</Button>
      </section>
      {deleting && (
        <Confirm title="Delete your Provider account?" action="Delete for good" keep="Keep my account" onConfirm={remove} onClose={() => setDeleting(false)}>
          <p>{upcoming.length ? `${count(upcoming.length, "upcoming date")} will be cancelled${acceptedIn(upcoming) ? ", and everyone who accepted is told" : ""}.` : "You have no upcoming Events."} Your rating and your likes are lost, also if you register again.</p>
          <p>You cannot undo this.</p>
        </Confirm>
      )}
    </>
  );
}
