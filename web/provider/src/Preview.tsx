import { useState } from "react";
import type { EventFacts, EventImage, MyProvider, TimeAndPlace } from "./data/api.ts";
import { TOWN } from "./data/demo-geocoder.ts";
import { IS_DEMO } from "./data/index.ts";
import { endDay, type EventDraft, type TextsDraft } from "./data/draft.ts";
import { addDays, berlinMoment, timeOf, today, whenText } from "./dates.ts";
import { languageName, t } from "./i18n.ts";
import { agesText, categoryName, drawingOf } from "./lists.ts";
import { DateTile, Icon, useWide } from "./ui.tsx";

type Shown = Omit<EventFacts, "category" | "capacity" | "openToGender"> & Omit<TimeAndPlace, "location"> & { category: EventFacts["category"] | null; image: EventImage | null; address: string | null };

/** Fills what is still missing with a stand-in, so that the preview always looks like an Event. */
export function shownFrom(draft: TextsDraft & Partial<EventDraft>, known?: Omit<TimeAndPlace, "location"> & { address: string | null }): Shown {
  const day = draft.day || addDays(today(), 14);
  const from = draft.from || "19:00";
  const time = { day, from, to: draft.to || (draft.from ? draft.from : "22:00"), severalDays: draft.severalDays ?? false, lastDay: draft.lastDay || day };
  const address = draft.placeBy === "pin" ? null : draft.address || t("preview.noAddress");
  return {
    title: draft.title || t("preview.noTitle"), description: draft.description || t("preview.noDescription"),
    whoIsItFor: draft.whoIsItFor || t("fact.whoItIsFor"), category: draft.category, minAge: draft.minAge, maxAge: draft.maxAge, language: draft.language,
    isFree: draft.isFree ?? true, priceNote: draft.priceNote || null, notes: draft.notes || null, image: draft.image,
    ...(known ?? {
      startsAt: berlinMoment(day, from).toISOString(), endsAt: berlinMoment(endDay(time), time.to).toISOString(),
      venueName: draft.venueName || t("preview.noVenue"), address, howToFindUs: draft.howToFindUs || null,
    }),
  };
}

/** The Event as the app shows it: app/src/screens/EventScreen.tsx and EventRow in app/src/ui.tsx. */
export function Preview({ event, provider }: { event: Shown; provider: MyProvider }) {
  const isWide = useWide("(min-width: 1020px)");
  const [view, setView] = useState<"page" | "list">("page");
  const body = (
    <>
      <div className="preview-switch" role="group" aria-label={t("preview.label")}>
        <button type="button" aria-pressed={view === "page"} onClick={() => setView("page")}>{t("preview.page")}</button>
        <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>{t("preview.list")}</button>
      </div>
      {/* Focusable, because it scrolls. */}
      <div className="phone" role="region" aria-label={t("preview.region")} tabIndex={0}>
        {view === "page" ? <EventPage event={event} provider={provider} /> : <ListEntry event={event} />}
      </div>
    </>
  );
  return isWide
    ? <aside className="preview" aria-label={t("preview.aside")}><p className="preview-title">{t("preview.title")}</p>{body}</aside>
    : <details className="preview"><summary>{t("preview.open")}</summary>{body}</details>;
}

const priceOf = (event: Shown) => (event.isFree ? t("fact.free") : event.priceNote ?? t("fact.price"));
/** Only the demo knows the town before the server has looked the address up. */
const placeLine = (address: string | null) => (!IS_DEMO ? address ?? t("preview.pinPlace") : !address ? TOWN.name : address.includes(TOWN.name) ? address : `${address}, ${TOWN.name}`);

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
        <p className="app-heading">{t("preview.about")}</p>
        <p className="as-typed">{event.description}</p>
        <p><strong>{event.whoIsItFor}</strong></p>
        <p>{[t("preview.inLanguage", { language: languageName(event.language) }), agesText(event)].filter(Boolean).join(" · ")}</p>
        {event.howToFindUs && <p className="as-typed">{event.howToFindUs}</p>}
        {event.notes && <p className="as-typed">{event.notes}</p>}
        <p className="app-provider"><strong>{provider.name}</strong><br />{t("preview.likedBy", { count: provider.likeCount })}</p>
      </div>
    </div>
  );
}

function ListEntry({ event }: { event: Shown }) {
  return (
    <div className="app-list">
      <p className="app-list-title">{event.category ? categoryName(event.category) : t("fact.category")}</p>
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
