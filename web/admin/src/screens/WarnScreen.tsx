import { useRef, useState } from "react";
import { MAX_TEXT } from "../data/api.ts";
import { to } from "../router.ts";
import { useAnswer, useStore } from "../store.tsx";
import { Button, Confirm, focusFirstProblem, PageTitle, targetName, TextField, Waiting, WarningList } from "../ui.tsx";

export function WarnScreen({ reportId }: { reportId: string }) {
  const { answer: report, refusal } = useAnswer(`report ${reportId}`, (api) => api.getReport({ reportId }));
  const { run, goAndTell } = useStore();
  const [conduct, setConduct] = useState("");
  const [problem, setProblem] = useState<string | undefined>();
  const [asking, setAsking] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  if (!report) return <Waiting refusal={refusal} />;
  const { target } = report;
  if (target.kind !== "login" || target.isDeleted || report.reason !== "harassment" || report.resolvedAt) return <Waiting refusal="A Warning needs an open Report of harassment about a Login that still exists." />;

  if (report.warnings.some((warning) => warning.reportId === reportId) && !asking) return <Waiting refusal="A Warning was already sent for this Report." />;

  const check = () => {
    const found = !conduct.trim() ? "Say what the person did." : conduct.trim().length > MAX_TEXT ? "Please shorten it." : undefined;
    setProblem(found);
    if (found) focusFirstProblem(form.current);
    else setAsking(true);
  };
  const warn = async () => {
    const refused = await run((api) => api.warnLogin({ reportId, conduct }));
    if (!refused) goAndTell(`The Warning to ${target.email} is sent. The Report is still open: close it below.`, "report", reportId);
    return refused;
  };
  return (
    <>
      <PageTitle back={{ href: to("report", reportId), label: "Back to the Report" }}>Write a Warning</PageTitle>
      <p className="lead">To <strong>{targetName(report)}</strong>, {target.email}. A Warning restricts nothing. If the harassment continues and is reported again, you may delete the Login.</p>
      {report.warnings.length > 0 && <><h2>Earlier Warnings</h2><WarningList warnings={report.warnings} /></>}
      <div className="two">
        <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); check(); }}>
          <h2>Warning</h2>
          {report.from?.kind === "pair" && <p className="note"><strong>Only one person can have reported this,</strong> because it comes from a Pair Chat. Do not mention a Report or anything that only that person can know.</p>}
          <TextField label="What did the person do?" rows={7} maxLetters={MAX_TEXT} hint="Name the conduct, where and when. The person reads your words exactly as you write them, so never name who reported it." problem={problem} value={conduct} onText={(text) => { setConduct(text); setProblem(undefined); }} />
          <Button type="submit">Send the Warning …</Button>
        </form>
        <aside aria-label="Preview of the Warning">
          <h2>What the person reads</h2>
          <p className="hint">Sent by email to {target.email}. Tribeo adds the second part itself.</p>
          <div className="letter">
            <dl className="facts">
              <dt>What you did</dt><dd className="as-typed">{conduct || "…"}</dd>
              <dt>What happens if it continues</dt><dd>Please stop. If it happens again, we will delete your Login with everything that belongs to it. Nothing is restricted for now.</dd>
            </dl>
          </div>
        </aside>
      </div>
      {asking && (
        <Confirm title="Send this Warning?" action="Send the Warning" onConfirm={warn} onClose={() => setAsking(false)}>
          <p>It goes to {target.email} at once and cannot be taken back.</p>
        </Confirm>
      )}
    </>
  );
}
