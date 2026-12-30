import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useStore } from "../data/hooks";
import { api } from "../data/index";
import {
  type Card, DATING_INTENTS, type DatingIntent, type DatingSection, type Education, EDUCATIONS, type Gender, GENDERS, type MeetingProfile,
  type PairingProfile, type Physique, PHYSIQUES, type Range, type Relationship, RELATIONSHIPS,
} from "../data/meeting";
import { canPickPhoto, pickPhoto } from "../photo";
import { Choice, optionList, StepPage, unless } from "../steps";
import { color } from "../theme";
import { Chip, Field, Portrait, T, TextButton, useBackButton } from "../ui";
import { AiExplanation, TEST_SERVER_NOTE } from "./AiExplanation";
import { DATING_CONSENT_VERSION, DatingConsentText } from "./DatingConsentText";

const relationshipName: Record<Relationship, string> = {
  single: "Single", monogamous: "In a relationship, monogamous", polyamorous: "In a relationship, polyamorous",
  married: "Married", separated: "Separated", widowed: "Widowed",
};
const educationName: Record<Education, string> = {
  school: "School", vocational: "Vocational training", bachelor: "Bachelor", master: "Master", doctorate: "Doctorate",
};
const genderName: Record<Gender, string> = { female: "Women", male: "Men", divers: "Divers" };
const datingIntentName: Record<DatingIntent, string> = { partnership: "A partnership", sex: "Sex", open: "Open to anything" };
const physiqueName: Record<Physique, string> = { lean: "Lean", sportive: "Sporty", moderate: "Medium", curvy: "Curvy" };

const GROUPS = {
  card: ["card"],
  consent: ["consent"],
  pairing: ["who", "looking", "life", "family", "wishes"],
  dating: ["dating", "body"],
} as const;
export type SetupGroup = keyof typeof GROUPS;

/** What is still to be asked before these choices can be made. Nothing is asked twice. */
export function missingFor(profile: MeetingProfile, { pairing, dating }: { pairing: boolean; dating: boolean }): SetupGroup[] {
  const pairs = pairing || dating;
  const missing: [SetupGroup, boolean][] = [
    ["card", !profile.card || (pairs && !profile.card.photo)],
    ["consent", dating && !profile.datingConsent],
    ["pairing", pairs && !profile.pairing],
    ["dating", dating && !profile.dating],
  ];
  return missing.flatMap(([group, isMissing]) => (isMissing ? [group] : []));
}

const NO_RANGE: Range = { min: null, max: null };
const EMPTY_PAIRING: PairingProfile = {
  whoAreYou: "", lookingFor: "", notLookingFor: "", interests: "", job: "", industry: "",
  relationship: null, hasChildren: null, education: null, wishedGenders: [], wishedAge: NO_RANGE,
};
type DatingDraft = Omit<DatingSection, "intent" | "physique" | "heightCm" | "wishedHeightCm"> & { intent: DatingIntent | null; physique: Physique | null; height: string };

/** A range while it is being typed. */
type RangeDraft = { min: string; max: string };
const toDraft = ({ min, max }: Range): RangeDraft => ({ min: `${min ?? ""}`, max: `${max ?? ""}` });
const toRange = ({ min, max }: RangeDraft): Range => ({ min: min ? Number(min) : null, max: max ? Number(max) : null });
/** Names what is wrong with a typed range. An empty side is fine. */
const wrongIn = (draft: RangeDraft, what: string, least: number, most: number): [boolean, string][] => {
  const { min, max } = toRange(draft);
  const isPossible = (value: number | null) => value === null || (value >= least && value <= most);
  return [
    [isPossible(min) && isPossible(max), `${what} between ${least} and ${most}`],
    [min === null || max === null || min <= max, `the lower ${what.split(" ")[1]} first`],
  ];
};
const AGES = [18, 120] as const;
const HEIGHTS = [100, 250] as const;

