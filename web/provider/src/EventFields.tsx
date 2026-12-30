import { type ChangeEvent, useId, useRef, useState } from "react";
import { CATEGORIES, MAX_AGES, MIN_AGES, OPEN_TO, RHYTHMS, type Rhythm } from "./data/api.ts";
import { TOWN } from "./data/demo-geocoder.ts";
import { IS_DEMO } from "./data/index.ts";
import { datesOf, endDay, type EventDraft, MAX_ALT, MAX_DESCRIPTION, MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS, MAX_WHO_IS_IT_FOR, type PlaceDraft, type Problems, type TextsDraft, type TimeDraft } from "./data/draft.ts";
import { berlinMoment, shortDay, today, whenText } from "./dates.ts";
import { categoryLook, count, drawingOf, LANGUAGES, openToName, rhythmText } from "./lists.ts";
import { Choices, Field, TextField } from "./ui.tsx";

export interface FieldsProps<D> { draft: D; problems: Problems; change: (changes: Partial<D>) => void }

export function AboutFields({ draft, problems, change }: FieldsProps<TextsDraft>) {
  return (
    <>
      <TextField label="Title" problem={problems.title} value={draft.title} onText={(title) => change({ title })} />
      <Choices legend="Category" look="drawings" hint="People search by category, so pick the closest one." problem={problems.category}
        value={draft.category} onPick={(category) => change({ category })}
        options={CATEGORIES.map((category) => ({
          value: category, note: categoryLook[category].topics,
          label: <><img src={drawingOf(category)} alt="" /><strong>{categoryLook[category].name}</strong></>,
        }))} />
      <TextField label="Description" rows={6} maxLetters={MAX_DESCRIPTION} problem={problems.description} value={draft.description} onText={(description) => change({ description })}
        hint="What happens, and what makes it worth coming? Write it in the language of the Event. Two or three short paragraphs read well on a phone. We never change your text." />
    </>
  );
}

