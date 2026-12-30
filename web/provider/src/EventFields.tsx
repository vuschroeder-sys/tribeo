import { type ChangeEvent, useId, useRef, useState } from "react";
import { CATEGORIES, MAX_AGES, MIN_AGES, OPEN_TO, RHYTHMS, type Rhythm } from "./data/api.ts";
import { TOWN } from "./data/demo-geocoder.ts";
import { IS_DEMO } from "./data/index.ts";
import { datesOf, endDay, type EventDraft, MAX_ALT, MAX_DESCRIPTION, MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS, MAX_WHO_IS_IT_FOR, type PlaceDraft, type Problems, type TextsDraft, type TimeDraft } from "./data/draft.ts";
import { berlinMoment, shortDay, today, whenText } from "./dates.ts";
import { listed, type Message, message, say, t } from "./i18n.ts";
import { categoryName, drawingOf, eventLanguages, rhythmText } from "./lists.ts";
import { Choices, Field, TextField } from "./ui.tsx";

export interface FieldsProps<D> { draft: D; problems: Problems; change: (changes: Partial<D>) => void }

export function AboutFields({ draft, problems, change }: FieldsProps<TextsDraft>) {
  return (
    <>
      <TextField label={t("fact.title")} problem={problems.title} value={draft.title} onText={(title) => change({ title })} />
      <Choices legend={t("fact.category")} look="drawings" hint={t("form.categoryHint")} problem={problems.category}
        value={draft.category} onPick={(category) => change({ category })}
        options={CATEGORIES.map((category) => ({
          value: category, note: t(`category.${category}.topics`),
          label: <><img src={drawingOf(category)} alt="" /><strong>{categoryName(category)}</strong></>,
        }))} />
      <TextField label={t("fact.description")} rows={6} maxLetters={MAX_DESCRIPTION} problem={problems.description} value={draft.description} onText={(description) => change({ description })}
        hint={t("form.descriptionHint")} />
    </>
  );
}

