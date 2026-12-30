import { View } from "react-native";
import { APP_LANGUAGES, appLanguage, type AppLanguage, t } from "../i18n";
import { pickLanguage } from "../language";
import { Chip, T } from "../ui";

/** The language of the app, each in its own name. Which languages Events may have is another question (SPEC.md, Language). */
export function LanguageSwitch({ onPick }: { onPick?: () => void }) {
  return (
    <View style={{ gap: 8 }}>
      <T as="label">{t("common.appLanguage")}</T>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {(Object.keys(APP_LANGUAGES) as AppLanguage[]).map((code) => (
          <Chip key={code} label={APP_LANGUAGES[code].name} spoken={`${t("common.appLanguage")}: ${APP_LANGUAGES[code].name}`} grow on={appLanguage() === code} onPress={() => {
            pickLanguage(code);
            onPick?.();
          }} />
        ))}
      </View>
    </View>
  );
}
