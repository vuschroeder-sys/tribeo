import { useState } from "react";
import { type EventLine } from "../data/api.ts";
import { dayOf, shortDay, whenText } from "../dates.ts";
import { agesText, categoryName, languageName, openToName, placeOf } from "../lists.ts";
import { to } from "../router.ts";
import { useAnswer, useStore } from "../store.tsx";
import { Alert, Button, moment, PageTitle, Picture, PictureRules, ReportTable, Table, Waiting } from "../ui.tsx";

export function EventTable({ caption, events }: { caption: string; events: EventLine[] }) {
  return (
    <Table caption={caption} heads={["Event", "Provider", "Published", "Next date", "Open Reports"]} rows={events.map((event) => ({
      key: event.eventId,
      cells: [
        <><a href={to("event", event.eventId)}>{event.title}</a> <span className="kind">{categoryName(event.category)}</span></>, event.providerName, moment(event.publishedAt),
        event.nextStartsAt ? moment(event.nextStartsAt) : "None left", event.openReports ? <strong>{event.openReports}</strong> : "0",
      ],
    }))} />
  );
}

export function EventsScreen() {
  const { answer, refusal } = useAnswer("events", (api) => api.getEvents({}));
  const { run } = useStore();
  const [more, setMore] = useState<{ events: EventLine[]; nextCursor: string | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!answer) return <Waiting refusal={refusal} />;
  const nextCursor = more ? more.nextCursor : answer.nextCursor;
  const showMore = async (after: string) => {
    setBusy(true);
    setProblem(await run(async (api) => {
      const next = await api.getEvents({ after });
      setMore({ events: [...(more?.events ?? []), ...next.events], nextCursor: next.nextCursor });
    }));
    setBusy(false);
  };
  return (
    <>
      <PageTitle>Events</PageTitle>
      <p className="lead">Newest first. An Event needs a real service or programme, a fixed time and a fixed place. Look out for those that have none.</p>
      <EventTable caption="All Events, newest first" events={[...answer.events, ...(more?.events ?? [])]} />
      <Alert>{problem}</Alert>
      {nextCursor && <div className="actions start"><Button look="line" busy={busy} onClick={() => void showMore(nextCursor)}>Show more Events</Button></div>}
    </>
  );
}

export function EventScreen({ eventId, fromReport }: { eventId: string; fromReport: string | undefined }) {
  const { answer: event, refusal } = useAnswer(`event ${eventId}`, (api) => api.getEvent({ eventId }));
  if (!event) return <Waiting refusal={refusal} />;
  const isOpen = (occurrence: (typeof event.occurrences)[number]) => !occurrence.isCancelled && new Date(occurrence.endsAt) > new Date();
  const report = fromReport ?? "";
  return (
    <>
      <PageTitle back={fromReport ? { href: to("report", fromReport), label: "Back to the Report" } : { href: to("events"), label: "Events" }}>{event.title}</PageTitle>
      <div className="with-picture">
        <dl className="facts">
          <dt>Provider</dt><dd><a href={to("login", event.provider.loginId)}>{event.provider.name}</a></dd>
          <dt>Published</dt><dd>{moment(event.publishedAt)}</dd>
          <dt>Category</dt><dd>{categoryName(event.category)}</dd>
          <dt>Description</dt><dd className="as-typed">{event.description}</dd>
          <dt>Who it is for</dt><dd>{event.whoIsItFor}</dd>
          <dt>Open to</dt><dd>{openToName[event.openToGender]}, {agesText(event)}</dd>
          <dt>Language</dt><dd>{languageName(event.language)}</dd>
          <dt>Price</dt><dd>{event.isFree ? "Free" : event.priceNote}</dd>
          {event.notes && <><dt>Good to know</dt><dd className="as-typed">{event.notes}</dd></>}
        </dl>
        {event.image && <Picture {...event.image} />}
      </div>
      <PictureRules of="event" />
      <h2>Dates</h2>
      <Table caption="Dates of this Event" heads={["When", "Where", "Accepted", "Action"]} rows={event.occurrences.map((occurrence) => ({
        key: occurrence.occurrenceId,
        cells: [
          whenText(occurrence.startsAt, occurrence.endsAt), placeOf(occurrence), occurrence.acceptedCount,
          occurrence.isDeleted ? "Deleted by an Admin" : occurrence.isCancelled ? "Cancelled by the Provider" : !isOpen(occurrence) ? "Over"
            : <a href={to("delete", "occurrence", eventId, occurrence.occurrenceId, report)}>Delete only this date …<span className="unseen"> {shortDay(dayOf(occurrence.startsAt))}</span></a>,
        ],
      }))} />
      <h2>Reports</h2>
      {event.reports.length ? <ReportTable caption="Reports about this Event" reports={event.reports} /> : <p>None.</p>}
      <div className="actions start">
        <a className="button line" href={to("file", "event", eventId)}>File a Report …</a>
        <a className="button danger" href={to("delete", "event", eventId, "", report)}>Delete the Event …</a>
      </div>
    </>
  );
}
