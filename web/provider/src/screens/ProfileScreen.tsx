import { useRef, useState } from "react";
import { checkProvider, ProviderFields, providerDraftOf, type ProviderProblems, toProviderDetails } from "../ProviderFields.tsx";
import { acceptedIn, upcomingOf } from "../events.ts";
import { type Message, message, t } from "../i18n.ts";
import { useData, useStore } from "../store.tsx";
import { Alert, Button, Confirm, focusFirstProblem, PageTitle } from "../ui.tsx";

export function ProfileScreen() {
  const { provider, events } = useData();
  const { run, goAndTell, signOut } = useStore();
  const [draft, setDraft] = useState(() => providerDraftOf(provider));
  const [problems, setProblems] = useState<ProviderProblems>({});
  const [refusal, setRefusal] = useState<Message | null>(null);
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
    if (!problem) { goAndTell(message("profile.saved"), "profile"); window.scrollTo(0, 0); }
  };
  const upcoming = events.flatMap(upcomingOf);
  const remove = async () => {
    // Reading the data again afterwards is refused, since nobody is signed in any more.
    let isDone = false;
    const problem = await run(async (api) => { await api.deleteProvider({}); isDone = true; });
    if (!isDone) return problem;
    signOut();
    goAndTell(message("profile.deleted"), "");
    return null;
  };

  return (
    <>
      <PageTitle>{t("profile.title")}</PageTitle>
      <form ref={form} className="narrow" noValidate onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <ProviderFields draft={draft} problems={problems} change={(changes) => { setDraft({ ...draft, ...changes }); setProblems({}); }} />
        <p className="hint">{t("profile.addressHint")}</p>
        <Alert message={refusal} />
        <div className="actions start"><Button type="submit" busy={busy}>{t("profile.save")}</Button></div>
      </form>
      <section className="delete narrow">
        <h2>{t("profile.deleteTitle")}</h2>
        <p>{t("profile.deleteText")}</p>
        <Button look="line" onClick={() => setDeleting(true)}>{t("profile.delete")}</Button>
      </section>
      {deleting && (
        <Confirm title={t("profile.ask")} action={t("profile.forGood")} keep={t("profile.keep")} onConfirm={remove} onClose={() => setDeleting(false)}>
          <p>{!upcoming.length ? t("profile.noUpcoming") : t(acceptedIn(upcoming) ? "profile.cancelsAndTells" : "profile.cancels", { count: upcoming.length })} {t("profile.lost")}</p>
          <p>{t("event.forGood")}</p>
        </Confirm>
      )}
    </>
  );
}
