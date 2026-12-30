import { useRef, useState } from "react";
import type { Report } from "../data/api.ts";
import { sixMonthsAfter } from "../data/demo-data.ts";
import { dayOf, shortDay } from "../dates.ts";
import { count, reasonName } from "../lists.ts";
import { to } from "../router.ts";
import { useAnswer, useStore } from "../store.tsx";
import { Alert, Button, focusFirstProblem, moment, PageTitle, ReportTable, targetName, TextField, Waiting } from "../ui.tsx";

export function ReportsScreen() {
  const { answer, refusal } = useAnswer("reports", (api) => api.getReports({}));
  if (!answer) return <Waiting refusal={refusal} />;
  return (
    <>
      <PageTitle>Reports</PageTitle>
      <p className="lead">Nothing happens to anyone until you decide. To file a Report yourself, open the <a href={to("events")}>Event</a> or <a href={to("search")}>find the Login</a> it is about.</p>
      <h2>Open, oldest first ({answer.open.length})</h2>
      {answer.open.length ? <ReportTable caption="Open Reports" reports={answer.open} /> : <p>There are no open Reports.</p>}
      <h2>Resolved</h2>
      <p className="hint">Deleted six months after they were resolved.</p>
      {answer.resolved.length ? <ReportTable caption="Resolved Reports" reports={answer.resolved} /> : <p>None.</p>}
    </>
  );
}

export function ReportScreen({ reportId }: { reportId: string }) {
  const { answer: report, refusal } = useAnswer(`report ${reportId}`, (api) => api.getReport({ reportId }));
  if (!report) return <Waiting refusal={refusal} />;
  const { target, reporter, chat } = report;
  const isEvent = target.kind === "event";
  return (
    <>
      <PageTitle back={{ href: to("reports"), label: "Reports" }}>{`Report about ${targetName(report)}`}</PageTitle>
      <dl className="facts">
        <dt>About</dt>
        <dd>
          {isEvent ? "The Event " : "The User "}
          {target.isDeleted ? <strong>{targetName(report)}</strong> : <a href={isEvent ? to("event", target.eventId, reportId) : to("login", target.loginId, reportId)}>{targetName(report)}</a>}
          {!isEvent && `, ${target.email}`}{target.isDeleted && ". Deleted since."}
        </dd>
        <dt>Reason</dt><dd>{reasonName[report.reason]}</dd>
        <dt>Description</dt><dd className="as-typed">{report.description}</dd>
        <dt>Filed</dt>
        <dd>
          {moment(report.filedAt)}, by {report.adminName ? `${report.adminName}, Admin` : reporter ? <a href={to("login", reporter.loginId, reportId)}>{reporter.firstName ?? reporter.email}</a> : "someone who has deleted the account since"}, in good faith
        </dd>
      </dl>

      {chat && (
        <section>
          <h2>The {chat.kind === "pair" ? "Pair Chat" : "Event Chat"} this Report names</h2>
          <p className="hint">“{chat.eventTitle}”, {moment(chat.startsAt)}. Copy kept with this Report, as the chat was on {moment(report.filedAt)}.</p>
          {/* Focusable, because it scrolls. */}
          <div className="chat" role="region" aria-label="Chat" tabIndex={0}>
            <ol>
              {chat.messages.map((message, index) => (
                <li key={index} className={message.isReported ? "reported" : ""}>
                  <p className="from"><strong>{message.from}</strong>{message.isReported && " (reported)"} · {moment(message.sentAt)}</p>
                  <p className="as-typed">{message.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {report.others.length > 0 && <><h2>Other Reports about the same {isEvent ? "Event" : "User"}</h2><ReportTable caption="Other Reports" reports={report.others} /></>}
      {report.sanctions.length > 0 && (
        <><h2>Past sanctions</h2><ul className="plain">{report.sanctions.map((sanction) => <li key={sanction.statementId}>{moment(sanction.decidedAt)}: {sanction.kind === "login" ? "Login deleted" : sanction.kind === "event" ? "Event deleted" : `date ${shortDay(dayOf(sanction.occurrenceStartsAt!))} deleted`}. <a href={to("sanctions")}>Statement of Reasons</a></li>)}</ul></>
      )}

      <h2>Decision</h2>
      {report.resolvedAt
        ? (
          <dl className="facts">
            <dt>Resolved</dt><dd>{moment(report.resolvedAt)}, by {report.resolvedBy}</dd>
            <dt>{report.filedByAdmin ? "Outcome" : "The reporter was told"}</dt><dd>{report.outcome}</dd>
            <dt>Kept until</dt><dd>{shortDay(dayOf(sixMonthsAfter(report.resolvedAt)))}</dd>
          </dl>
        ) : <Decision report={report} />}
    </>
  );
}

const MAX_OUTCOME = 200;

function Decision({ report }: { report: Report }) {
  const { run, goAndTell } = useStore();
  const { target, reportId, sanctions, filedAt } = report;
  const isHandled = target.isDeleted || sanctions.some(({ decidedAt }) => decidedAt > filedAt);
  const [outcome, setOutcome] = useState("");
  const [problem, setProblem] = useState<string | undefined>();
  const [refusal, setRefusal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const resolve = async () => {
    const found = !outcome.trim() ? "Write one line, also when you found nothing." : outcome.trim().length > MAX_OUTCOME ? "Please shorten it." : undefined;
    setProblem(found);
    if (found) return focusFirstProblem(form.current);
    setBusy(true);
    const refused = await run((api) => api.resolveReport({ reportId, outcome }));
    setBusy(false);
    setRefusal(refused);
    if (!refused) goAndTell("The Report is resolved.", "reports");
  };
  return (
    <div className="decision">
      <section>
        <h3>1. If a rule was broken: delete</h3>
        {target.isDeleted ? <p>This is already deleted.</p> : target.kind === "event" ? (
          <>
            {isHandled && <p>One date of it was deleted since.</p>}
            <p>The Provider sees your Statement of Reasons in the Provider Dashboard.</p>
            <div className="actions start">
              <a className="button danger" href={to("delete", "event", target.eventId, "", reportId)}>Delete the Event …</a>
              <a className="button line" href={to("event", target.eventId, reportId)}>Only one date …</a>
            </div>
          </>
        ) : (
          <>
            <p>Only for criminal conduct. It is the one sanction there is against a person: no warning, no suspension.</p>
            <div className="actions start"><a className="button danger" href={to("delete", "login", target.loginId, "", reportId)}>Delete the Login …</a></div>
          </>
        )}
      </section>
      <section>
        <h3>2. In any case: close the Report</h3>
        <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); void resolve(); }}>
          <TextField label={report.filedByAdmin ? "Outcome, for the record" : "Tell the reporter the outcome, in one line"} maxLetters={MAX_OUTCOME} problem={problem} value={outcome} onText={(text) => { setOutcome(text); setProblem(undefined); }}
            hint={report.filedByAdmin ? "Nobody else is told." : "Do not name anyone, and do not say more about the other person than the reporter needs to know."} />
          <Alert>{refusal}</Alert>
          <Button type="submit" busy={busy}>Resolve the Report</Button>
        </form>
        {report.others.some(({ resolvedAt }) => !resolvedAt) && <p className="hint after">{count(report.others.filter(({ resolvedAt }) => !resolvedAt).length, "other open Report")} about the same {target.kind === "event" ? "Event" : "User"} will stay open. Each one needs its own answer.</p>}
      </section>
    </div>
  );
}
