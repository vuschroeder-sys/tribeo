import { Pressable, StyleSheet, View } from "react-native";
import { CHILD_AGE_BANDS, type ChildAgeBand, type Guest, GUEST_KINDS, type GuestKind } from "../data/api";
import { ageBandText, guestName } from "../guests";
import { t } from "../i18n";
import { color } from "../theme";
import { Chip, Icon, T } from "../ui";

const MOST_GUESTS = 20;

/** A Guest while being added: the age band of a child may still be missing. */
export type GuestDraft = { kind: "child"; ageBand: ChildAgeBand | null } | { kind: Exclude<GuestKind, "child"> };
const isComplete = (draft: GuestDraft): draft is Guest => draft.kind !== "child" || draft.ageBand !== null;
export const areComplete = (drafts: GuestDraft[]): drafts is Guest[] => drafts.every(isComplete);

export function GuestPicker({ guests, onChange }: { guests: GuestDraft[]; onChange: (guests: GuestDraft[]) => void }) {
  return (
    <>
      <View style={styles.chips}>
        {GUEST_KINDS.map((kind) => (
          <Chip key={kind} label={guestName(kind)} spoken={t("event.addGuest", { guest: guestName(kind) })} icon="plus" half disabled={guests.length >= MOST_GUESTS}
            onPress={() => onChange([...guests, kind === "child" ? { kind, ageBand: null } : { kind }])} />
        ))}
      </View>
      {guests.map((guest, index) => (
        <View key={index} style={styles.guest}>
          <View style={styles.guestLine}>
            <T as="strong" style={ink}>{guest.kind === "child" && !guest.ageBand ? t("event.howOld") : guestName(guest.kind)}</T>
            <Pressable accessibilityRole="button" accessibilityLabel={t("event.removeGuest", { guest: guestName(guest.kind) })} style={styles.remove}
              onPress={() => onChange(guests.filter((_, other) => other !== index))}>
              <Icon name="cross" size={18} tint={color.eventInk} />
            </Pressable>
          </View>
          {guest.kind === "child" && (
            <View style={[styles.chips, { marginBottom: 10 }]}>
              {CHILD_AGE_BANDS.map((ageBand) => (
                <Chip key={ageBand} label={ageBandText(ageBand)} spoken={t("event.years", { band: ageBand })} grow on={guest.ageBand === ageBand}
                  onPress={() => onChange(guests.map((other, i) => (i === index ? { kind: "child", ageBand } : other)))} />
              ))}
            </View>
          )}
        </View>
      ))}
    </>
  );
}

const ink = { color: color.eventInk };
const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  guest: { marginTop: 6 },
  guestLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  remove: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: -10 },
});
