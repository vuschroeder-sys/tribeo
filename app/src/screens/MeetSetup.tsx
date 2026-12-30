import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useStore } from "../data/hooks";
import { api } from "../data/index";
import {
  type Card, DATING_INTENTS, type DatingIntent, type DatingSection, type Education, EDUCATIONS, type Gender, GENDERS, type MeetingProfile,
  type PairingProfile, type Physique, PHYSIQUES, type Range, type Relationship, RELATIONSHIPS,
} from "../data/meeting";
import { canPickPhoto, pickPhoto } from "../photo";
import { color } from "../theme";
import { Button, Chip, Field, Icon, Page, Portrait, sidePadding, StillMissing, T, TextButton, TopLine, useBackButton } from "../ui";
import { AiExplanation } from "./AiExplanation";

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

/** What is missing, out of pairs of "is it there?" and its name. */
const unless = (...needs: [isThere: boolean, name: string][]) => needs.flatMap(([isThere, name]) => (isThere ? [] : [name]));

const NO_RANGE: Range = { min: null, max: null };
const EMPTY_PAIRING: PairingProfile = {
  whoAreYou: "", lookingFor: "", notLookingFor: "", interests: "", job: "", industry: "",
  relationship: null, hasChildren: null, education: null, wishedGenders: [], wishedAge: NO_RANGE,
};
type DatingDraft = Omit<DatingSection, "intent" | "physique" | "heightCm"> & { intent: DatingIntent | null; physique: Physique | null; height: string };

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
    intent: null, physique: null, wishedHeightCm: NO_RANGE, wishedPhysiques: [], ...profile.dating, height: `${profile.dating?.heightCm ?? ""}`,
  });
  const [isExplaining, setIsExplaining] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { group, step } = steps[index]!;

  const change = (part: Partial<PairingProfile>) => setPairing({ ...pairing, ...part });
  const changeDating = (part: Partial<DatingDraft>) => setDating({ ...dating, ...part });
  const back = () => (index ? setIndex(index - 1) : onClose());
  useBackButton(back);

  const heightCm = Number(dating.height);
  const hasHeight = heightCm >= 100 && heightCm <= 250;
  const save = () => run((api) => {
    if (group === "card") return api.saveCard({ ...card, firstName: card.firstName.trim() });
    if (group === "consent") return api.giveDatingConsent({});
    if (group === "pairing") return api.savePairingProfile(pairing);
    const { height, intent, physique, ...rest } = dating;
    return api.saveDatingSection({ ...rest, intent: intent!, physique: physique!, heightCm });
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
      content: (
        <>
          <T>What you look for in dating says a lot about you. So Tribeo asks for your consent first, only for this.</T>
          <T><T as="strong">If you agree,</T> Tribeo keeps your answers to a few dating questions and uses them only to find you a Pair for dating.</T>
          <T><T as="strong">Who sees them:</T> no other User. The person you are paired with sees your first name and photo.</T>
          <T><T as="strong">You can change your mind</T> at any time under “Your details”. That deletes your dating answers and ends your dating Pairs. Everything else stays.</T>
        </>
      ),
    },
    who: {
      title: "Who are you?",
      missing: unless([!!pairing.whoAreYou.trim(), "a few words about you"]),
      content: (
        <>
          <Field label="Tell it like you would to a friend" lines={6} autoFocus value={pairing.whoAreYou} onChange={(whoAreYou) => change({ whoAreYou })}
            placeholder="Ich bin neu in der Stadt, lache gern und brauche morgens zuerst einen Kaffee …" />
          <AiHint onPress={() => setIsExplaining(true)} />
        </>
      ),
    },
    looking: {
      title: "Whom would you like to meet?",
      missing: unless([!!pairing.lookingFor.trim(), "what you are looking for"]),
      content: (
        <>
          <Field label="What are you looking for?" lines={4} value={pairing.lookingFor} onChange={(lookingFor) => change({ lookingFor })}
            placeholder="Jemanden für Konzerte und lange Spaziergänge" />
          <Field label="And what not?" lines={3} value={pairing.notLookingFor} onChange={(notLookingFor) => change({ notLookingFor })}
            placeholder="Keine Partys bis morgens" />
          <AiHint onPress={() => setIsExplaining(true)} />
        </>
      ),
    },
    life: {
      title: "What fills your days?",
      content: (
        <>
          <Field label="What do you like doing?" lines={3} value={pairing.interests} onChange={(interests) => change({ interests })}
            placeholder="Kochen, Klettern, alte Filme" />
          <Field label="Your job" value={pairing.job} onChange={(job) => change({ job })} placeholder="Ergotherapeutin" />
          <Field label="Your field of work" value={pairing.industry} onChange={(industry) => change({ industry })} placeholder="Gesundheit" />
          <AiHint onPress={() => setIsExplaining(true)} />
        </>
      ),
    },
    family: {
      title: "Your life right now",
      content: (
        <>
          <Choice label="Relationship" names={relationshipName} options={RELATIONSHIPS} value={pairing.relationship} onChange={(relationship) => change({ relationship })} />
          <Choice label="Children" names={{ no: "None", yes: "Yes" }} options={["no", "yes"]}
            value={pairing.hasChildren === null ? null : pairing.hasChildren ? "yes" : "no"}
            onChange={(answer) => change({ hasChildren: answer === null ? null : answer === "yes" })} />
          <Choice label="Education, if you like" names={educationName} options={EDUCATIONS} value={pairing.education} onChange={(education) => change({ education })} />
          <AiHint onPress={() => setIsExplaining(true)} />
        </>
      ),
    },
    wishes: {
      title: "Who should it be?",
      content: (
        <>
          <ManyChoice label="Gender" names={genderName} options={GENDERS} values={pairing.wishedGenders} onChange={(wishedGenders) => change({ wishedGenders })} />
          <RangeChoice label="Age" unit="" from={18} to={99} step={1} start={[30, 45]} value={pairing.wishedAge} onChange={(wishedAge) => change({ wishedAge })} />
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
      missing: unless([hasHeight, "your height, from 100 to 250 cm"], [!!dating.physique, "your body type"]),
      content: (
        <>
          <Field label="Your height in cm" value={dating.height} keyboardType="number-pad" maxLength={3} placeholder="172"
            onChange={(height) => changeDating({ height: height.replace(/\D/g, "") })} />
          <Choice label="Your body type" names={physiqueName} options={PHYSIQUES} value={dating.physique} onChange={(physique) => changeDating({ physique })} />
          <RangeChoice label="Height you wish for" unit=" cm" from={140} to={215} step={5} start={[165, 190]} value={dating.wishedHeightCm} onChange={(wishedHeightCm) => changeDating({ wishedHeightCm })} />
          <ManyChoice label="Body type you wish for" names={physiqueName} options={PHYSIQUES} values={dating.wishedPhysiques} onChange={(wishedPhysiques) => changeDating({ wishedPhysiques })} />
        </>
      ),
    },
  };
  const { title, missing = [], content } = screens[step];

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 5 }]}>
      <Page tone="categories">
        <View style={sidePadding}>
          <TopLine back={index ? "Back" : "Not now"} onBack={back} />
          {steps.length > 1 && (
            <View style={styles.progress} role="progressbar" aria-valuenow={index + 1} aria-valuemax={steps.length} aria-label={`Step ${index + 1} of ${steps.length}`}>
              {steps.map((_, i) => <View key={i} style={[styles.dot, i <= index && { backgroundColor: color.accent }]} />)}
            </View>
          )}
        </View>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView key={step} keyboardShouldPersistTaps="handled" contentContainerStyle={[sidePadding, { gap: 18, paddingBottom: 20 }]}>
            <T as="title" style={{ fontSize: 33, lineHeight: 35 }}>{title}</T>
            {content}
          </ScrollView>
          <View style={[sidePadding, { paddingVertical: 12 }]}>
            {!!problem && <T as="strong" accessibilityRole="alert" style={{ textAlign: "center", marginBottom: 8 }}>{problem}</T>}
            <StillMissing what={missing} />
            <Button title={step === "consent" ? "Yes, I agree" : index === steps.length - 1 ? "Done" : "Next"} disabled={missing.length > 0} onPress={next} />
            {step === "consent" && <TextButton label="No, not now" onPress={onClose} />}
          </View>
        </KeyboardAvoidingView>
      </Page>
      {isExplaining && <AiExplanation about="pairing" onClose={() => setIsExplaining(false)} />}
    </View>
  );
}

