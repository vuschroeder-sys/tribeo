import { Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { categoryLook, DRAWING_RATIO } from "../categories";
import { CATEGORIES, type Category } from "../data/api";
import { t } from "../i18n";
import { categoryColor, color, font } from "../theme";
import { Button, Icon, Page, sidePadding, T, TopLine } from "../ui";

/** Second step of a Search. No category is picked in advance. */
export function CategoriesScreen({ dates, picked, onChange, onBack, onNext }: {
  dates: string; picked: Category[]; onChange: (picked: Category[]) => void; onBack: () => void; onNext: () => void;
}) {
  // Kept in the order of the list, so that the Feeds always come in the same order.
  const toggle = (category: Category) =>
    onChange(CATEGORIES.filter((other) => (other === category ? !picked.includes(other) : picked.includes(other))));

  // The names shrink with the drawings on narrow phones.
  const scale = Math.min(1, useWindowDimensions().width / 400);

  return (
    <Page tone="categories">
      <View style={sidePadding}><TopLine back={dates} onBack={onBack} /></View>
      <ScrollView contentContainerStyle={{ paddingBottom: 8 }}>
        <View style={sidePadding}><T as="title" style={{ marginBottom: 8 }}>{t("categories.title")}</T></View>
        <View style={styles.grid}>
          {CATEGORIES.map((category) => {
            const { drawing, pickedDrawing, label } = categoryLook[category];
            const isPicked = picked.includes(category);
            return (
              <Pressable key={category} role="checkbox" aria-checked={isPicked} accessibilityLabel={t(`category.${category}.name`)}
                onPress={() => toggle(category)} style={styles.item}>
                <Image source={isPicked ? pickedDrawing : drawing} alt="" style={styles.drawing} />
                <View style={[styles.label, { left: `${label.x * 100 - 50}%`, top: `${label.y * 100 - 50}%` }]}>
                  <T style={{ fontFamily: font.label, textAlign: "center", color: categoryColor[category].labelInk, fontSize: label.size * scale, lineHeight: label.size * scale * 1.1 }}>{t(`category.${category}.lines`)}</T>
                </View>
                {isPicked && <View style={styles.tick}><Icon name="tick" size={17} tint={color.onAccent} weight={3} /></View>}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
      <View style={[sidePadding, { paddingVertical: 10 }]}>
        <Button title={picked.length ? t("categories.show") : t("categories.pickOne")} disabled={!picked.length} onPress={onNext} />
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 4 },
  item: { width: "50%", aspectRatio: DRAWING_RATIO },
  drawing: { width: "100%", height: "100%" },
  label: { position: "absolute", width: "100%", height: "100%", alignItems: "center", justifyContent: "center" },
  tick: { position: "absolute", right: 6, top: 4, width: 32, height: 32, borderRadius: 16, backgroundColor: color.accent, alignItems: "center", justifyContent: "center" },
});
