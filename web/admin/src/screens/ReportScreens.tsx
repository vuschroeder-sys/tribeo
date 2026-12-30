import { useRef, useState } from "react";
import { type EventAsReported, MAX_OUTCOME, type Report } from "../data/api.ts";
import { dayOf, shortDay, sixMonthsAfter, whenText } from "../dates.ts";
import { inLanguage } from "../letter.ts";
import { agesText, categoryName, count, languageName, openToName, placeOf, reasonName, sanctionName } from "../lists.ts";
import { to } from "../router.ts";
import { useAnswer, useStore } from "../store.tsx";
import { Alert, Button, focusFirstProblem, moment, PageTitle, Picture, PictureRules, ReportTable, targetName, TextField, Waiting } from "../ui.tsx";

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
  const { target, reporter, from } = report;
  const isEvent = target.kind === "event";
  return (
    <>
      <PageTitle back={{ href: to("reports"), label: "Reports" }}>{`Report about ${targetName(report)}`}</PageTitle>
      <dl className="facts">
        <dt>About</dt>
        <dd>
          {isEvent ? "The Event " : target.name ? "The User " : ""}
          {target.isDeleted ? <strong>{target.kind === "login" && !target.email ? "A Login that no longer exists" : targetName(report)}</strong> : <a href={isEvent ? to("event", target.eventId, reportId) : to("login", target.loginId, reportId)}>{targetName(report)}</a>}
          {target.kind === "login" && target.name && `, ${target.email}`}{target.isDeleted && (target.kind === "event" || target.email) && ". Deleted since."}
        </dd>
        <dt>Reason</dt><dd>{reasonName[report.reason]}</dd>
        {from && <><dt>Reported from</dt><dd>{from.kind === "pair" ? "A Pair Chat" : "The Event Chat"} of “{from.eventTitle}”, {moment(from.startsAt)}</dd></>}
        <dt>Filed</dt>
        <dd>
          {moment(report.filedAt)}, by {report.adminName ? `${report.adminName}, Admin` : reporter ? <a href={to("login", reporter.loginId, reportId)}>{reporter.firstName ?? reporter.email ?? "a Login"}</a> : "someone who has deleted the account since"}, in good faith
        </dd>
      </dl>

      {/* All an Admin has about what happened between people. */}
      <section>
        <h2>{report.adminName ? "What the Admin wrote" : "What the reporter wrote"}</h2>
        <blockquote className="account as-typed">{report.description}</blockquote>
        {!isEvent && <p className="hint">Chats are private and nobody at Tribeo can open them in the Admin Console, so your decision rests on {report.adminName ? "this text" : "what the reporter wrote"}.</p>}
        {report.reason === "harassment" && <p className="note">Tribeo does not judge harassment or disputes between people. {report.adminName ? "Whoever is affected" : "The reporter"} can block this person in the app. If someone is threatened, the police are the right place.</p>}
      </section>

      {report.eventAsReported && <AsReported report={report} event={report.eventAsReported} />}

      {report.others.length > 0 && <><h2>Other Reports about the same {isEvent ? "Event" : "User"}</h2><ReportTable caption="Other Reports" reports={report.others} /></>}
      {report.sanctions.length > 0 && (
        <><h2>Past sanctions</h2><ul className="plain">{report.sanctions.map((sanction) => <li key={sanction.statementId}>{moment(sanction.decidedAt)}: {sanctionName[sanction.kind]}{sanction.occurrenceStartsAt && `, ${shortDay(dayOf(sanction.occurrenceStartsAt))}`}. <a href={to("sanctions")}>Statement of Reasons</a></li>)}</ul></>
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

/** The Provider may change an Event after it was reported, so the Admin reads what the reporter saw. */
function AsReported({ report, event }: { report: Report; event: EventAsReported }) {
  const { target, filedAt, sanctions, eventHasChanged } = report;
  // A date an Admin deleted counts as a change too, and must not be blamed on the Provider.
  const byAdmin = sanctions.some(({ kind, decidedAt }) => kind === "occurrence" && decidedAt > filedAt);
  const places = new Set(event.dates.map(placeOf));
  const dates = event.dates.map((date) => <li key={date.startsAt + placeOf(date)}>{whenText(date.startsAt, date.endsAt)}{places.size > 1 && `, ${placeOf(date)}`}</li>);
  return (
    <section>
      <h2>The Event as it was reported</h2>
      {eventHasChanged && target.kind === "event" && (
        <p className="note">
          <strong>{byAdmin ? "This Event has changed since it was reported." : "The Provider has changed this Event since it was reported."}</strong>{" "}
          {byAdmin ? "An Admin deleted a date. The Provider may also have changed texts, the picture, dates or places." : "Texts, the picture, dates or places may differ."}{" "}
          <a href={to("event", target.eventId, report.reportId)}>See it as it is now</a>
        </p>
      )}
      {eventHasChanged === false && <p className="hint">The Event is still the same.</p>}
      <div className="with-picture">
        <dl className="facts">
          <dt>Title</dt><dd>{event.title}</dd>
          <dt>Category</dt><dd>{categoryName(event.category)}</dd>
          <dt>Description</dt><dd className="as-typed">{event.description}</dd>
          <dt>Who it is for</dt><dd>{event.whoIsItFor}</dd>
          <dt>Open to</dt><dd>{openToName[event.openToGender]}, {agesText(event)}</dd>
          <dt>Language</dt><dd>{languageName(event.language)}</dd>
          <dt>Price</dt><dd>{event.isFree ? "Free" : event.priceNote}</dd>
          {event.notes && <><dt>Good to know</dt><dd className="as-typed">{event.notes}</dd></>}
          {!event.image && <><dt>Picture</dt><dd>None</dd></>}
          {places.size === 1 && <><dt>Place</dt><dd>{[...places][0]}</dd></>}
          <dt>Dates</dt>
          <dd>
            {dates.length ? <ul>{dates.slice(0, 5)}</ul> : "None"}
            {dates.length > 5 && <details><summary>{count(dates.length - 5, "more date")}</summary><ul>{dates.slice(5)}</ul></details>}
          </dd>
        </dl>
        {event.image && <figure><Picture {...event.image} /><figcaption>The picture as it was reported. It is kept as long as this Report.</figcaption></figure>}
      </div>
      <PictureRules of="event" />
    </section>
  );
}

function Decision({ report }: { report: Report }) {
  const { run, goAndTell } = useStore();
  const { target, reportId, sanctions, filedAt } = report;
  const isHandled = target.isDeleted || sanctions.some(({ decidedAt }) => decidedAt > filedAt);
  const isPhotoGone = sanctions.some(({ kind, decidedAt }) => kind === "photo" && decidedAt > filedAt);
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
        <h3>1. {target.kind === "event" ? "If a rule was broken: delete" : "Only if one of these grounds applies: delete"}</h3>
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
            {isPhotoGone && <p>The photo was removed since.</p>}
            <p>A Login may only be deleted for criminal conduct, being under 18, a false identity, or a sexually explicit photo.</p>
            <div className="actions start"><a className="button danger" href={to("delete", "login", target.loginId, "", reportId)}>Delete the Login …</a></div>
            {!isPhotoGone && <p className="hint after">Is only the photo not allowed? <a href={to("login", target.loginId, reportId)}>Look at it</a> and remove it alone.</p>}
          </>
        )}
      </section>
      <section>
        <h3>2. In any case: close the Report</h3>
        <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); void resolve(); }}>
          <TextField label={report.filedByAdmin ? "Outcome, for the record" : "Tell the reporter the outcome, in one line"} maxLetters={MAX_OUTCOME} problem={problem} value={outcome} onText={(text) => { setOutcome(text); setProblem(undefined); }}
            hint={report.filedByAdmin ? "Nobody else is told." : `${report.reporter ? `Write in ${inLanguage[report.reporter.interfaceLanguage]}, the language the reporter uses Tribeo in. ` : ""}Do not name anyone, and do not say more about the other person than the reporter needs to know.`} />
          <Alert>{refusal}</Alert>
          <Button type="submit" busy={busy}>Resolve the Report</Button>
        </form>
        {report.others.some(({ resolvedAt }) => !resolvedAt) && <p className="hint after">{count(report.others.filter(({ resolvedAt }) => !resolvedAt).length, "other open Report")} about the same {target.kind === "event" ? "Event" : "User"} will stay open. Each one needs its own answer.</p>}
      </section>
    </div>
  );
}