export function AudienceFields({ draft, problems, change }: FieldsProps<TextsDraft>) {
  return (
    <>
      <TextField label={t("form.whoIsItFor")} rows={2} maxLetters={MAX_WHO_IS_IT_FOR} problem={problems.whoIsItFor} value={draft.whoIsItFor} onText={(whoIsItFor) => change({ whoIsItFor })}
        hint={t("form.whoIsItForHint")} />
      <div className="side-by-side">
        <Field label={t("form.lowestAge")}>
          {(parts) => (
            <select {...parts} value={draft.minAge} onChange={(event) => change({ minAge: Number(event.target.value) })}>
              {MIN_AGES.map((age) => <option key={age} value={age}>{age === 0 ? t("form.anyAge") : age}</option>)}
            </select>
          )}
        </Field>
        <Field label={t("form.highestAge")} problem={problems.maxAge}>
          {(parts) => (
            <select {...parts} value={draft.maxAge ?? ""} onChange={(event) => change({ maxAge: event.target.value ? Number(event.target.value) : null })}>
              <option value="">{t("form.anyAge")}</option>
              {MAX_AGES.map((age) => <option key={age} value={age}>{age}</option>)}
            </select>
          )}
        </Field>
      </div>
      <p className="hint">
        {draft.category === "kids_family"
          ? t("form.agesHintKids", { category: categoryName("kids_family") })
          : t("form.agesHint")}
      </p>
      <Choices legend={t("fact.openTo")} value={draft.openToGender} onPick={(openToGender) => change({ openToGender })}
        hint={t("form.openToHint")}
        options={OPEN_TO.map((value) => ({ value, label: t(`openTo.${value}`) }))} />
      <Field label={t("form.language")} hint={t("form.languageHint")}>
        {(parts) => (
          <select {...parts} value={draft.language} onChange={(event) => change({ language: event.target.value })}>
            {eventLanguages().map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        )}
      </Field>
    </>
  );
}

export function PlaceFields({ draft, problems, change }: FieldsProps<PlaceDraft>) {
  const [hadPin] = useState(draft.pin !== null);
  return (
    <>
      <TextField label={t("form.venueName")} problem={problems.venueName} value={draft.venueName} onText={(venueName) => change({ venueName })} />
      {/* The drawn map would put a pin at a wrong place in the real world. Until there is a real one, a pin can only stay. */}
      {(IS_DEMO || hadPin) && (
        <Choices legend={t("form.whereIsIt")} value={draft.placeBy} onPick={(placeBy) => change({ placeBy })}
          options={[{ value: "address", label: t("form.address") }, { value: "pin", label: t(IS_DEMO ? "fact.pinOnMap" : "form.pinAsItIs") }]} />
      )}
      {draft.placeBy === "address"
        ? <TextField label={t("form.address")} hint={t(IS_DEMO ? "form.addressHintDemo" : "form.addressHint")} problem={problems.address} value={draft.address} onText={(address) => change({ address })} />
        : IS_DEMO && <PinMap pin={draft.pin} problem={problems.pin} onPin={(pin) => change({ pin })} />}
      <TextField label={t("fact.howToFindYou")} optional hint={t("form.howToFindYouHint")} problem={problems.howToFindUs}
        value={draft.howToFindUs} onText={(howToFindUs) => change({ howToFindUs })} />
    </>
  );
}

const METRES_PER_DEGREE = 111_320;
const MAP = { width: 1600, height: 900 }; // metres
const atMetres = (east: number, north: number) => ({
  latitude: Number((TOWN.latitude + north / METRES_PER_DEGREE).toFixed(6)),
  longitude: Number((TOWN.longitude + east / (METRES_PER_DEGREE * Math.cos((TOWN.latitude * Math.PI) / 180))).toFixed(6)),
});
const metresOf = ({ latitude, longitude }: { latitude: number; longitude: number }) => ({
  north: Math.round((latitude - TOWN.latitude) * METRES_PER_DEGREE),
  east: Math.round((longitude - TOWN.longitude) * METRES_PER_DEGREE * Math.cos((TOWN.latitude * Math.PI) / 180)),
});

/** Stands in for a real map, which needs an outside service. */
function PinMap({ pin, problem, onPin }: { pin: PlaceDraft["pin"]; problem: Message | undefined; onPin: (pin: NonNullable<PlaceDraft["pin"]>) => void }) {
  const id = useId();
  const buttons = useRef<HTMLDivElement>(null);
  const { east, north } = pin ? metresOf(pin) : { east: 0, north: 0 };
  const set = (toEast: number, toNorth: number) => {
    const within = (value: number, size: number) => Math.max(-size / 2, Math.min(size / 2, value));
    onPin(atMetres(within(toEast, MAP.width), within(toNorth, MAP.height)));
  };
  const describe = () => [
    north && t(north > 0 ? "pin.metresNorth" : "pin.metresSouth", { metres: Math.abs(north) }), east && t(east > 0 ? "pin.metresEast" : "pin.metresWest", { metres: Math.abs(east) }),
  ].filter((part) => part !== 0);
  return (
    <div className="field" role="group" aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint`}>
      <p className="label" id={`${id}-label`}>{t("pin.label")}</p>
      <p className="hint" id={`${id}-hint`}>{t("pin.hint")}</p>
      <svg className="map" viewBox={`0 0 ${MAP.width} ${MAP.height}`} aria-hidden="true" onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        set(((event.clientX - box.left) / box.width - 0.5) * MAP.width, (0.5 - (event.clientY - box.top) / box.height) * MAP.height);
      }}>
        <rect width={MAP.width} height={MAP.height} fill="#fff0d2" />
        <path d="M0 640C300 560 520 760 820 660S1300 480 1600 560V700C1300 620 1120 800 820 800S300 700 0 780z" fill="#a9d8e6" />
        <path d="M1080 90h360v250h-360z" fill="#b9e0ae" /><path d="M90 90h250v190H90z" fill="#b9e0ae" />
        <path d="M0 400H1600M520 0V900M980 0V900M0 180L520 400M980 400L1600 40" stroke="#fff" strokeWidth="34" fill="none" />
        <path d="M580 120h150v110H580zM770 120h150v220H770zM580 270h150v70H580zM580 460h340v90H580zM1050 460h220v70h-220zM140 460h290v100H140z" fill="#ffd9a0" />
        {pin && (
          <g transform={`translate(${MAP.width / 2 + east} ${MAP.height / 2 - north})`}>
            <path d="M0 0C-60-80-75-105-75-140a75 75 0 0 1 150 0C75-105 60-80 0 0z" fill="#cf3322" /><circle cy="-140" r="28" fill="#fff" />
          </g>
        )}
      </svg>
      <div className="pills" ref={buttons}>
        {!pin && <button type="button" className="button line small" aria-invalid={problem ? true : undefined} onClick={() => {
          set(0, 0);
          // This button gives way to the four that move the pin.
          requestAnimationFrame(() => buttons.current?.querySelector("button")?.focus());
        }}>{t("pin.set")}</button>}
        {pin && ([["north", "moveNorth", 0, 50], ["south", "moveSouth", 0, -50], ["west", "moveWest", -50, 0], ["east", "moveEast", 50, 0]] as const).map(([name, move, toEast, toNorth]) => (
          <button key={name} type="button" className="button line small" aria-label={t(`pin.${move}`)} onClick={() => set(east + toEast, north + toNorth)}>{t(`pin.${name}`)}</button>
        ))}
      </div>
      <p className="hint" role="status">{pin && (describe().length ? t("pin.isAt", { distance: listed(describe()), town: TOWN.name }) : t("pin.isInCentre", { town: TOWN.name }))}</p>
      {problem && <p className="problem">{say(problem)}</p>}
    </div>
  );
}

/** `everyDate`: the days stay as they are and only the hours change. */
export function TimeFields({ draft, problems, change, everyDate = false }: FieldsProps<TimeDraft> & { everyDate?: boolean }) {
  const when = () => whenText(berlinMoment(draft.day, draft.from).toISOString(), berlinMoment(endDay(draft), draft.to).toISOString());
  const isComplete = draft.day && draft.from && draft.to && (!draft.severalDays || draft.lastDay >= draft.day);
  return (
    <>
      <div className="side-by-side">
        {!everyDate && <TextField type="date" label={t(draft.severalDays ? "form.firstDay" : "fact.date")} min={today()} problem={problems.day} value={draft.day} onText={(day) => change({ day })} />}
        <TextField type="time" label={t("form.startsAt")} problem={problems.from} value={draft.from} onText={(from) => change({ from })} />
        <TextField type="time" label={t("form.endsAt")} problem={problems.to} value={draft.to} onText={(to) => change({ to })} />
      </div>
      {!everyDate && (
        <label className="tick">
          <input type="checkbox" checked={draft.severalDays} onChange={(event) => change({ severalDays: event.target.checked })} />
          {t("form.severalDays")}
        </label>
      )}
      {!everyDate && draft.severalDays && <TextField type="date" label={t("form.lastDay")} min={draft.day || today()} problem={problems.lastDay} value={draft.lastDay} onText={(lastDay) => change({ lastDay })} />}
      {!draft.severalDays && problems.lastDay && <p className="problem">{say(problems.lastDay)}</p>}
      {!everyDate && isComplete && (
        <p className="result">{!draft.severalDays && draft.to <= draft.from ? t("form.endsNextDay", { when: when() }) : when()}</p>
      )}
    </>
  );
}

export function RepeatFields({ draft, problems, change }: FieldsProps<EventDraft>) {
  const day = draft.day || today();
  const dates = draft.repeats && draft.day ? datesOf(draft) : [];
  return (
    <>
      <Choices legend={t("form.howOften")} value={draft.repeats ? draft.rhythm : "once"}
        onPick={(value: "once" | Rhythm) => change(value === "once" ? { repeats: false } : { repeats: true, rhythm: value })}
        options={[{ value: "once", label: t("form.once") }, ...RHYTHMS.map((rhythm) => ({
          value: rhythm, label: draft.day ? rhythmText(rhythm, day) : t(`rhythm.${rhythm}`),
        }))]} />
      {draft.repeats && (
        <TextField type="date" label={t("form.repeatUntil")} min={day} problem={problems.repeatUntil} value={draft.repeatUntil} onText={(repeatUntil) => change({ repeatUntil })}
          hint={t("form.repeatUntilHint")} />
      )}
      {dates.length > 1 && draft.repeatUntil && (
        <p className="result">{t("date.count", { count: dates.length })}: {dates.length > 7 ? `${dates.slice(0, 5).map(shortDay).join(" · ")} … ${shortDay(dates.at(-1)!)}` : dates.map(shortDay).join(" · ")}</p>
      )}
    </>
  );
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function ExtrasFields({ draft, problems, change }: FieldsProps<TextsDraft>) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const [refusal, setRefusal] = useState<Message | null>(null);

  const pickImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // so that the same file can be picked again
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) return setRefusal(message("problem.imageType"));
    if (file.size > MAX_IMAGE_BYTES) return setRefusal(message("problem.imageSize"));
    const url = URL.createObjectURL(file);
    const picture = new Image();
    picture.src = url;
    try { await picture.decode(); } catch {
      URL.revokeObjectURL(url);
      return setRefusal(message("problem.imageBroken"));
    }
    if (picture.naturalWidth * picture.naturalHeight > MAX_IMAGE_PIXELS) {
      URL.revokeObjectURL(url);
      return setRefusal(message("problem.imagePixels"));
    }
    const data = await new Promise<string>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(String(reader.result).split(",")[1] ?? "");
      reader.onerror = () => done("");
      reader.readAsDataURL(file);
    });
    if (!data) return setRefusal(message("problem.imageUnread"));
    setRefusal(null);
    // The description belongs to the old picture, so it starts empty.
    change({ image: { url, data, alt: "" } });
  };

  return (
    <>
      <Choices legend={t("form.costs")} problem={problems.isFree} value={draft.isFree === null ? null : draft.isFree ? "free" : "paid"}
        onPick={(value) => change({ isFree: value === "free" })} options={[{ value: "free", label: t("fact.free") }, { value: "paid", label: t("form.paid") }]} />
      {draft.isFree === false && (
        <TextField label={t("fact.price")} problem={problems.priceNote} value={draft.priceNote} onText={(priceNote) => change({ priceNote })}
          hint={t("form.priceHint")} />
      )}
      <TextField label={t("fact.places")} optional inputMode="numeric" className="short" problem={problems.capacity} value={draft.capacity} onText={(capacity) => change({ capacity })}
        hint={t("form.placesHint")} />
      <TextField label={t("fact.goodToKnow")} optional rows={3} problem={problems.notes} value={draft.notes} onText={(notes) => change({ notes })}
        hint={t("form.goodToKnowHint")} />
      <div className="field">
        <p className="label" id={`${id}-picture`}>{t("fact.picture")} <span className="optional">{t("site.optional")}</span></p>
        <p className="hint" id={`${id}-hint`}>{t("form.pictureHint")}</p>
        {draft.image && <img className="picked-image" src={draft.image.url} alt="" />}
        <div className="pills">
          <input ref={input} type="file" accept={IMAGE_TYPES.join(",")} hidden onChange={pickImage} />
          <button ref={choose} type="button" className="button line small" aria-describedby={`${id}-hint`} onClick={() => input.current?.click()}>{t(draft.image ? "form.chooseOther" : "form.choosePicture")}</button>
          {draft.image && <button type="button" className="button plain small" onClick={() => { change({ image: null }); choose.current?.focus(); }}>{t("form.removePicture")}</button>}
        </div>
        {refusal && <p className="problem" role="alert">{say(refusal)}</p>}
      </div>
      {draft.image && (
        <TextField label={t("form.alt")} maxLetters={MAX_ALT} problem={problems.imageAlt} value={draft.image.alt}
          onText={(alt) => change({ image: draft.image && { ...draft.image, alt } })} hint={t("form.altHint")} />
      )}
    </>
  );
}