function CardStep({ card, needsPhoto, onChange }: { card: Card; needsPhoto: boolean; onChange: (card: Card) => void }) {
  const demo = api.meetingDemo;
  const pick = async () => {
    const photo = await pickPhoto();
    if (photo) onChange({ ...card, photo });
  };
  return (
    <>
      <T>This is all that others see of you: your first name and one photo.</T>
      <View style={{ alignItems: "center", gap: 12 }}>
        <Portrait person={{ ...card, firstName: card.firstName || "?" }} size={132} />
        {canPickPhoto && <Chip label={card.photo ? "Another photo" : "Add your photo"} icon="plus" onPress={pick} />}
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

function AiHint({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="An AI reads this to find who suits you. How it works" onPress={onPress} hitSlop={8}>
      <T style={{ fontSize: 14.5, lineHeight: 20 }}>Nobody sees this. An AI reads it to find who suits you. <T as="label" style={{ fontSize: 14.5, textDecorationLine: "underline" }}>How it works</T></T>
    </Pressable>
  );
}

function Choice<V extends string>({ label, names, options, value, onChange }: {
  label: string; names: Record<V, string>; options: readonly V[]; value: V | null; onChange: (value: V | null) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <T as="label">{label}</T>
      <View style={styles.options}>
        {options.map((option) => (
          <Chip key={option} label={names[option]} spoken={`${label}: ${names[option]}`} on={value === option} onPress={() => onChange(value === option ? null : option)} />
        ))}
      </View>
    </View>
  );
}

/** Nothing picked means that it does not matter. */
function ManyChoice<V extends string>({ label, names, options, values, onChange }: {
  label: string; names: Record<V, string>; options: readonly V[]; values: V[]; onChange: (values: V[]) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <T as="label">{label}</T>
      <View style={styles.options}>
        <Chip label="Doesn’t matter" spoken={`${label}: Doesn’t matter`} on={!values.length} onPress={() => onChange([])} />
        {options.map((option) => (
          <Chip key={option} label={names[option]} spoken={`${label}: ${names[option]}`} on={values.includes(option)}
            onPress={() => onChange(options.filter((other) => (other === option ? !values.includes(other) : values.includes(other))))} />
        ))}
      </View>
    </View>
  );
}

function RangeChoice({ label, unit, from, to, step, start, value: { min, max }, onChange }: {
  label: string; unit: string; from: number; to: number; step: number; start: [number, number]; value: Range; onChange: (value: Range) => void;
}) {
  const isSet = min !== null && max !== null;
  return (
    <View style={{ gap: 8 }}>
      <T as="label">{label}</T>
      <View style={styles.options}>
        <Chip label="Doesn’t matter" spoken={`${label}: Doesn’t matter`} on={!isSet} onPress={() => onChange(NO_RANGE)} />
        {!isSet && <Chip label="From … to …" spoken={`${label}: From to`} onPress={() => onChange({ min: start[0], max: start[1] })} />}
      </View>
      {isSet && (
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Stepper label={`${label} from`} unit={unit} value={min} least={from} most={max} step={step} onChange={(value) => onChange({ min: value, max })} />
          <Stepper label={`${label} to`} unit={unit} value={max} least={min} most={to} step={step} onChange={(value) => onChange({ min, max: value })} />
        </View>
      )}
    </View>
  );
}

function Stepper({ label, unit, value, least, most, step, onChange }: {
  label: string; unit: string; value: number; least: number; most: number; step: number; onChange: (value: number) => void;
}) {
  const button = (icon: "minus" | "plus", next: number) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${icon === "plus" ? "more" : "less"}`} disabled={next < least || next > most}
      onPress={() => onChange(next)} style={[styles.step, (next < least || next > most) && { opacity: 0.35 }]}>
      <Icon name={icon} size={18} weight={2.8} />
    </Pressable>
  );
  return (
    <View style={styles.stepper}>
      {button("minus", value - step)}
      <T as="strong" aria-live="polite">{value}{unit}</T>
      {button("plus", value + step)}
    </View>
  );
}

const styles = StyleSheet.create({
  progress: { flexDirection: "row", gap: 6, marginBottom: 14 },
  dot: { flex: 1, height: 6, borderRadius: 3, backgroundColor: color.range },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  demo: { borderWidth: 1.5, borderStyle: "dashed", borderColor: color.soft, borderRadius: 18, padding: 12, gap: 8 },
  drawing: { borderWidth: 3, borderColor: "transparent", borderRadius: 24, padding: 2 },
  stepper: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 24, backgroundColor: color.onAccent },
  step: { width: 46, height: 46, alignItems: "center", justifyContent: "center" },
});
