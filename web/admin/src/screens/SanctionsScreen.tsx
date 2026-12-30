import { dayOf, shortDay } from "../dates.ts";
import { sanctionName } from "../lists.ts";
import { useAnswer } from "../store.tsx";
import { moment, PageTitle, StatementText, Waiting } from "../ui.tsx";

export function SanctionsScreen() {
  const { answer, refusal } = useAnswer("sanctions", (api) => api.getSanctions({}));
  if (!answer) return <Waiting refusal={refusal} />;
  return (
    <>
      <PageTitle>Sanctions</PageTitle>
      <p className="lead">Everything an Admin deleted or removed, with its Statement of Reasons, newest first. Nothing here can be changed or undone.</p>
      {answer.sanctions.map((sanction) => (
        <article key={sanction.statementId} className="sanction">
          <h2>{sanctionName[sanction.kind]}: {sanction.target ?? "email not known"}</h2>
          <p>{moment(sanction.decidedAt)}, decided by {sanction.decidedBy}{sanction.keptUntil && `. Kept until ${shortDay(dayOf(sanction.keptUntil))}, then deleted with the email address.`}</p>
          <details>
            <summary>Statement of Reasons</summary>
            <StatementText {...sanction} what={sanction.kind === "login" ? "The Login with everything in it." : sanction.kind === "photo" ? "Only the photo. The account stayed." : sanction.kind === "event" ? "The whole Event." : `Only the date ${moment(sanction.occurrenceStartsAt!)}.`} />
          </details>
        </article>
      ))}
    </>
  );
}
