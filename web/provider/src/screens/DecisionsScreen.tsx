import { dayOf, shortDay, timeOf } from "../dates.ts";
import { useData } from "../store.tsx";
import { PageTitle } from "../ui.tsx";

export function DecisionsScreen() {
  const { statements } = useData();
  return (
    <>
      <PageTitle>Decisions by Tribeo</PageTitle>
      <p className="lead">When Tribeo deletes one of your Events or a single date, you find the Statement of Reasons here.</p>
      {statements.length === 0 && <p>There are none. All your Events are as you published them.</p>}
      {statements.map((statement) => (
        <article key={statement.statementId} className="statement">
          <h2>{statement.eventTitle}</h2>
          <dl className="facts">
            <dt>What was deleted</dt><dd>{statement.occurrenceStartsAt ? `Only the date ${shortDay(dayOf(statement.occurrenceStartsAt))}, ${timeOf(statement.occurrenceStartsAt)}. The other dates stay.` : "The whole Event."} Users who had accepted were told that it is cancelled.</dd>
            <dt>What we found</dt><dd className="as-typed">{statement.facts}</dd>
            <dt>Which rule it broke</dt><dd className="as-typed">{statement.ruleBroken}</dd>
            <dt>Who decided</dt><dd>A person at Tribeo, on {shortDay(dayOf(statement.decidedAt))}. No program decided this.</dd>
            <dt>If you disagree</dt><dd className="as-typed">{statement.howToContest}</dd>
          </dl>
        </article>
      ))}
    </>
  );
}
