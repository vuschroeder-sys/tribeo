import { LinearGradient } from "expo-linear-gradient";
import { type PropsWithChildren, type ReactNode, useEffect, useRef, useState } from "react";
import {
  BackHandler, Dimensions, Image, type ImageSourcePropType, Pressable, ScrollView, StyleSheet, Text, TextInput, type TextInputProps, type TextProps,
  useWindowDimensions, View,
} from "react-native";
import { Trans } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import type { EventCard } from "./data/api";
import { useStore } from "./data/hooks";
import { clock, shortMonth, weekday } from "./dateTexts";
import { dayNumber, dayOf } from "./dates";
import { datesOf } from "./eventDates";
import { listed, t, type TextKey } from "./i18n";
import { categoryColor, color, font, gutter, noBrowserFrame, page, radius } from "./theme";

const textStyle = StyleSheet.create({
  title: { fontFamily: font.display, fontSize: 38, lineHeight: 40, paddingTop: 5, letterSpacing: -0.6, textTransform: "uppercase" },
  heading: { fontFamily: font.display, fontSize: 22, lineHeight: 26, letterSpacing: -0.4, textTransform: "uppercase" },
  row: { fontFamily: font.display, fontSize: 19.5, lineHeight: 21, letterSpacing: -0.4, textTransform: "uppercase" },
  body: { fontFamily: font.regular, fontSize: 15.5, lineHeight: 21.5 },
  strong: { fontFamily: font.bold, fontSize: 15.5, lineHeight: 21.5 },
  label: { fontFamily: font.semibold, fontSize: 15.5, lineHeight: 21 },
});

export function T({ as = "body", style, ...props }: TextProps & { as?: keyof typeof textStyle }) {
  const heading = as === "title" || as === "heading";
  return <Text accessibilityRole={heading ? "header" : undefined} {...props} style={[{ color: as === "body" ? color.body : color.ink }, textStyle[as], style]} />;
}

/** A text with some words in bold: those between <strong> and </strong> in texts/. */
export function Rich({ text, values, style }: { text: TextKey; values?: Record<string, string | number>; style?: TextProps["style"] }) {
  return <T style={style}><Trans i18nKey={text as "datingConsent.agree"} values={values} components={{ strong: <T as="strong" style={style} /> }} /></T>;
}

const icons = {
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  heart: "M12 20.5 4.200 12.700a5 5 0 0 1 7.100-7.100l.700.700.700-.700a5 5 0 0 1 7.100 7.100z",
  search: "M4.500 11a6.500 6.500 0 1 0 13 0a6.500 6.500 0 1 0-13 0M16 16l4.500 4.500",
  calendar: "M6 5.500h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2zM4 10.500h16M8.500 3v4M15.500 3v4",
  star: "M12 3.500l2.600 5.400 5.900.800-4.300 4.100 1.050 5.900L12 16.900l-5.250 2.800 1.050-5.900-4.300-4.100 5.900-.800z",
  person: "M8 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0M4.500 20.500c.500-4 3.500-6 7.500-6s7 2 7.500 6",
  chat: "M5 5.500h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4.500 3.500v-3.500H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z",
  minus: "M5 12h14",
  send: "M12 19V5M5.500 11.500 12 5l6.500 6.500",
  tick: "M5 12.500l4.500 4.500L19 7.500",
  plus: "M12 5v14M5 12h14",
  cross: "M6 6l12 12M18 6 6 18",
};
export function Icon({ name, size = 24, tint = color.ink, filled = false, weight = 2.2 }: {
  name: keyof typeof icons; size?: number; tint?: string; filled?: boolean; weight?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={icons[name]} stroke={tint} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" fill={filled ? tint : "none"} />
    </Svg>
  );
}

/** Smaller for titles with a long word, so that no word is broken. */
export function titleSize(title: string, most = 38) {
  const longest = Math.max(...title.toUpperCase().split(/[\s-]+/).map((word) => word.length));
  const fontSize = Math.min(most, Math.floor(1.2 * Math.min(Dimensions.get("window").width, 400) / longest));
  return { fontSize, lineHeight: fontSize + 2 };
}

