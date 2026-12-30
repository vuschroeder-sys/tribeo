import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { type Account, type MyProfile, RADII_KM } from "../data/api";
import { GENDERS, type Gender } from "../data/meeting";
import { LANGUAGES } from "../languages";
import { CheckBox, Choice, optionList, StepPage, unless } from "../steps";
import { color } from "../theme";
import { Button, Chip, Field, Page, sidePadding, T, TextButton, TopLine, useBackButton } from "../ui";
import { DATING_CONSENT_VERSION, DatingConsentText } from "./DatingConsentText";

/** Runs one request at a time. Tells whether it worked; what went wrong is in `problem`. */
function useRequest() {
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const run = async (request: () => Promise<unknown>) => {
    if (isBusy) return false;
    setIsBusy(true);
    setProblem(null);
    try {
      await request();
      return true;
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Something went wrong.");
      return false;
    } finally {
      setIsBusy(false);
    }
  };
  return { problem, isBusy, run, forgetProblem: () => setProblem(null) };
}
const looksLikeEmail = (email: string) => /^\S+@\S+\.\S+$/.test(email.trim());

type Step = "sign_in" | "register" | "check_email";

/** Signing in, or asking for a link to confirm a new address. */
export function SignInScreens({ account }: { account: Account }) {
  const [step, setStep] = useState<Step>("sign_in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { problem, isBusy, run, forgetProblem } = useRequest();
  const goTo = (next: Step) => {
    forgetProblem();
    setStep(next);
  };
  const signIn = () => run(() => account.signIn({ email: email.trim(), password }));
  const sendLink = async () => {
    if (await run(() => account.registerLogin({ email: email.trim() }))) setStep("check_email");
  };
  const emailField = (
    <Field label="Your email address" value={email} onChange={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
      autoComplete="email" maxLength={254} />
  );
  const alert = !!problem && <T as="strong" accessibilityRole="alert">{problem}</T>;

  if (step === "sign_in") {
    const isReady = looksLikeEmail(email) && !!password;
    return (
      <Entrance title={"Good to\nsee you"}>
        {emailField}
        <Field label="Your password" value={password} onChange={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" maxLength={200}
          onSubmitEditing={() => isReady && signIn()} />
        {alert}
        <Button title={isBusy ? "One moment …" : "Sign in"} disabled={!isReady || isBusy} onPress={signIn} />
        <TextButton label="I’m new here" onPress={() => goTo("register")} />
      </Entrance>
    );
  }
  const back = () => goTo("sign_in");
  if (step === "register") {
    return (
      <Entrance title={"Nice that\nyou’re here"} onBack={back}>
        <T>We send you a link to confirm your address. There you choose your password.</T>
        {emailField}
        {alert}
        <Button title={isBusy ? "One moment …" : "Send me the link"} disabled={!looksLikeEmail(email) || isBusy} onPress={sendLink} />
      </Entrance>
    );
  }
  return (
    <Entrance title={"Check\nyour email"} onBack={back}>
      <T>We wrote to <T as="strong">{email.trim()}</T>. Open the link in that email and choose your password. Then come back and sign in.</T>
      {!!account.emailNote && <T style={styles.note}>{account.emailNote}</T>}
      {alert}
      <Button title="Go to sign in" onPress={back} />
      <TextButton label="Send the link again" onPress={sendLink} />
    </Entrance>
  );
}

function Entrance({ title, onBack, children }: { title: string; onBack?: () => void; children: React.ReactNode }) {
  return (
    <Page tone="dates">
      {onBack && <View style={sidePadding}><TopLine back="Sign in" onBack={onBack} /></View>}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[sidePadding, { gap: 18, paddingTop: onBack ? 0 : 48, paddingBottom: 20 }]}>
          <T as="title">{title}</T>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </Page>
  );
}

const genderName: Record<Gender, string> = { female: "Woman", male: "Man", divers: "Divers" };
const STEPS = 4;

/** The four things every User gives, and the one consent screen. */
export function NewUserScreen({ account }: { account: Account }) {
  const [index, setIndex] = useState(0);
  const [isAdult, setIsAdult] = useState(false);
  const [gender, setGender] = useState<Gender | null>(null);
  const [year, setYear] = useState("");
  const [town, setTown] = useState<MyProfile["town"] | null>(null);
  const [radius, setRadius] = useState<`${(typeof RADII_KM)[number]}` | null>(null);
  const [languages, setLanguages] = useState<string[]>([]);
  const [agreesToDating, setAgreesToDating] = useState(false);
  const { problem, isBusy, run } = useRequest();
  const back = () => (index ? setIndex(index - 1) : account.signOut());
  useBackButton(back);

  const thisYear = new Date().getFullYear();
  const yearOfBirth = Number(year);
  const register = () => run(() => account.registerUser({
    declaresAdult: true, gender: gender!, yearOfBirth, languages, townId: town!.id, radiusKm: Number(radius) as (typeof RADII_KM)[number],
    datingConsentTextVersion: agreesToDating ? DATING_CONSENT_VERSION : null,
  }));
  const page = { index, count: STEPS, back: index ? "Back" : "Sign in", onBack: back, problem, action: "Next", onNext: () => setIndex(index + 1) };

  if (index === 0) {
    return (
      <StepPage {...page} title="About you" missing={unless(
        [!!gender, "your gender"], [yearOfBirth >= 1900 && yearOfBirth <= thisYear - 18, `your year of birth, up to ${thisYear - 18}`], [isAdult, "that you are 18 or older"])}>
        <Choice label="I am" names={genderName} options={GENDERS} value={gender} onChange={setGender} />
        <Field label="Year of birth" value={year} onChange={(text) => setYear(text.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={4} />
        <CheckBox label="I am 18 or older" text="I am 18 or older." isOn={isAdult} onChange={setIsAdult} />
        <T style={{ color: color.soft }}>No other User sees this. Tribeo uses it to leave out Events that are not meant for you.</T>
      </StepPage>
    );
  }
  if (index === 1) {
    return (
      <StepPage {...page} title="Where do you go out?" missing={unless([!!town, "your town"], [!!radius, "how far you would go"])}>
        <TownField account={account} town={town} onChange={setTown} />
        <Choice label="How far would you go?" options={RADII_KM.map((km) => `${km}` as const)} value={radius} onChange={setRadius}
          names={Object.fromEntries(RADII_KM.map((km) => [km, `${km} km`])) as Record<`${(typeof RADII_KM)[number]}`, string>} />
      </StepPage>
    );
  }
  if (index === 2) {
    const toggle = (code: string) => setLanguages(Object.keys(LANGUAGES).filter((other) => languages.includes(other) !== (other === code)));
    return (
      <StepPage {...page} title="Which languages do you speak?" missing={unless([languages.length > 0, "at least one language"])}>
        <T>You see Events in these languages.</T>
        <View style={optionList}>
          {Object.entries(LANGUAGES).map(([code, name]) => <Chip key={code} label={name} on={languages.includes(code)} onPress={() => toggle(code)} />)}
        </View>
      </StepPage>
    );
  }
  return (
    <StepPage {...page} title="What Tribeo keeps" action={isBusy ? "One moment …" : "Create my account"} onNext={register}>
      <T>To show you Events, Tribeo needs your gender, your year of birth, your town with the distance, and your languages. Nothing about your searches is kept.</T>
      <View style={styles.dating}>
        <T as="heading">Dating, only if you like</T>
        <DatingConsentText />
        <CheckBox label="I agree to this for dating" text="I agree to this for dating. I can also decide later." isOn={agreesToDating} onChange={setAgreesToDating} />
      </View>
    </StepPage>
  );
}

/** Suggests towns while typing. Only a town from the list can be picked. */
function TownField({ account, town, onChange }: { account: Account; town: MyProfile["town"] | null; onChange: (town: MyProfile["town"] | null) => void }) {
  const [typed, setTyped] = useState(town?.name ?? "");
  const [found, setFound] = useState<{ for: string; towns: MyProfile["town"][] } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const startsWith = typed.trim();
  useEffect(() => {
    if (town || startsWith.length < 2) return;
    let isCurrent = true;
    // Waits for a pause in typing.
    const timer = setTimeout(() => account.findTowns({ startsWith }).then(
      ({ towns }) => {
        if (!isCurrent) return;
        setFound({ for: startsWith, towns });
        setProblem(null);
      },
      (error: Error) => isCurrent && setProblem(error.message),
    ), 250);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [startsWith, town]);

  return (
    <View style={{ gap: 4 }}>
      <Field label="Your town" value={typed} autoCorrect={false} maxLength={100} onChange={(text) => {
        setTyped(text);
        onChange(null);
      }} />
      {town && <T style={styles.region}>{town.region}</T>}
      {!town && startsWith.length >= 2 && found?.for === startsWith && (found.towns.length ? found.towns.slice(0, 6).map((option) => (
        <Pressable key={option.id} accessibilityRole="button" accessibilityLabel={`${option.name}, ${option.region}`} style={styles.town} onPress={() => {
          setTyped(option.name);
          onChange(option);
        }}>
          <T as="strong">{option.name}</T>
          <T style={{ fontSize: 14, lineHeight: 18 }}>{option.region}</T>
        </Pressable>
      )) : <T style={styles.region}>No town in the list begins like this.</T>)}
      {!!problem && <T as="strong" accessibilityRole="alert">{problem}</T>}
    </View>
  );
}

const styles = StyleSheet.create({
  note: { borderWidth: 1.5, borderStyle: "dashed", borderColor: color.soft, borderRadius: 18, padding: 12, fontSize: 14, lineHeight: 19 },
  dating: { backgroundColor: color.sheet, borderRadius: 24, padding: 16, gap: 10 },
  region: { paddingHorizontal: 16, color: color.soft },
  town: { minHeight: 48, justifyContent: "center", paddingHorizontal: 16, borderBottomWidth: 1.5, borderBottomColor: color.line },
});
