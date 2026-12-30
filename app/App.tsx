import { BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from "@expo-google-fonts/bricolage-grotesque";
import { Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold } from "@expo-google-fonts/figtree";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { type PropsWithChildren, useEffect, useState, useSyncExternalStore } from "react";
import { BackHandler, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import type { Account, Category, EventCard } from "./src/data/api";
import { StoreProvider } from "./src/data/hooks";
import { account, api } from "./src/data/index";
import { dayRange } from "./src/dateTexts";
import { useFeedRequest } from "./src/feedRequest";
import { t } from "./src/i18n";
import { useLanguage } from "./src/language";
import { BlockedScreen } from "./src/screens/BlockedScreen";
import { AttendanceQuestion } from "./src/screens/AttendanceQuestion";
import { CalendarScreen } from "./src/screens/CalendarScreen";
import { CategoriesScreen } from "./src/screens/CategoriesScreen";
import { ChatScreen } from "./src/screens/ChatScreen";
import { ChatsScreen } from "./src/screens/ChatsScreen";
import { type Dates, DatesScreen } from "./src/screens/DatesScreen";
import { EventScreen } from "./src/screens/EventScreen";
import { FeedsScreen } from "./src/screens/FeedsScreen";
import { LikedFeedScreen } from "./src/screens/LikedFeedScreen";
import { Notices } from "./src/screens/Notices";
import { ProfileScreen } from "./src/screens/ProfileScreen";
import { NewUserScreen, SignInScreens } from "./src/screens/SignInScreens";
import { color, font, page } from "./src/theme";
import { Icon, T } from "./src/ui";

const TABS = [
  { id: "search", icon: "search" },
  { id: "liked", icon: "heart" },
  { id: "calendar", icon: "calendar" },
  { id: "chats", icon: "chat", isHidden: !api.canMeet },
  { id: "you", icon: "person", isHidden: !account },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold,
    Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold, Figtree_700Bold,
  });
  const { isReady } = useLanguage();
  if (!isReady || (!fontsLoaded && !fontError)) return null;
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <PhoneFrame>{account ? <SignedInOnly account={account} /> : <Main />}</PhoneFrame>
      </StoreProvider>
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}

/** With the server: first sign in, then the app. Signing out forgets everything on screen. */
function SignedInOnly({ account }: { account: Account }) {
  const state = useSyncExternalStore(account.onChange, account.getState);
  if (state === "signed_out") return <SignInScreens account={account} />;
  if (state === "no_user_account") return <NewUserScreen account={account} />;
  return <Main />;
}

function Main() {
  const [tab, setTab] = useState<Tab>("search");
  // The Search lives only here, so it is gone once the app is closed (SPEC.md, Search).
  const [step, setStep] = useState<"dates" | "categories" | "feeds">("dates");
  const [dates, setDates] = useState<Dates>({ from: null, to: null });
  const [categories, setCategories] = useState<Category[]>([]);
  const [shownFeed, setShownFeed] = useState<Category | null>(null);
  const [event, setEvent] = useState<EventCard | null>(null);
  const [chatId, setChatId] = useState<string | null>(null);
  const [showsBlocked, setShowsBlocked] = useState(false);
  const [closedTo, setClosedTo] = useState<string[]>([]);

  const { from, to } = dates;
  const request = useFeedRequest({ from, to, categories, isOpen: step === "feeds" });
  const shown = shownFeed && categories.includes(shownFeed) ? shownFeed : categories[0];

  // The back button of Android goes one step back and leaves the app only from the first screen.
  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      if (chatId) setChatId(null);
      else if (event) setEvent(null);
      else if (tab !== "search") setTab("search");
      else if (step === "feeds") setStep("categories");
      else if (step === "categories") setStep("dates");
      else return false;
      return true;
    });
    return () => listener.remove();
  }, [chatId, event, tab, step]);

  const list = () => {
    if (tab === "liked") return <LikedFeedScreen onOpen={setEvent} />;
    if (tab === "calendar") return <CalendarScreen onOpen={setEvent} />;
    if (tab === "you" && account) return <ProfileScreen account={account} />;
    if (tab === "chats") return <ChatsScreen onOpen={setChatId} />;
    if (!from || !to || step === "dates") return <DatesScreen dates={dates} onChange={setDates} onNext={() => setStep("categories")} />;
    if (!shown || step === "categories") {
      return (
        <CategoriesScreen dates={dayRange(from, to)} picked={categories} onChange={setCategories}
          onBack={() => setStep("dates")} onNext={() => setStep("feeds")} />
      );
    }
    return (
      <FeedsScreen from={from} to={to} categories={categories} request={request} shown={shown} onShow={setShownFeed}
        onBack={() => setStep("categories")} onOpen={setEvent} />
    );
  };

  return (
    <View style={{ flex: 1 }}>
      {/* The list stays underneath, so that it is where it was when the Event's page closes. */}
      <View style={[{ flex: 1 }, (event || chatId || showsBlocked) && { display: "none" }]}>
        <View style={{ flex: 1 }}>{list()}</View>
        <TabBar current={tab} onChange={setTab} />
        <AttendanceQuestion />
        <Notices closedTo={closedTo} onOpen={setEvent} onOpenBlocked={() => setShowsBlocked(true)} />
      </View>
      {showsBlocked && <BlockedScreen backTo={t("notices.title")} onBack={() => setShowsBlocked(false)} />}
      {event && (
        <View style={[{ flex: 1 }, chatId && { display: "none" }]}>
          <EventScreen event={event} onBack={() => setEvent(null)} onOpenChat={setChatId}
            onClosed={(occurrenceId) => setClosedTo((before) => [...before, occurrenceId])}
            backTo={tab === "search" && step === "feeds" ? t(`category.${event.category}.short`) : t(`tabs.${tab}`)} />
        </View>
      )}
      {!!chatId && <ChatScreen key={chatId} chatId={chatId} backTo={event ? event.title : t("tabs.chats")} onBack={() => setChatId(null)} />}
    </View>
  );
}

function TabBar({ current, onChange }: { current: Tab; onChange: (tab: Tab) => void }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View role="tablist" style={[styles.tabBar, { paddingBottom: Math.max(bottom, 8) }]}>
      {TABS.filter((tab) => !("isHidden" in tab && tab.isHidden)).map(({ id, icon }) => {
        const name = t(`tabs.${id}`);
        const isCurrent = id === current;
        const tint = isCurrent ? color.ink : color.soft;
        return (
          <Pressable key={id} role="tab" aria-selected={isCurrent} accessibilityLabel={name} onPress={() => onChange(id)} style={styles.tab}>
            <Icon name={icon} tint={tint} weight={isCurrent ? 3 : 2} />
            <T style={{ color: tint, fontFamily: isCurrent ? font.bold : font.medium, fontSize: 13, lineHeight: 17 }}>{name}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** In a wide browser window the app keeps the size of a phone. On a phone this does nothing. */
function PhoneFrame({ children }: PropsWithChildren) {
  const { width, height } = useWindowDimensions();
  if (Platform.OS !== "web" || width <= 500) return children;
  return (
    <View style={styles.desk}>
      <View style={[styles.phone, { height: Math.min(height - 32, 886) }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: { flexDirection: "row", backgroundColor: page.list[1], paddingTop: 8 },
  tab: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", gap: 2 },
  desk: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.desk },
  phone: { width: 412, borderRadius: 44, borderWidth: 6, borderColor: color.frame, overflow: "hidden" },
});