export function Page({ tone, children }: PropsWithChildren<{ tone: keyof typeof page }>) {
  const { top } = useSafeAreaInsets();
  return <LinearGradient colors={page[tone]} style={{ flex: 1, paddingTop: top }}>{children}</LinearGradient>;
}

/** The line above a title: the way back, and something on the right. */
export function TopLine({ back, onBack, right }: { back: string; onBack: () => void; right?: ReactNode }) {
  const small = useWindowDimensions().width < 400 && { fontSize: 14 };
  return (
    <View style={styles.topLine}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("common.backTo", { page: back })} onPress={onBack} style={styles.back}>
        <Icon name="back" />
        <T as="label" style={small}>{back}</T>
      </Pressable>
      {typeof right === "string" ? <T as="label" style={small}>{right}</T> : right}
    </View>
  );
}

/** `light`: white, for the orange part of the Event page. */
export function Button({ title, detail, onPress, disabled = false, light = false }: {
  title: string; detail?: string; onPress: () => void; disabled?: boolean; light?: boolean;
}) {
  const ink = disabled ? color.ink : light ? color.accent : color.onAccent;
  const fill = disabled ? color.range : light ? color.onAccent : color.accent;
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: fill, opacity: pressed ? 0.85 : 1 }, !!detail && styles.buttonWithDetail]}>
      <T as="row" style={[{ color: ink, fontSize: 18 }, !detail && { textAlign: "center" }]}>{title}</T>
      {!!detail && <T as="label" style={{ color: ink, flexShrink: 1, textAlign: "right" }}>{detail}</T>}
    </Pressable>
  );
}

export function Chip({ label, spoken = label, icon, on, grow = false, half = false, disabled = false, onPress }: {
  label: string; spoken?: string; icon?: "plus" | "heart" | "tick" | "chat"; on?: boolean; grow?: boolean; /** Two in a row that wraps. */ half?: boolean; disabled?: boolean; onPress: () => void;
}) {
  const ink = on ? color.onAccent : color.eventInk;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken} aria-pressed={on} disabled={disabled} onPress={onPress}
      style={[styles.chip, grow && { flexGrow: 1, flexBasis: 0, paddingHorizontal: 4 }, half && { flexGrow: 1, flexBasis: "45%" }, on && styles.chipOn, disabled && { opacity: 0.4 }]}>
      {icon && <Icon name={icon} size={15} tint={ink} weight={2.6} filled={icon === "heart" && on} />}
      <T style={{ fontFamily: font.semibold, fontSize: 15, color: ink }} numberOfLines={1}>{label}</T>
    </Pressable>
  );
}

/** The back button of Android closes what lies on top first. */
export function useBackButton(onBack: () => void) {
  const latest = useRef(onBack);
  latest.current = onBack;
  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      latest.current();
      return true;
    });
    return () => listener.remove();
  }, []);
}

/** A sheet over the lower part of a page. */
export function Sheet({ title, onClose, children }: PropsWithChildren<{ title: string; onClose: () => void }>) {
  useBackButton(onClose);
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 10 }]} role="dialog" aria-modal aria-label={title}>
      {/* Tapping beside the sheet closes it too; screen readers use the cross. */}
      <Pressable aria-hidden focusable={false} onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: color.shade }]} />
      <View style={styles.sheet}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 20, paddingBottom: 16, gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
            <T as="heading" style={{ flex: 1 }}>{title}</T>
            <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} style={styles.sheetCross}><Icon name="cross" size={20} /></Pressable>
          </View>
          {children}
        </ScrollView>
      </View>
    </View>
  );
}

/** Asks before something is done. The big button is the way back, unless `isWanted`: for what can be undone and the User came for. */
export function Confirm({ title, lines, action, stay = t("common.stay"), isWanted = false, onConfirm, onClose, children }: PropsWithChildren<{
  title: string; lines: string[]; action: string; stay?: string; isWanted?: boolean; onConfirm: () => void; onClose: () => void;
}>) {
  return (
    <Sheet title={title} onClose={onClose}>
      {lines.map((line) => <T key={line}>{line}</T>)}
      {isWanted ? <Button title={action} onPress={onConfirm} /> : <Button title={stay} onPress={onClose} />}
      {isWanted ? <TextButton label={stay} onPress={onClose} /> : <TextButton label={action} onPress={onConfirm} />}
      {children}
    </Sheet>
  );
}