/** The questions before meeting people, one short step at a time. Each finished group is saved at once. */
export function MeetSetup({ groups, profile, needsPhoto, onDone, onClose }: {
  groups: SetupGroup[]; profile: MeetingProfile; needsPhoto: boolean; onDone: () => void; onClose: () => void;
}) {
  const { run } = useStore();
  const steps = groups.flatMap((group) => GROUPS[group].map((step) => ({ group, step })));
  const [index, setIndex] = useState(0);
  const [card, setCard] = useState<Card>(profile.card ?? { firstName: "", photo: null });
  const [pairing, setPairing] = useState(profile.pairing ?? EMPTY_PAIRING);
  const [dating, setDating] = useState<DatingDraft>({
    intent: null, physique: null, wishedPhysiques: [], ...profile.dating, height: `${profile.dating?.heightCm ?? ""}`,
  });
  const [wishedAge, setWishedAge] = useState(toDraft(profile.pairing?.wishedAge ?? NO_RANGE));
  const [wishedHeight, setWishedHeight] = useState(toDraft(profile.dating?.wishedHeightCm ?? NO_RANGE));
  const [isExplaining, setIsExplaining] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { group, step } = steps[index]!;

  const change = (part: Partial<PairingProfile>) => setPairing({ ...pairing, ...part });
  const changeDating = (part: Partial<DatingDraft>) => setDating({ ...dating, ...part });
  const back = () => (index ? setIndex(index - 1) : onClose());
  useBackButton(back);

  const heightCm = Number(dating.height);
  const hasHeight = heightCm >= HEIGHTS[0] && heightCm <= HEIGHTS[1];
  const save = () => run((api) => {
    if (group === "card") return api.saveCard({ ...card, firstName: card.firstName.trim() });
    if (group === "consent") return api.giveDatingConsent({ textVersion: DATING_CONSENT_VERSION });
    if (group === "pairing") return api.savePairingProfile({ ...pairing, wishedAge: toRange(wishedAge) });
    const { intent, physique, wishedPhysiques } = dating;
    return api.saveDatingSection({ intent: intent!, physique: physique!, heightCm, wishedPhysiques, wishedHeightCm: toRange(wishedHeight) });
  });
  const next = async () => {
    const isLast = index === steps.length - 1;
    if (isLast || steps[index + 1]!.group !== group) {
      const refusal = await save();
      setProblem(refusal);
      if (refusal) return;
    }
    if (isLast) onDone();
    else setIndex(index + 1);
  };

  const screens: Record<(typeof steps)[number]["step"], { title: string; missing?: string[]; content: React.ReactNode }> = {
    card: {
      title: "Say hello",
      missing: unless([!!card.firstName.trim(), "your first name"], [!needsPhoto || !!card.photo, "a photo"]),
      content: <CardStep card={card} needsPhoto={needsPhoto} onChange={setCard} />,
    },
    consent: {
      title: "Dating is personal",
      content: <DatingConsentText />,
    },
    who: {
      title: "Who are you?",
      missing: unless([!!pairing.whoAreYou.trim(), "a few words about you"]),
      content: (
        <>
          <Field label="Tell it like you would to a friend" lines={6} maxLength={500} autoFocus value={pairing.whoAreYou} onChange={(whoAreYou) => change({ whoAreYou })}
            placeholder="Ich bin neu in der Stadt, lache gern und brauche morgens zuerst einen Kaffee …" />
          <AiHint isStandIn={profile.judgedBy === "stand_in"} onPress={() => setIsExplaining(true)} />
        </>
      ),
    },
    looking: {
      title: "Whom would you like to meet?",
      missing: unless([!!pairing.lookingFor.trim(), "what you are looking for"]),
      content: (
        <>
          <Field label="What are you looking for?" lines={4} maxLength={500} value={pairing.lookingFor} onChange={(lookingFor) => change({ lookingFor })}
            placeholder="Jemanden für Konzerte und lange Spaziergänge" />
          <Field label="And what not?" lines={3} maxLength={300} value={pairing.notLookingFor} onChange={(notLookingFor) => change({ notLookingFor })}
            placeholder="Keine Partys bis morgens" />
          <AiHint isStandIn={profile.judgedBy === "stand_in"} onPress={() => setIsExplaining(true)} />
        </>
      ),
    },
    life: {
      title: "What fills your days?",
      content: (
        <>
          <Field label="What do you like doing?" lines={3} maxLength={200} value={pairing.interests} onChange={(interests) => change({ interests })}
            placeholder="Kochen, Klettern, alte Filme" />
          <Field label="Your job" maxLength={100} value={pairing.job} onChange={(job) => change({ job })} placeholder="Ergotherapeutin" />
          <Field label="Your field of work" maxLength={100} value={pairing.industry} onChange={(industry) => change({ industry })} placeholder="Gesundheit" />
          <AiHint isStandIn={profile.judgedBy === "stand_in"} onPress={() => setIsExplaining(true)} />
        </>
      ),
    },
    family: {
      title: "Your life right now",
      missing: unless([!!pairing.relationship, "your relationship"], [pairing.hasChildren !== null, "whether you have children"]),
      content: (
        <>
          <Choice label="Relationship" names={relationshipName} options={RELATIONSHIPS} value={pairing.relationship} onChange={(relationship) => change({ relationship })} />
          <Choice label="Children" names={{ no: "None", yes: "Yes" }} options={["no", "yes"]}
            value={pairing.hasChildren === null ? null : pairing.hasChildren ? "yes" : "no"}
            onChange={(answer) => change({ hasChildren: answer === null ? null : answer === "yes" })} />
          <Choice label="Education, if you like" names={educationName} options={EDUCATIONS} value={pairing.education} onChange={(education) => change({ education })} />
          <AiHint isStandIn={profile.judgedBy === "stand_in"} onPress={() => setIsExplaining(true)} />
        </>
      ),
    },
    wishes: {
      title: "Who should it be?",
      missing: unless(...wrongIn(wishedAge, "an age", ...AGES)),
      content: (
        <>
          <ManyChoice label="Gender" names={genderName} options={GENDERS} values={pairing.wishedGenders} onChange={(wishedGenders) => change({ wishedGenders })} />
          <RangeFields label="Age" value={wishedAge} onChange={setWishedAge} />
          <T style={{ color: color.soft }}>Nobody sees these wishes. They only decide who can become your Pair, and they count both ways.</T>
        </>
      ),
    },
    dating: {
      title: "What would you like?",
      missing: unless([!!dating.intent, "what you are looking for"]),
      content: (
        <>
          <Choice label="I’m looking for" names={datingIntentName} options={DATING_INTENTS} value={dating.intent} onChange={(intent) => changeDating({ intent })} />
          <T style={{ color: color.soft }}>You are only paired with someone whose answer goes with yours.</T>
        </>
      ),
    },
    body: {
      title: "You and your wishes",
      missing: unless([hasHeight, "your height, from 100 to 250 cm"], [!!dating.physique, "your body type"], ...wrongIn(wishedHeight, "a height", ...HEIGHTS)),
      content: (
        <>
          <Field label="Your height in cm" value={dating.height} keyboardType="number-pad" maxLength={3} placeholder="172"
            onChange={(height) => changeDating({ height: height.replace(/\D/g, "") })} />
          <Choice label="Your body type" names={physiqueName} options={PHYSIQUES} value={dating.physique} onChange={(physique) => changeDating({ physique })} />
          <RangeFields label="Wished height" unit=" (cm)" value={wishedHeight} onChange={setWishedHeight} />
          <ManyChoice label="Body type you wish for" names={physiqueName} options={PHYSIQUES} values={dating.wishedPhysiques} onChange={(wishedPhysiques) => changeDating({ wishedPhysiques })} />
        </>
      ),
    },
  };
  const { title, missing = [], content } = screens[step];

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 5 }]}>
      <StepPage index={index} count={steps.length} back={index ? "Back" : "Not now"} onBack={back} title={title} missing={missing} problem={problem}
        action={step === "consent" ? "Yes, I agree" : index === steps.length - 1 ? "Done" : "Next"} onNext={next}
        below={step === "consent" && <TextButton label="No, not now" onPress={onClose} />}>
        {content}
      </StepPage>
      {isExplaining && <AiExplanation about="pairing" onClose={() => setIsExplaining(false)} />}
    </View>
  );
}