export function AudienceFields({ draft, problems, change }: FieldsProps<TextsDraft>) {
  return (
    <>
      <TextField label="Who is it for?" rows={2} maxLetters={MAX_WHO_IS_IT_FOR} problem={problems.whoIsItFor} value={draft.whoIsItFor} onText={(whoIsItFor) => change({ whoIsItFor })}
        hint="In your own words, shown to everyone. “Für alle” is fine." />
      <div className="side-by-side">
        <Field label="Lowest age">
          {(parts) => (
            <select {...parts} value={draft.minAge} onChange={(event) => change({ minAge: Number(event.target.value) })}>
              {MIN_AGES.map((age) => <option key={age} value={age}>{age === 0 ? "No limit" : age}</option>)}
            </select>
          )}
        </Field>
        <Field label="Highest age" problem={problems.maxAge}>
          {(parts) => (
            <select {...parts} value={draft.maxAge ?? ""} onChange={(event) => change({ maxAge: event.target.value ? Number(event.target.value) : null })}>
              <option value="">No limit</option>
              {MAX_AGES.map((age) => <option key={age} value={age}>{age}</option>)}
            </select>
          )}
        </Field>
      </div>
      <p className="hint">
        {draft.category === "kids_family"
          ? "In Kinder & Familie, adults of any age still find your Event, so they can bring their children."
          : "People outside this range will not find your Event."}
      </p>
      <Choices legend="Open to" value={draft.openToGender} onPick={(openToGender) => change({ openToGender })}
        hint="Everyone else will not find your Event. The app does not show this choice, so mention it in your text if it matters."
        options={OPEN_TO.map((value) => ({ value, label: openToName[value] }))} />
      <Field label="Language of the Event" hint="People who do not speak it will not find your Event.">
        {(parts) => (
          <select {...parts} value={draft.language} onChange={(event) => change({ language: event.target.value })}>
            {LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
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
      <TextField label="Name of the venue" problem={problems.venueName} value={draft.venueName} onText={(venueName) => change({ venueName })} />
      {/* The drawn map would put a pin at a wrong place in the real world. Until there is a real one, a pin can only stay. */}
      {(IS_DEMO || hadPin) && (
        <Choices legend="Where is it?" value={draft.placeBy} onPick={(placeBy) => change({ placeBy })}
          options={[{ value: "address", label: "Address" }, { value: "pin", label: IS_DEMO ? "Pin on the map" : "The pin as it is" }]} />
      )}
      {draft.placeBy === "address"
        ? <TextField label="Address" hint={IS_DEMO ? "Street, number and town" : "Street, number, postcode and town, such as “Musterweg 1, 20095 Hamburg”"} problem={problems.address} value={draft.address} onText={(address) => change({ address })} />
        : IS_DEMO && <PinMap pin={draft.pin} problem={problems.pin} onPin={(pin) => change({ pin })} />}
      <TextField label="How to find you" optional hint="For example the entrance or the meeting point" problem={problems.howToFindUs}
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
function PinMap({ pin, problem, onPin }: { pin: PlaceDraft["pin"]; problem: string | undefined; onPin: (pin: NonNullable<PlaceDraft["pin"]>) => void }) {
  const id = useId();
  const buttons = useRef<HTMLDivElement>(null);
  const { east, north } = pin ? metresOf(pin) : { east: 0, north: 0 };
  const set = (toEast: number, toNorth: number) => {
    const within = (value: number, size: number) => Math.max(-size / 2, Math.min(size / 2, value));
    onPin(atMetres(within(toEast, MAP.width), within(toNorth, MAP.height)));
  };
  const describe = () => [
    north && `${Math.abs(north)} m ${north > 0 ? "north" : "south"}`, east && `${Math.abs(east)} m ${east > 0 ? "east" : "west"}`,
  ].filter(Boolean).join(" and ");
  return (
    <div className="field" role="group" aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint`}>
      <p className="label" id={`${id}-label`}>Pin</p>
      <p className="hint" id={`${id}-hint`}>Click the map, or move the pin with the buttons. This map is a drawing for the demo, not a real one.</p>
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
        }}>Set pin in the town centre</button>}
        {pin && ([["North", 0, 50], ["South", 0, -50], ["West", -50, 0], ["East", 50, 0]] as const).map(([name, toEast, toNorth]) => (
          <button key={name} type="button" className="button line small" aria-label={`Move the pin 50 metres ${name.toLowerCase()}`} onClick={() => set(east + toEast, north + toNorth)}>{name}</button>
        ))}
      </div>
      <p className="hint" role="status">{pin ? `The pin is ${describe() ? `${describe()} of the centre of ${TOWN.name}` : `in the centre of ${TOWN.name}`}.` : ""}</p>
      {problem && <p className="problem">{problem}</p>}
    </div>
  );
}

/** `everyDate`: the days stay as they are and only the hours change. */
export function TimeFields({ draft, problems, change, everyDate = false }: FieldsProps<TimeDraft> & { everyDate?: boolean }) {
  const isComplete = draft.day && draft.from && draft.to && (!draft.severalDays || draft.lastDay >= draft.day);
  return (
    <>
      <div className="side-by-side">
        {!everyDate && <TextField type="date" label={draft.severalDays ? "First day" : "Date"} min={today()} problem={problems.day} value={draft.day} onText={(day) => change({ day })} />}
        <TextField type="time" label="Starts at" problem={problems.from} value={draft.from} onText={(from) => change({ from })} />
        <TextField type="time" label="Ends at" problem={problems.to} value={draft.to} onText={(to) => change({ to })} />
      </div>
      {!everyDate && (
        <label className="tick">
          <input type="checkbox" checked={draft.severalDays} onChange={(event) => change({ severalDays: event.target.checked })} />
          It runs over several days without a break
        </label>
      )}
      {!everyDate && draft.severalDays && <TextField type="date" label="Last day" min={draft.day || today()} problem={problems.lastDay} value={draft.lastDay} onText={(lastDay) => change({ lastDay })} />}
      {!draft.severalDays && problems.lastDay && <p className="problem">{problems.lastDay}</p>}
      {!everyDate && isComplete && (
        <p className="result">{whenText(berlinMoment(draft.day, draft.from).toISOString(), berlinMoment(endDay(draft), draft.to).toISOString())}
          {!draft.severalDays && draft.to <= draft.from && " (ends the next day)"}</p>
      )}
    </>
  );
}

export function RepeatFields({ draft, problems, change }: FieldsProps<EventDraft>) {
  const day = draft.day || today();
  const dates = draft.repeats && draft.day ? datesOf(draft) : [];
  return (
    <>
      <Choices legend="How often?" value={draft.repeats ? draft.rhythm : "once"}
        onPick={(value: "once" | Rhythm) => change(value === "once" ? { repeats: false } : { repeats: true, rhythm: value })}
        options={[{ value: "once", label: "Once" }, ...RHYTHMS.map((rhythm) => ({
          value: rhythm, label: draft.day ? rhythmText(rhythm, day) : { weekly: "Every week", every_two_weeks: "Every 2 weeks", monthly: "Every month" }[rhythm],
        }))]} />
      {draft.repeats && (
        <TextField type="date" label="Repeats until" min={day} problem={problems.repeatUntil} value={draft.repeatUntil} onText={(repeatUntil) => change({ repeatUntil })}
          hint="People accept each date on its own, and you can cancel a single one later." />
      )}
      {dates.length > 1 && draft.repeatUntil && (
        <p className="result">{count(dates.length, "date")}: {dates.length > 7 ? `${dates.slice(0, 5).map(shortDay).join(", ")} … ${shortDay(dates.at(-1)!)}` : dates.map(shortDay).join(", ")}</p>
      )}
    </>
  );
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function ExtrasFields({ draft, problems, change }: FieldsProps<TextsDraft>) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const [refusal, setRefusal] = useState<string | null>(null);

  const pickImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // so that the same file can be picked again
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) return setRefusal("Please pick a JPG, PNG or WebP picture.");
    if (file.size > MAX_IMAGE_BYTES) return setRefusal("This picture is larger than 5 MB. Please pick a smaller one.");
    const url = URL.createObjectURL(file);
    const picture = new Image();
    picture.src = url;
    try { await picture.decode(); } catch {
      URL.revokeObjectURL(url);
      return setRefusal("This file cannot be opened as a picture.");
    }
    if (picture.naturalWidth * picture.naturalHeight > MAX_IMAGE_PIXELS) {
      URL.revokeObjectURL(url);
      return setRefusal("This picture has more than 50 million pixels. Please pick a smaller one.");
    }
    const data = await new Promise<string>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(String(reader.result).split(",")[1] ?? "");
      reader.onerror = () => done("");
      reader.readAsDataURL(file);
    });
    if (!data) return setRefusal("This file cannot be read. Please pick it again.");
    setRefusal(null);
    // The description belongs to the old picture, so it starts empty.
    change({ image: { url, data, alt: "" } });
  };

  return (
    <>
      <Choices legend="Does it cost something?" problem={problems.isFree} value={draft.isFree === null ? null : draft.isFree ? "free" : "paid"}
        onPick={(value) => change({ isFree: value === "free" })} options={[{ value: "free", label: "Free" }, { value: "paid", label: "Costs something" }]} />
      {draft.isFree === false && (
        <TextField label="Price" problem={problems.priceNote} value={draft.priceNote} onText={(priceNote) => change({ priceNote })}
          hint="Keep it short, for example “8 €”. People pay you directly, not through Tribeo." />
      )}
      <TextField label="Places" optional inputMode="numeric" className="short" problem={problems.capacity} value={draft.capacity} onText={(capacity) => change({ capacity })}
        hint="Guests count too. When all places are taken, the Event is marked as full." />
      <TextField label="Good to know" optional rows={3} problem={problems.notes} value={draft.notes} onText={(notes) => change({ notes })}
        hint="Accessibility, what to bring, allergies" />
      <div className="field">
        <p className="label" id={`${id}-picture`}>Picture <span className="optional">optional</span></p>
        <p className="hint" id={`${id}-hint`}>JPG, PNG or WebP, at most 5 MB. Without one, the app shows the drawing of your category.</p>
        {draft.image && <img className="picked-image" src={draft.image.url} alt="" />}
        <div className="pills">
          <input ref={input} type="file" accept={IMAGE_TYPES.join(",")} hidden onChange={pickImage} />
          <button ref={choose} type="button" className="button line small" aria-describedby={`${id}-hint`} onClick={() => input.current?.click()}>{draft.image ? "Choose another picture" : "Choose a picture"}</button>
          {draft.image && <button type="button" className="button plain small" onClick={() => { change({ image: null }); choose.current?.focus(); }}>Remove picture</button>}
        </div>
        {refusal && <p className="problem" role="alert">{refusal}</p>}
      </div>
      {draft.image && (
        <TextField label="What does the picture show?" maxLetters={MAX_ALT} problem={problems.imageAlt} value={draft.image.alt}
          onText={(alt) => change({ image: draft.image && { ...draft.image, alt } })} hint="Read aloud to people who cannot see it, for example “Hände formen Ton auf einer Töpferscheibe”" />
      )}
    </>
  );
}