/** Names what a disabled button is waiting for. */
export function StillMissing({ what }: { what: string[] }) {
  if (!what.length) return null;
  return (
    <T as="label" aria-live="polite" style={{ textAlign: "center", marginBottom: 8 }}>
      {t("common.missing", { what: listed(what) })}
    </T>
  );
}

export function TextButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.textButton}>
      <T as="label" style={{ textDecorationLine: "underline" }}>{label}</T>
    </Pressable>
  );
}

export function Portrait({ person, size }: { person: { firstName: string; photo: ImageSourcePropType | null }; size: number }) {
  const shape = { width: size, height: size, borderRadius: size * 0.36 };
  if (person.photo) return <Image source={person.photo} alt="" resizeMode="cover" style={shape} />;
  return (
    <View style={[shape, styles.noPhoto]}>
      <Text style={{ fontFamily: font.display, fontSize: size * 0.45, lineHeight: size * 0.6, color: color.eventInk }}>{person.firstName.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

export function Field({ label, hint, value, onChange, lines = 1, ...props }: Omit<TextInputProps, "onChange"> & {
  label: string; hint?: string; value: string; onChange: (value: string) => void; lines?: number;
}) {
  const [hasFocus, setHasFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T as="label">{label}</T>
      {!!hint && <T style={{ fontSize: 14.5, lineHeight: 20 }}>{hint}</T>}
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} placeholderTextColor={color.soft} maxLength={1000}
        multiline={lines > 1} numberOfLines={lines} {...props} onFocus={() => setHasFocus(true)} onBlur={() => setHasFocus(false)}
        style={[styles.field, lines > 1 && { height: 22 * lines + 24, textAlignVertical: "top" }, hasFocus && { borderColor: color.accent }]} />
    </View>
  );
}

export function Notice({ children }: PropsWithChildren) {
  return <T style={{ color: color.soft, paddingVertical: 24, fontSize: 16.5, lineHeight: 24 }}>{children}</T>;
}

export function LikeEventButton({ event, size = 26, onLiked }: { event: EventCard; size?: number; onLiked?: (liked: boolean) => void }) {
  const { run } = useStore();
  const { eventId, likedByMe } = event;
  const toggle = async () => {
    const problem = await run((api) => (likedByMe ? api.unlikeEvent({ eventId }) : api.likeEvent({ eventId })));
    if (!problem) onLiked?.(!likedByMe);
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t(likedByMe ? "event.unlike" : "event.like", { title: event.title })} aria-pressed={likedByMe}
      onPress={toggle} style={styles.heart}>
      <Icon name="heart" size={size} filled={likedByMe} tint={likedByMe ? color.accent : color.ink} weight={2} />
    </Pressable>
  );
}

function DateTile({ event }: { event: EventCard }) {
  const day = dayOf(event.startsAt);
  const { fill, tileInk } = categoryColor[event.category];
  return (
    <View style={[styles.tile, { backgroundColor: fill }]}>
      <Text style={[styles.tileText, { color: tileInk }]}>{weekday(day)}</Text>
      <Text style={[styles.tileDay, { color: tileInk }]}>{dayNumber(day)}</Text>
      <Text style={[styles.tileText, { color: tileInk }]}>{shortMonth(day)}</Text>
    </View>
  );
}

export const priceOf = (event: EventCard) => (event.isFree ? t("event.free") : event.priceNote ?? t("event.paid"));

/** Small enough that the longest word of the title stays whole beside the date and the heart. */
function rowTitleSize(title: string, windowWidth: number) {
  const longest = Math.max(...title.split(/[\s-]+/).map((word) => word.length));
  const fontSize = Math.min(19.5, (Math.min(windowWidth, 400) - 158) / (longest * 0.7));
  return { fontSize, lineHeight: fontSize + 1.5 };
}

/** One Event in a list. `extra` is a line of its own, such as the Guests in the calendar. */
export function EventRow({ event, onOpen, extra, isBlocked = false }: {
  event: EventCard; onOpen: (event: EventCard) => void; extra?: string; /** The User blocked its Provider, so it cannot be liked. */ isBlocked?: boolean;
}) {
  const { width } = useWindowDimensions();
  const state = event.isCancelled ? t("event.cancelled") : datesOf(event).every(({ isFull }) => isFull) ? t("event.full") : null;
  return (
    <View style={styles.eventRow}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("event.open", { title: event.title })} onPress={() => onOpen(event)}>
        {event.image && <Image source={event.image.source} alt={event.image.alt} resizeMode="cover" style={styles.photo} />}
        <View style={styles.eventText}>
        <DateTile event={event} />
        <View style={{ flex: 1 }}>
          {(state || event.provider.likedByMe) && (
            <View style={styles.marks}>
              {!!state && <View style={styles.state}><T as="label" style={styles.stateText}>{state}</T></View>}
              {event.provider.likedByMe && (
                <View style={styles.likedProvider}>
                  <Icon name="heart" size={14} filled tint={color.accent} />
                  <T as="label" style={{ fontSize: 14.5 }}>{t("event.providerYouLike")}</T>
                </View>
              )}
            </View>
          )}
          <T as="row" style={[{ marginBottom: 4 }, rowTitleSize(event.title, width)]}>{event.title}</T>
          <T style={styles.meta} numberOfLines={2}>{clock(event.startsAt)} · {priceOf(event)}</T>
          {!!event.moreDates?.length && <T as="label" style={styles.meta}>{t("event.moreDates", { count: event.moreDates.length })}</T>}
          <T style={styles.meta}>{event.venueName}</T>
          <T style={styles.meta}>{extra ?? event.whoIsItFor}</T>
          {isBlocked && <T style={styles.meta}>{t("refusal.provider_blocked")}</T>}
        </View>
        </View>
      </Pressable>
      {!isBlocked && <View style={[styles.rowHeart, { top: event.image ? PHOTO_HEIGHT + 22 : 10 }]}><LikeEventButton event={event} /></View>}
    </View>
  );
}