function CardStep({ card, needsPhoto, onChange }: { card: Card; needsPhoto: boolean; onChange: (card: Card) => void }) {
  const demo = api.meetingDemo;
  const [problem, setProblem] = useState<string | null>(null);
  const pick = async () => {
    setProblem(null);
    try {
      const photo = await pickPhoto();
      if (photo) onChange({ ...card, photo });
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  return (
    <>
      <T>This is all that others see of you: your first name and one photo.</T>
      <View style={{ alignItems: "center", gap: 12 }}>
        <Portrait person={{ ...card, firstName: card.firstName || "?" }} size={132} />
        {canPickPhoto && <Chip label={card.photo ? "Another photo" : "Add your photo"} icon="plus" onPress={pick} />}
        {!!problem && <T as="strong" accessibilityRole="alert">{problem}</T>}
        {card.photo && !needsPhoto && <TextButton label="Without a photo" onPress={() => onChange({ ...card, photo: null })} />}
      </View>
      {demo && (
        <View style={styles.demo}>
          <T style={{ fontSize: 14, lineHeight: 19 }}>Demo: take a drawing instead. An own photo stays in this browser and is not uploaded.</T>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {demo.portraits.map((photo, i) => (
              <Pressable key={i} accessibilityRole="button" accessibilityLabel={`Drawing ${i + 1}`} aria-pressed={card.photo === photo} onPress={() => onChange({ ...card, photo })}
                style={[styles.drawing, card.photo === photo && { borderColor: color.accent }]}>
                <Portrait person={{ firstName: "", photo }} size={56} />
              </Pressable>
            ))}
          </View>
        </View>
      )}
      <Field label="Your first name" value={card.firstName} maxLength={40} autoComplete="given-name" onChange={(firstName) => onChange({ ...card, firstName })} />
      <T style={{ color: color.soft }}>{needsPhoto ? "Pairing needs a photo, so that you recognise each other." : "The photo is up to you. You can add it later."}</T>
    </>
  );
}

function AiHint({ isStandIn, onPress }: { isStandIn: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="An AI reads this to find who suits you. How it works" onPress={onPress} hitSlop={8}>
      <T style={{ fontSize: 14.5, lineHeight: 20 }}>Nobody sees this. An AI reads it to find who suits you. <T as="label" style={{ fontSize: 14.5, textDecorationLine: "underline" }}>How it works</T></T>
      {isStandIn && <T style={{ fontSize: 13.5, lineHeight: 18, color: color.soft }}>{TEST_SERVER_NOTE}</T>}
    </Pressable>
  );
}

/** Nothing picked means that it does not matter. */
function ManyChoice<V extends string>({ label, names, options, values, onChange }: {
  label: string; names: Record<V, string>; options: readonly V[]; values: V[]; onChange: (values: V[]) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <T as="label">{label}</T>
      <View style={optionList}>
        <Chip label="Doesn’t matter" spoken={`${label}: Doesn’t matter`} on={!values.length} onPress={() => onChange([])} />
        {options.map((option) => (
          <Chip key={option} label={names[option]} spoken={`${label}: ${names[option]}`} on={values.includes(option)}
            onPress={() => onChange(options.filter((other) => (other === option ? !values.includes(other) : values.includes(other))))} />
        ))}
      </View>
    </View>
  );
}

/** Two fields that start empty. Empty means that it does not matter, on either side. */
function RangeFields({ label, unit = "", value: { min, max }, onChange }: {
  label: string; unit?: string; value: RangeDraft; onChange: (value: RangeDraft) => void;
}) {
  const field = (end: "from" | "to", value: string, change: (value: string) => void) => (
    <View style={{ flex: 1 }}>
      <Field label={`${label} ${end}${unit}`} value={value} keyboardType="number-pad" maxLength={3} onChange={(text) => change(text.replace(/\D/g, ""))} />
    </View>
  );
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {field("from", min, (next) => onChange({ min: next, max }))}
        {field("to", max, (next) => onChange({ min, max: next }))}
      </View>
      <T style={{ color: color.soft, fontSize: 14.5, lineHeight: 20 }}>Leave empty what doesn’t matter.</T>
    </View>
  );
}

const styles = StyleSheet.create({
  demo: { borderWidth: 1.5, borderStyle: "dashed", borderColor: color.soft, borderRadius: 18, padding: 12, gap: 8 },
  drawing: { borderWidth: 3, borderColor: "transparent", borderRadius: 24, padding: 2 },
});
