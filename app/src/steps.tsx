import type { PropsWithChildren, ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { t } from "./i18n";
import { color } from "./theme";
import { Button, Chip, Icon, Page, sidePadding, StillMissing, T, titleSize, TopLine } from "./ui";

/** One step of several questions: progress on top, one button at the bottom that names what is missing. */
export function StepPage({ index, count, back, onBack, title, missing = [], problem, action, onNext, below, children }: PropsWithChildren<{
  index: number; count: number; back: string; onBack: () => void; title: string; missing?: string[]; problem: string | null;
  action: string; onNext: () => void; below?: ReactNode;
}>) {
  return (
    <Page tone="categories">
      <View style={sidePadding}>
        <TopLine back={back} onBack={onBack} />
        {count > 1 && (
          <View style={styles.progress} role="progressbar" aria-valuenow={index + 1} aria-valuemax={count} aria-label={t("common.stepOf", { step: index + 1, count })}>
            {Array.from({ length: count }, (_, i) => <View key={i} style={[styles.dot, i <= index && { backgroundColor: color.accent }]} />)}
          </View>
        )}
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {/* A new key starts each step at the top. */}
        <ScrollView key={index} keyboardShouldPersistTaps="handled" contentContainerStyle={[sidePadding, { gap: 18, paddingBottom: 20 }]}>
          <T as="title" style={titleSize(title, 33)}>{title}</T>
          {children}
        </ScrollView>
        <View style={[sidePadding, { paddingVertical: 12 }]}>
          {!!problem && <T as="strong" accessibilityRole="alert" style={{ textAlign: "center", marginBottom: 8 }}>{problem}</T>}
          <StillMissing what={missing} />
          <Button title={action} disabled={missing.length > 0} onPress={onNext} />
          {below}
        </View>
      </KeyboardAvoidingView>
    </Page>
  );
}

/** What is missing, out of pairs of "is it there?" and its name. */
export const unless = (...needs: [isThere: boolean, name: string][]) => needs.flatMap(([isThere, name]) => (isThere ? [] : [name]));

export function Choice<V extends string>({ label, nameOf, options, value, onChange }: {
  label: string; nameOf: (option: V) => string; options: readonly V[]; value: V | null; onChange: (value: V | null) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <T as="label">{label}</T>
      <View style={optionList}>
        {options.map((option) => (
          <Chip key={option} label={nameOf(option)} spoken={`${label}: ${nameOf(option)}`} on={value === option} onPress={() => onChange(value === option ? null : option)} />
        ))}
      </View>
    </View>
  );
}

export function CheckBox({ label, text, isOn, onChange }: { label: string; text: string; isOn: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <Pressable role="checkbox" aria-checked={isOn} accessibilityLabel={label} onPress={() => onChange(!isOn)} style={styles.check}>
      <View style={[styles.box, isOn && { backgroundColor: color.accent, borderColor: color.accent }]}>
        {isOn && <Icon name="tick" size={16} tint={color.onAccent} weight={3} />}
      </View>
      <T style={{ flex: 1 }}>{text}</T>
    </Pressable>
  );
}

export const optionList = { flexDirection: "row", flexWrap: "wrap", gap: 8 } as const;
const styles = StyleSheet.create({
  progress: { flexDirection: "row", gap: 6, marginBottom: 14 },
  dot: { flex: 1, height: 6, borderRadius: 3, backgroundColor: color.range },
  check: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  box: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: color.soft, alignItems: "center", justifyContent: "center" },
});
