import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { type Account, type MyProfile, RADII_KM } from "../data/api";
import { messageOf } from "../data/hooks";
import { GENDERS, type Gender } from "../data/meeting";
import { t } from "../i18n";
import { LANGUAGES } from "../languages";
import { CheckBox, Choice, optionList, StepPage, unless } from "../steps";
import { color } from "../theme";
import { Button, Chip, Field, Page, Rich, sidePadding, T, TextButton, TopLine, useBackButton } from "../ui";
import { DatingConsentText, datingConsentVersion } from "./DatingConsentText";
import { LanguageSwitch } from "./LanguageSwitch";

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
      setProblem(messageOf(error));
      return false;
    } finally {
      setIsBusy(false);
    }
  };
  return { problem, isBusy, run, forgetProblem: () => setProblem(null) };
}
const looksLikeEmail = (email: string) => /^\S+@\S+\.\S+$/.test(email.trim());

type Step = "sign_in" | "register" | "check_email" | "forgotten" | "reset_sent";

/** Signing in, or asking for a link: to confirm a new address, or to choose a new password. */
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
  const sendResetLink = async () => {
    if (!await run(() => account.requestPasswordReset({ email: email.trim() }))) return;
    // The forgotten one is of no use any more.
    setPassword("");
    setStep("reset_sent");
  };
  const emailField = (
    <Field label={t("signIn.email")} value={email} onChange={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
      autoComplete="email" maxLength={254} />
  );
  const alert = !!problem && <T as="strong" accessibilityRole="alert">{problem}</T>;

  if (step === "sign_in") {
    const isReady = looksLikeEmail(email) && !!password;
    return (
      <Entrance title={t(account.hasJustDeleted() ? "account.goodbye" : "signIn.title")}>
        {account.hasJustDeleted() && <T as="strong" aria-live="polite">{t("account.deleted")}</T>}
        {emailField}
        <Field label={t("signIn.password")} value={password} onChange={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" maxLength={200}
          onSubmitEditing={() => isReady && signIn()} />
        {alert}
        <Button title={t(isBusy ? "common.oneMoment" : "signIn.action")} disabled={!isReady || isBusy} onPress={signIn} />
        <TextButton label={t("signIn.forgotten")} onPress={() => goTo("forgotten")} />
        <TextButton label={t("signIn.newHere")} onPress={() => goTo("register")} />
        <LanguageSwitch onPick={forgetProblem} />
      </Entrance>
    );
  }
  const back = () => goTo("sign_in");
  if (step === "register") {
    return (
      <Entrance title={t("signIn.registerTitle")} onBack={back}>
        <T>{t("signIn.registerText")}</T>
        {emailField}
        {alert}
        <Button title={t(isBusy ? "common.oneMoment" : "signIn.sendLink")} disabled={!looksLikeEmail(email) || isBusy} onPress={sendLink} />
      </Entrance>
    );
  }
  if (step === "forgotten") {
    return (
      <Entrance title={t("signIn.resetTitle")} onBack={back}>
        <T>{t("signIn.resetText")}</T>
        {emailField}
        {alert}
        <Button title={t(isBusy ? "common.oneMoment" : "signIn.sendLink")} disabled={!looksLikeEmail(email) || isBusy} onPress={sendResetLink} />
      </Entrance>
    );
  }
  const isReset = step === "reset_sent";
  return (
    <Entrance title={t("signIn.sentTitle")} onBack={back}>
      <Rich text={isReset ? "signIn.resetSentText" : "signIn.sentText"} values={{ email: email.trim() }} />
      {isReset && <T>{t("signIn.resetNothing")}</T>}
      {account.isTestServer && <T style={styles.note}>{t("signIn.testServerEmail")}</T>}
      {alert}
      <Button title={t("signIn.goToSignIn")} onPress={back} />
      <TextButton label={t("signIn.sendAgain")} onPress={isReset ? sendResetLink : sendLink} />
    </Entrance>
  );
}

function Entrance({ title, onBack, children }: { title: string; onBack?: () => void; children: React.ReactNode }) {
  return (
    <Page tone="dates">
      {onBack && <View style={sidePadding}><TopLine back={t("signIn.action")} onBack={onBack} /></View>}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[sidePadding, { gap: 18, paddingTop: onBack ? 0 : 48, paddingBottom: 20 }]}>
          <T as="title">{title}</T>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </Page>
  );
}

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
    datingConsentTextVersion: agreesToDating ? datingConsentVersion() : null,
  }));
  const page = { index, count: STEPS, back: t(index ? "common.back" : "signIn.action"), onBack: back, problem, action: t("common.next"), onNext: () => setIndex(index + 1) };

  if (index === 0) {
    return (
      <StepPage {...page} title={t("newUser.aboutTitle")} missing={unless(
        [!!gender, t("newUser.missing.gender")], [yearOfBirth >= 1900 && yearOfBirth <= thisYear - 18, t("newUser.missing.year", { year: thisYear - 18 })], [isAdult, t("newUser.missing.adult")])}>
        <Choice label={t("newUser.iAm")} nameOf={(gender) => t(`newUser.gender.${gender}`)} options={GENDERS} value={gender} onChange={setGender} />
        <Field label={t("newUser.yearOfBirth")} value={year} onChange={(text) => setYear(text.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={4} />
        <CheckBox label={t("newUser.adult")} text={t("newUser.adultText")} isOn={isAdult} onChange={setIsAdult} />
        <T style={{ color: color.soft }}>{t("newUser.aboutHint")}</T>
      </StepPage>
    );
  }
  if (index === 1) {
    return (
      <StepPage {...page} title={t("newUser.townTitle")} missing={unless([!!town, t("newUser.missing.town")], [!!radius, t("newUser.missing.radius")])}>
        <TownField account={account} town={town} onChange={setTown} />
        <Choice label={t("newUser.howFar")} options={RADII_KM.map((km) => `${km}` as const)} value={radius} onChange={setRadius}
          nameOf={(km) => t("newUser.km", { km })} />
      </StepPage>
    );
  }
  if (index === 2) {
    const toggle = (code: string) => setLanguages(Object.keys(LANGUAGES).filter((other) => languages.includes(other) !== (other === code)));
    return (
      <StepPage {...page} title={t("newUser.languagesTitle")} missing={unless([languages.length > 0, t("newUser.missing.language")])}>
        <T>{t("newUser.languagesText")}</T>
        <View style={optionList}>
          {Object.entries(LANGUAGES).map(([code, name]) => <Chip key={code} label={name} on={languages.includes(code)} onPress={() => toggle(code)} />)}
        </View>
      </StepPage>
    );
  }
  return (
    <StepPage {...page} title={t("newUser.keepsTitle")} action={t(isBusy ? "common.oneMoment" : "newUser.create")} onNext={register}>
      <T>{t("newUser.keepsText")}</T>
      <View style={styles.dating}>
        <T as="heading">{t("newUser.datingTitle")}</T>
        <DatingConsentText />
        <CheckBox label={t("newUser.agree")} text={t("newUser.agreeText")} isOn={agreesToDating} onChange={setAgreesToDating} />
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
      (error: Error) => isCurrent && setProblem(messageOf(error)),
    ), 250);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [startsWith, town]);

  return (
    <View style={{ gap: 4 }}>
      <Field label={t("newUser.town")} value={typed} autoCorrect={false} maxLength={100} onChange={(text) => {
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
      )) : <T style={styles.region}>{t("newUser.noTown")}</T>)}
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
