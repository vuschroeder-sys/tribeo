import { useState } from "react";
import type { EventFacts, EventImage, MyProvider, TimeAndPlace } from "./data/api.ts";
import { TOWN } from "./data/demo-geocoder.ts";
import { IS_DEMO } from "./data/index.ts";
import { endDay, type EventDraft, type TextsDraft } from "./data/draft.ts";
import { addDays, berlinMoment, timeOf, today, whenText } from "./dates.ts";
import { agesText, categoryLook, drawingOf, languageName } from "./lists.ts";
import { DateTile, Icon, useWide } from "./ui.tsx";

type Shown = Omit<EventFacts, "category" | "capacity" | "openToGender"> & Omit<TimeAndPlace, "location"> & { category: EventFacts["category"] | null; image: EventImage | null; address: string | null };

/** Fills what is still missing with a stand-in, so that the preview always looks like an Event. */
export function shownFrom(draft: TextsDraft & Partial<EventDraft>, known?: Omit<TimeAndPlace, "location"> & { address: string | null }): Shown {
  const day = draft.day || addDays(today(), 14);
  const from = draft.from || "19:00";
  const time = { day, from, to: draft.to || (draft.from ? draft.from : "22:00"), severalDays: draft.severalDays ?? false, lastDay: draft.lastDay || day };
  const address = draft.placeBy === "pin" ? null : draft.address || "Address";
  return {
    title: draft.title || "Title of your Event", description: draft.description || "Your description appears here.",
    whoIsItFor: draft.whoIsItFor || "Who it is for", category: draft.category, minAge: draft.minAge, maxAge: draft.maxAge, language: draft.language,
    isFree: draft.isFree ?? true, priceNote: draft.priceNote || null, notes: draft.notes || null, image: draft.image,
    ...(known ?? {
      startsAt: berlinMoment(day, from).toISOString(), endsAt: berlinMoment(endDay(time), time.to).toISOString(),
      venueName: draft.venueName || "Venue", address, howToFindUs: draft.howToFindUs || null,
    }),
  };
}

/** The Event as the app shows it: app/src/screens/EventScreen.tsx and EventRow in app/src/ui.tsx. */
export function Preview({ event, provider }: { event: Shown; provider: MyProvider }) {
  const isWide = useWide("(min-width: 1020px)");
  const [view, setView] = useState<"page" | "list">("page");
  const body = (
    <>
      <div className="preview-switch" role="group" aria-label="Preview">
        <button type="button" aria-pressed={view === "page"} onClick={() => setView("page")}>Event page</button>
        <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>In the list</button>
      </div>
      {/* Focusable, because it scrolls. */}
      <div className="phone" role="region" aria-label="Preview in the app" tabIndex={0}>
        {view === "page" ? <EventPage event={event} provider={provider} /> : <ListEntry event={event} />}
      </div>
    </>
  );
  return isWide
    ? <aside className="preview" aria-label="How it looks in the app"><p className="preview-title">In the app</p>{body}</aside>
    : <details className="preview"><summary>See it in the app</summary>{body}</details>;
}

const priceOf = (event: Shown) => (event.isFree ? "Free" : event.priceNote ?? "Price");
/** Only the demo knows the town before the server has looked the address up. */
const placeLine = (address: string | null) => (!IS_DEMO ? address ?? "Place set with a pin" : !address ? TOWN.name : address.includes(TOWN.name) ? address : `${address}, ${TOWN.name}`);

function EventPage({ event, provider }: { event: Shown; provider: MyProvider }) {
  const price = priceOf(event);
  return (
    <div className="app-page">
      <p className="app-title">{event.title}</p>
      <div className="app-into">
        {event.image
          ? <img className="app-picture" src={event.image.url} alt={event.image.alt} />
          : <div className="app-picture app-scene">{event.category && <img src={drawingOf(event.category)} alt="" />}</div>}
      </div>
      <div className="app-facts">
        <p><strong>{whenText(event.startsAt, event.endsAt)}</strong><br />{event.venueName}<br />{placeLine(event.address)}</p>
        <p className={price.length > 8 ? "app-price long" : "app-price"}>{price}</p>
      </div>
      <div className="app-sheet">
        <p className="app-heading">About</p>
        <p className="as-typed">{event.description}</p>
        <p><strong>{event.whoIsItFor}</strong></p>
        <p>{[`In ${languageName(event.language)}`, agesText(event)].filter(Boolean).join(" · ")}</p>
        {event.howToFindUs && <p className="as-typed">{event.howToFindUs}</p>}
        {event.notes && <p className="as-typed">{event.notes}</p>}
        <p className="app-provider"><strong>{provider.name}</strong><br />Liked by {provider.likeCount} Users</p>
      </div>
    </div>
  );
}

function ListEntry({ event }: { event: Shown }) {
  return (
    <div className="app-list">
      <p className="app-list-title">{event.category ? categoryLook[event.category].name : "Category"}</p>
      <div className="app-entry">
        {event.image && <img className="app-entry-picture" src={event.image.url} alt={event.image.alt} />}
        <DateTile category={event.category ?? "other"} startsAt={event.startsAt} />
        <div>
          <p className="app-entry-title">{event.title}</p>
          <p>{timeOf(event.startsAt)} · {priceOf(event)}<br />{event.venueName}<br />{event.whoIsItFor}</p>
        </div>
        <Icon name="heart" size={24} />
      </div>
    </div>
  );
}
