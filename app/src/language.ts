import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import i18next from "i18next";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { useTranslation } from "react-i18next";
import { type AppLanguage, firstKnown, isAppLanguage } from "./i18n";

/** The only thing the app keeps on the phone: the language someone picked. */
const KEPT = "tribeo-language";

async function show(language: AppLanguage) {
  await i18next.changeLanguage(language);
  // Tells screen readers in the browser how to pronounce the page.
  if (Platform.OS === "web") document.documentElement.lang = language;
}

/** The language picked earlier, or else the phone's. */
async function start() {
  const kept = await AsyncStorage.getItem(KEPT).catch(() => null);
  await show(isAppLanguage(kept) ? kept : firstKnown(getLocales().map(({ languageCode }) => languageCode)));
}

export function pickLanguage(language: AppLanguage) {
  // If it cannot be kept, it holds until the app is closed.
  AsyncStorage.setItem(KEPT, language).catch(() => {});
  void show(language);
}

/** For the root of the app: draws everything anew when the language changes. Tells when the first one is known. */
export function useLanguage(): { isReady: boolean } {
  useTranslation();
  const [isReady, setIsReady] = useState(false);
  useEffect(() => void start().finally(() => setIsReady(true)), []);
  return { isReady };
}
