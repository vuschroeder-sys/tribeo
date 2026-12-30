import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { dayRange, monthAndYear, shortDay, weekdays } from "../dateTexts";
import { addMonths, dayNumber, firstOfMonth, today, weeksOf } from "../dates";
import { t } from "../i18n";
import { color, font, gradient } from "../theme";
import { Button, Icon, Page, sidePadding, T } from "../ui";

export interface Dates { from: string | null; to: string | null }

/** First step of a Search. A first tap picks the first day, a second one the last day. */
export function DatesScreen({ dates: { from, to }, onChange, onNext }: {
  dates: Dates; onChange: (dates: Dates) => void; onNext: () => void;
}) {
  const now = today();
  const [shown, setShown] = useState(firstOfMonth(from ?? now));
  const isFirstMonth = shown <= firstOfMonth(now);

  const pick = (day: string) => onChange(from && !to && day >= from ? { from, to: day } : { from: day, to: null });

  return (
    <Page tone="dates">
      <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
        <View style={sidePadding}>
          <T as="title" style={{ marginTop: 20 }}>{t("dates.title")}</T>
          <View style={styles.month}>
            <MonthButton label={t("dates.previousMonth")} icon="back" disabled={isFirstMonth} onPress={() => setShown(addMonths(shown, -1))} />
            <T as="strong" style={{ fontSize: 19, lineHeight: 26 }}>{monthAndYear(shown)}</T>
            <MonthButton label={t("dates.nextMonth")} icon="next" onPress={() => setShown(addMonths(shown, 1))} />
          </View>
          <View style={styles.week}>
            {weekdays().map((name) =>
              <T key={name} style={styles.weekday}>{name}</T>)}
          </View>
          {weeksOf(shown).map((week, row) => (
            <View key={row} style={styles.week}>
              {week.map((day, column) => {
                if (!day) return <View key={column} style={styles.cell} />;
                const isEnd = day === from || day === to;
                const inRange = !!from && !!to && from !== to && day >= from && day <= to;
                const isPast = day < now;
                return (
                  <Pressable key={column} accessibilityRole="button" accessibilityLabel={shortDay(day)} aria-pressed={isEnd || inRange}
                    disabled={isPast} onPress={() => pick(day)} style={styles.cell}>
                    {inRange && <View style={[styles.range, day === from && styles.fromHere, day === to && styles.upToHere,
                      column === 0 && styles.roundLeft, column === 6 && styles.roundRight]} />}
                    {isEnd && <View style={styles.end} />}
                    <T style={[styles.day, isPast && { opacity: 0.4 }, isEnd && { color: color.onAccent, fontFamily: font.bold }]}>{dayNumber(day)}</T>
                  </Pressable>
                );
              })}
            </View>
          ))}
          <T as="label" style={styles.summary}>
            {!from ? t("dates.pickFirst") : !to ? t("dates.pickLast", { day: shortDay(from) }) : dayRange(from, to)}
          </T>
          <Button title={t("common.next")} disabled={!from || !to} onPress={onNext} />
        </View>
        <View style={{ flex: 1, justifyContent: "flex-end", paddingTop: 16 }}>
          <Svg width="100%" height={130} viewBox="0 0 400 170" preserveAspectRatio="none">
            <Path d="M0 92C60 52 110 60 170 84S300 40 400 74V170H0Z" fill={gradient.hills[0]} />
            <Path d="M0 122C80 88 150 128 220 112S340 84 400 108V170H0Z" fill={gradient.hills[1]} />
            <Path d="M0 150C70 126 160 152 240 142S350 130 400 142V170H0Z" fill={gradient.hills[2]} />
          </Svg>
        </View>
      </ScrollView>
    </Page>
  );
}

function MonthButton({ label, icon, disabled = false, onPress }: { label: string; icon: "back" | "next"; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={[styles.monthButton, disabled && { opacity: 0.35 }]}>
      <Icon name={icon} />
    </Pressable>
  );
}

const CELL = 46;
const styles = StyleSheet.create({
  month: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 },
  monthButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  week: { flexDirection: "row", marginBottom: 2 },
  weekday: { flex: 1, textAlign: "center", fontSize: 14, lineHeight: 26, color: color.soft },
  cell: { flex: 1, height: CELL, alignItems: "center", justifyContent: "center" },
  day: { fontFamily: font.medium, fontSize: 18, lineHeight: 24 },
  end: { position: "absolute", width: CELL, height: CELL, borderRadius: CELL / 2, backgroundColor: color.accent },
  range: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: color.range },
  fromHere: { left: "50%" },
  upToHere: { right: "50%" },
  roundLeft: { borderTopLeftRadius: CELL / 2, borderBottomLeftRadius: CELL / 2 },
  roundRight: { borderTopRightRadius: CELL / 2, borderBottomRightRadius: CELL / 2 },
  summary: { textAlign: "center", fontSize: 16.5, minHeight: 44, marginTop: 14, marginBottom: 8 },
});
