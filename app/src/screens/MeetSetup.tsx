import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useStore } from "../data/hooks";
import { api } from "../data/index";
import {
  type Card, DATING_INTENTS, type DatingIntent, type DatingSection, EDUCATIONS, GENDERS, type MeetingProfile, type PairingProfile, type Physique,
  PHYSIQUES, type Range, RELATIONSHIPS,
} from "../data/meeting";
import { t } from "../i18n";
import { canPickPhoto, pickPhoto } from "../photo";
import { Choice, optionList, StepPage, unless } from "../steps";
import { color } from "../theme";
import { Chip, Field, Portrait, T, TextButton, useBackButton } from "../ui";
import { AiExplanation } from "./AiExplanation";
import { DATING_CONSENT_VERSION, DatingConsentText } from "./DatingConsentText";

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
/** What is wrong with a typed range, if anything. An empty side is fine. */
const isPossible = (draft: RangeDraft, [least, most]: readonly [number, number]) =>
  Object.values(toRange(draft)).every((value) => value === null || (value >= least && value <= most));
const isInOrder = (draft: RangeDraft) => {
  const { min, max } = toRange(draft);
  return min === null || max === null || min <= max;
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

  const heights = { least: HEIGHTS[0], most: HEIGHTS[1] };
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
      title: t("setup.cardTitle"),
      missing: unless([!!card.firstName.trim(), t("setup.missing.firstName")], [!needsPhoto || !!card.photo, t("setup.missing.photo")]),
      content: <CardStep card={card} needsPhoto={needsPhoto} onChange={setCard} />,
    },
    consent: {
      title: t("setup.consentTitle"),
      content: <DatingConsentText />,
    },
    who: {
      title: t("setup.whoTitle"),
      missing: unless([!!pairing.whoAreYou.trim(), t("setup.missing.who")]),
      content: (
        <>
          <Field label={t("setup.who")} lines={6} maxLength={500} autoFocus value={pairing.whoAreYou} onChange={(whoAreYou) => change({ whoAreYou })}
            placeholder={t("setup.whoExample")} />
          <AiHint isStandIn={profile.judgedBy === "stand_in"} onPress={() => setIsExplaining(true)} />
        </>
      ),
    },
    looking: {
      title: t("setup.lookingTitle"),
      missing: unless([!!pairing.lookingFor.trim(), t("setup.missing.looking")]),
      content: (
        <>
          <Field label={t("setup.looking")} lines={4} maxLength={500} value={pairing.lookingFor} onChange={(lookingFor) => change({ lookingFor })}
            placeholder={t("setup.lookingExample")} />
          <Field label={t("setup.notLooking")} lines={3} maxLength={300} value={pairing.notLookingFor} onChange={(notLookingFor) => change({ notLookingFor })}
            placeholder={t("setup.notLookingExample")} />
          <AiHint isStandIn={profile.judgedBy === "stand_in"} onPress={() => setIsExplaining(true)} />
        </>
      ),
    },
    life: {
      title: t("setup.lifeTitle"),
      content: (
        <>
          <Field label={t("setup.interests")} lines={3} maxLength={200} value={pairing.interests} onChange={(interests) => change({ interests })}
            placeholder={t("setup.interestsExample")} />
          <Field label={t("setup.job")} maxLength={100} value={pairing.job} onChange={(job) => change({ job })} placeholder={t("setup.jobExample")} />
          <Field label={t("setup.industry")} maxLength={100} value={pairing.industry} onChange={(industry) => change({ industry })} placeholder={t("setup.industryExample")} />
          <AiHint isStandIn={profile.judgedBy === "stand_in"} onPress={() => setIsExplaining(true)} />
        </>
      ),
    },
    family: {
      title: t("setup.familyTitle"),
      missing: unless([!!pairing.relationship, t("setup.missing.relationship")], [pairing.hasChildren !== null, t("setup.missing.children")]),
      content: (
        <>
          <Choice label={t("setup.relationship")} nameOf={(option) => t(`setup.relationships.${option}`)} options={RELATIONSHIPS} value={pairing.relationship} onChange={(relationship) => change({ relationship })} />
          <Choice label={t("setup.children")} nameOf={(option) => t(`setup.childrenAnswer.${option}`)} options={["no", "yes"]}
            value={pairing.hasChildren === null ? null : pairing.hasChildren ? "yes" : "no"}
            onChange={(answer) => change({ hasChildren: answer === null ? null : answer === "yes" })} />
          <Choice label={t("setup.education")} nameOf={(option) => t(`setup.educations.${option}`)} options={EDUCATIONS} value={pairing.education} onChange={(education) => change({ education })} />
          <AiHint isStandIn={profile.judgedBy === "stand_in"} onPress={() => setIsExplaining(true)} />
        </>
      ),
    },
    wishes: {
      title: t("setup.wishesTitle"),
      missing: unless(
        [isPossible(wishedAge, AGES), t("setup.missing.age", { least: AGES[0], most: AGES[1] })], [isInOrder(wishedAge), t("setup.missing.ageOrder")]),
      content: (
        <>
          <ManyChoice label={t("setup.gender")} nameOf={(option) => t(`setup.genders.${option}`)} options={GENDERS} values={pairing.wishedGenders} onChange={(wishedGenders) => change({ wishedGenders })} />
          <RangeFields from={t("setup.ageFrom")} to={t("setup.ageTo")} value={wishedAge} onChange={setWishedAge} />
          <T style={{ color: color.soft }}>{t("setup.wishesText")}</T>
        </>
      ),
    },
    dating: {
      title: t("setup.datingTitle"),
      missing: unless([!!dating.intent, t("setup.missing.looking")]),
      content: (
        <>
          <Choice label={t("setup.datingIntent")} nameOf={(option) => t(`setup.datingIntents.${option}`)} options={DATING_INTENTS} value={dating.intent} onChange={(intent) => changeDating({ intent })} />
          <T style={{ color: color.soft }}>{t("setup.datingText")}</T>
        </>
      ),
    },
    body: {
      title: t("setup.bodyTitle"),
      missing: unless(
        [hasHeight, t("setup.missing.height", heights)], [!!dating.physique, t("setup.missing.physique")],
        [isPossible(wishedHeight, HEIGHTS), t("setup.missing.wishedHeight", heights)], [isInOrder(wishedHeight), t("setup.missing.heightOrder")]),
      content: (
        <>
          <Field label={t("setup.height")} value={dating.height} keyboardType="number-pad" maxLength={3} placeholder="172"
            onChange={(height) => changeDating({ height: height.replace(/\D/g, "") })} />
          <Choice label={t("setup.physique")} nameOf={(option) => t(`setup.physiques.${option}`)} options={PHYSIQUES} value={dating.physique} onChange={(physique) => changeDating({ physique })} />
          <RangeFields from={t("setup.heightFrom")} to={t("setup.heightTo")} value={wishedHeight} onChange={setWishedHeight} />
          <ManyChoice label={t("setup.wishedPhysique")} nameOf={(option) => t(`setup.physiques.${option}`)} options={PHYSIQUES} values={dating.wishedPhysiques} onChange={(wishedPhysiques) => changeDating({ wishedPhysiques })} />
        </>
      ),
    },
  };
  const { title, missing = [], content } = screens[step];

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 5 }]}>
      <StepPage index={index} count={steps.length} back={t(index ? "common.back" : "setup.notNow")} onBack={back} title={title} missing={missing} problem={problem}
        action={t(step === "consent" ? "setup.agree" : index === steps.length - 1 ? "common.done" : "common.next")} onNext={next}
        below={step === "consent" && <TextButton label={t("setup.disagree")} onPress={onClose} />}>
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
    } catch {
      setProblem(t("common.photoUnreadable"));
    }
  };
  return (
    <>
      <T>{t("setup.cardText")}</T>
      <View style={{ alignItems: "center", gap: 12 }}>
        <Portrait person={{ ...card, firstName: card.firstName || "?" }} size={132} />
        {canPickPhoto && <Chip label={t(card.photo ? "setup.anotherPhoto" : "setup.addPhoto")} icon="plus" onPress={pick} />}
        {!!problem && <T as="strong" accessibilityRole="alert">{problem}</T>}
        {card.photo && !needsPhoto && <TextButton label={t("setup.withoutPhoto")} onPress={() => onChange({ ...card, photo: null })} />}
      </View>
      {demo && (
        <View style={styles.demo}>
          <T style={{ fontSize: 14, lineHeight: 19 }}>{t("setup.demoPhoto")}</T>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {demo.portraits.map((photo, i) => (
              <Pressable key={i} accessibilityRole="button" accessibilityLabel={t("setup.drawing", { number: i + 1 })} aria-pressed={card.photo === photo} onPress={() => onChange({ ...card, photo })}
                style={[styles.drawing, card.photo === photo && { borderColor: color.accent }]}>
                <Portrait person={{ firstName: "", photo }} size={56} />
              </Pressable>
            ))}
          </View>
        </View>
      )}
      <Field label={t("setup.firstName")} value={card.firstName} maxLength={40} autoComplete="given-name" onChange={(firstName) => onChange({ ...card, firstName })} />
      <T style={{ color: color.soft }}>{t(needsPhoto ? "setup.photoNeeded" : "setup.photoOptional")}</T>
    </>
  );
}