const PHOTO_HEIGHT = 168;
const styles = StyleSheet.create({
  topLine: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4, marginLeft: -7, paddingRight: 12, flexShrink: 1 },
  button: { minHeight: 56, borderRadius: 28, paddingHorizontal: 24, paddingVertical: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 16 },
  buttonWithDetail: { justifyContent: "space-between" },
  heart: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: -9, marginTop: -4 },
  tile: { width: 64, height: 84, borderRadius: radius.tile, alignItems: "center", justifyContent: "center" },
  tileDay: { fontFamily: font.display, fontSize: 32, lineHeight: 33, letterSpacing: -0.6 },
  tileText: { fontFamily: font.semibold, fontSize: 14, lineHeight: 17 },
  eventRow: { paddingVertical: 14, borderBottomWidth: 1.5, borderBottomColor: color.line },
  photo: { width: "100%", height: PHOTO_HEIGHT, borderRadius: radius.photo, marginBottom: 12 },
  eventText: { flexDirection: "row", gap: 14, paddingRight: 40 },
  /** Outside the row's own button, because a button must not contain another one. */
  rowHeart: { position: "absolute", right: 0 },
  chip: { minHeight: 44, borderRadius: 22, borderWidth: 1.5, borderColor: color.eventInk, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  chipOn: { backgroundColor: color.accent, borderColor: color.accent },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "92%", backgroundColor: color.sheet, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, overflow: "hidden" },
  sheetCross: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginTop: -9, marginRight: -12, marginBottom: -9 },
  textButton: { minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  noPhoto: { backgroundColor: color.range, alignItems: "center", justifyContent: "center" },
  field: { minHeight: 50, borderRadius: 22, borderWidth: 2, borderColor: color.line, backgroundColor: color.onAccent, paddingHorizontal: 16, paddingVertical: 11, fontFamily: font.medium, fontSize: 16, lineHeight: 22, color: color.body, ...noBrowserFrame },
  marks: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 4 },
  state: { backgroundColor: color.accent, borderRadius: 11, paddingHorizontal: 10 },
  stateText: { color: color.onAccent, fontSize: 14, lineHeight: 22 },
  likedProvider: { flexDirection: "row", alignItems: "center", gap: 6 },
  meta: { fontSize: 15, lineHeight: 20.5 },
});

export const sidePadding = { paddingHorizontal: gutter } as const;
