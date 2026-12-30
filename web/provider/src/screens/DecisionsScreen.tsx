import { dayOf, shortDay, timeOf } from "../dates.ts";
import { t } from "../i18n.ts";
import { useData } from "../store.tsx";
import { PageTitle } from "../ui.tsx";

export function DecisionsScreen() {
  const { statements } = useData();
  return (
    <>
      <PageTitle>{t("decisions.title")}</PageTitle>
      <p className="lead">{t("decisions.lead")}</p>
      {statements.length === 0 && <p>{t("decisions.none")}</p>}
      {statements.map((statement) => (
        <article key={statement.statementId} className="statement">
          <h2>{statement.eventTitle}</h2>
          <dl className="facts">
            <dt>{t("decisions.what")}</dt><dd>{statement.occurrenceStartsAt ? t("decisions.oneDate", { when: t("date.dayAndTime", { day: shortDay(dayOf(statement.occurrenceStartsAt)), time: timeOf(statement.occurrenceStartsAt) }) }) : t("decisions.wholeEvent")}</dd>
            <dt>{t("decisions.found")}</dt><dd className="as-typed">{statement.facts}</dd>
            <dt>{t("decisions.rule")}</dt><dd className="as-typed">{statement.ruleBroken}</dd>
            <dt>{t("decisions.who")}</dt><dd>{t("decisions.person", { day: shortDay(dayOf(statement.decidedAt)) })}</dd>
            <dt>{t("decisions.disagree")}</dt><dd className="as-typed">{statement.howToContest}</dd>
          </dl>
        </article>
      ))}
    </>
  );
}