function AiHint({ isStandIn, onPress }: { isStandIn: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${t("setup.aiHint")} ${t("ai.title")}`} onPress={onPress} hitSlop={8}>
      <T style={{ fontSize: 14.5, lineHeight: 20 }}>{t("setup.aiHint")} <T as="label" style={{ fontSize: 14.5, textDecorationLine: "underline" }}>{t("ai.title")}</T></T>
      {isStandIn && <T style={{ fontSize: 13.5, lineHeight: 18, color: color.soft }}>{t("ai.testServer")}</T>}
    </Pressable>
  );
}

/** Nothing picked means that it does not matter. */
function ManyChoice<V extends string>({ label, nameOf, options, values, onChange }: {
  label: string; nameOf: (option: V) => string; options: readonly V[]; values: V[]; onChange: (values: V[]) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <T as="label">{label}</T>
      <View style={optionList}>
        <Chip label={t("setup.doesntMatter")} spoken={`${label}: ${t("setup.doesntMatter")}`} on={!values.length} onPress={() => onChange([])} />
        {options.map((option) => (
          <Chip key={option} label={nameOf(option)} spoken={`${label}: ${nameOf(option)}`} on={values.includes(option)}
            onPress={() => onChange(options.filter((other) => (other === option ? !values.includes(other) : values.includes(other))))} />
        ))}
      </View>
    </View>
  );
}

/** Two fields that start empty. Empty means that it does not matter, on either side. */
function RangeFields({ from, to, value: { min, max }, onChange }: {
  /** The labels of the two fields. */
  from: string; to: string; value: RangeDraft; onChange: (value: RangeDraft) => void;
}) {
  const field = (label: string, value: string, change: (value: string) => void) => (
    <View style={{ flex: 1 }}>
      <Field label={label} value={value} keyboardType="number-pad" maxLength={3} onChange={(text) => change(text.replace(/\D/g, ""))} />
    </View>
  );
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {field(from, min, (next) => onChange({ min: next, max }))}
        {field(to, max, (next) => onChange({ min, max: next }))}
      </View>
      <T style={{ color: color.soft, fontSize: 14.5, lineHeight: 20 }}>{t("setup.leaveEmpty")}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  demo: { borderWidth: 1.5, borderStyle: "dashed", borderColor: color.soft, borderRadius: 18, padding: 12, gap: 8 },
  drawing: { borderWidth: 3, borderColor: "transparent", borderRadius: 24, padding: 2 },
});
