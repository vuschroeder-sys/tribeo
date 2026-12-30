import { useRef, useState } from "react";
import { EVENT_REASONS, MAX_TEXT, type ReportReason, USER_REASONS } from "../data/api.ts";
import { reasonName } from "../lists.ts";
import { to } from "../router.ts";
import { useAnswer, useStore } from "../store.tsx";
import { Alert, Button, focusFirstProblem, PageTitle, TextField, Tick, Waiting } from "../ui.tsx";

export function FileScreen({ kind, id }: { kind: "event" | "login"; id: string }) {
  const { answer: name, refusal: notFound } = useAnswer(`file ${kind} ${id}`, async (api) =>
    (kind === "event" ? (await api.getEvent({ eventId: id })).title : (({ email, firstName, providerName }) => email ?? firstName ?? providerName ?? "without an email")(await api.getLogin({ loginId: id }))));
  const { run, goAndTell } = useStore();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [description, setDescription] = useState("");
  const [inGoodFaith, setInGoodFaith] = useState(false);
  const [problems, setProblems] = useState<{ reason?: string; description?: string; faith?: string }>({});
  const [refusal, setRefusal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  if (!name) return <Waiting refusal={notFound} />;

  const submit = async () => {
    const length = description.trim().length;
    const found = {
      ...(!reason && { reason: "Pick a reason." }), ...(!inGoodFaith && { faith: "Please confirm this." }),
      ...((!length || length > MAX_TEXT) && { description: length ? "Please shorten it." : "Describe what you learned, and how." }),
    };
    setProblems(found);
    if (Object.keys(found).length || !reason) return focusFirstProblem(form.current);
    setBusy(true);
    let reportId = "";
    const refused = await run(async (api) => { ({ reportId } = await api.fileReport({ target: kind === "event" ? { eventId: id } : { loginId: id }, reason, description, inGoodFaith: true })); });
    setBusy(false);
    setRefusal(refused);
    if (!refused) goAndTell("The Report is filed and waits in the queue like any other.", "report", reportId);
  };
  return (
    <div className="narrow">
      <PageTitle back={{ href: to(kind, id), label: name }}>File a Report</PageTitle>
      <p className="lead">About {kind === "event" ? `the Event “${name}”` : `the Login ${name}`}. For anything you learn outside the app, such as a message to our contact address.</p>
      <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <fieldset className="field" aria-describedby={problems.reason && "reason-problem"}>
          <legend>Reason</legend>
          {(kind === "event" ? EVENT_REASONS : USER_REASONS).map((value) => (
            <label key={value} className="tick"><input type="radio" name="reason" checked={reason === value} aria-invalid={problems.reason ? true : undefined} onChange={() => { setReason(value); setProblems({ ...problems, reason: "" }); }} /><span>{reasonName[value]}</span></label>
          ))}
          {problems.reason && <p className="problem" id="reason-problem">{problems.reason}</p>}
        </fieldset>
        <TextField label="Description" rows={5} maxLetters={MAX_TEXT} hint="What happened, and how did you learn of it?" problem={problems.description} value={description} onText={(text) => { setDescription(text); setProblems({ ...problems, description: "" }); }} />
        <Tick label="I report this in good faith. To the best of my knowledge it is true." problem={problems.faith} value={inGoodFaith} onTick={(value) => { setInGoodFaith(value); setProblems({ ...problems, faith: "" }); }} />
        <Alert>{refusal}</Alert>
        <Button type="submit" busy={busy}>File the Report</Button>
      </form>
    </div>
  );
}
