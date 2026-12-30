import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { IS_DEMO } from "./data/index.ts";
import { type Language, language, LANGUAGES, say, t } from "./i18n.ts";
import { go, to, useRoute } from "./router.ts";
import { ChangeScreen } from "./screens/ChangeScreen.tsx";
import { DecisionsScreen } from "./screens/DecisionsScreen.tsx";
import { EditScreen } from "./screens/EditScreen.tsx";
import { EventScreen } from "./screens/EventScreen.tsx";
import { EventsScreen } from "./screens/EventsScreen.tsx";
import { ProfileScreen } from "./screens/ProfileScreen.tsx";
import { PublishScreen } from "./screens/PublishScreen.tsx";
import { RatingScreen } from "./screens/RatingScreen.tsx";
import { NewProviderScreen, WelcomeScreen } from "./screens/WelcomeScreen.tsx";
import { StoreProvider, useStore } from "./store.tsx";
import { Button, Icon, PageTitle } from "./ui.tsx";

export function App() {
  useTranslation(); // Draws every page again when the language changes.
  return <StoreProvider><Site /></StoreProvider>;
}

const PAGES = ["events", "rating", "decisions", "profile"] as const;

const LanguageSwitch = ({ onPick }: { onPick: (code: Language) => void }) => (
  <select className="language" aria-label={t("site.language")} value={language()} onChange={(event) => onPick(event.target.value as Language)}>
    {Object.entries(LANGUAGES).map(([code, { name }]) => <option key={code} value={code} lang={code}>{name}</option>)}
  </select>
);

function Site() {
  const { data, notice, clearNotice, signOut, chooseLanguage } = useStore();
  const route = useRoute();
  const path = route.join("/");
  const [page, eventId, action, occurrenceId] = route;
  const isInside = !!data?.provider;

  useEffect(() => { if (notice && notice.route !== path) clearNotice(); }, [notice, path, clearNotice]);

  const screen = () => {
    if (!data) return <WelcomeScreen />;
    if (!data.provider) return <NewProviderScreen />;
    if (page === "" || page === "events") return <EventsScreen />;
    if (page === "publish") return <PublishScreen />;
    if (page === "rating") return <RatingScreen />;
    if (page === "decisions") return <DecisionsScreen />;
    if (page === "profile") return <ProfileScreen />;
    const event = page === "event" && data.events.find((other) => other.eventId === eventId);
    if (event && !action) return <EventScreen event={event} />;
    if (event && action === "edit") return <EditScreen event={event} />;
    if (event && action === "change") return <ChangeScreen event={event} occurrenceId={occurrenceId} />;
    return <><PageTitle back={{ href: to("events"), label: t("events.title") }}>{t("site.notFoundTitle")}</PageTitle><p>{t("site.notFound")}</p></>;
  };

  return (
    <>
      <a className="skip" href="#main" onClick={(event) => { event.preventDefault(); document.getElementById("main")?.focus(); }}>{t("site.skip")}</a>
      <aside className="demo-line" aria-label={t(IS_DEMO ? "site.demo" : "site.testServer")}>
        {t(IS_DEMO ? "site.demoLine" : "site.testLine")}
      </aside>
      {isInside ? (
        <header className="top">
          <a className="logo" href={to("events")}>Tribeo <span>{t("site.forProviders")}</span></a>
          <nav aria-label={t("site.menu")}>
            {PAGES.map((name) => {
              const isCurrent = page === name || (name === "events" && ["", "event", "publish"].includes(page ?? ""));
              return <a key={name} href={to(name)} aria-current={isCurrent ? "page" : undefined}>{t(`menu.${name}`)}</a>;
            })}
          </nav>
          <LanguageSwitch onPick={chooseLanguage} />
          <Button look="plain" className="sign-out" onClick={() => { signOut(); go(""); }}>{t("site.signOut")}</Button>
        </header>
      ) : <header className="top alone"><LanguageSwitch onPick={chooseLanguage} /></header>}
      <main id="main" tabIndex={-1} className={isInside ? "inside" : "outside"}>
        <div role="status" className="notice-place">
          {notice?.route === path && <p className="notice"><Icon name="check" />{say(notice.text)}</p>}
        </div>
        <div className="screen" key={path}>{screen()}</div>
      </main>
      <svg className="hills" viewBox="0 0 1440 170" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 60C240 10 420 70 700 50S1200 0 1440 40V170H0z" fill="#ffe39a" />
        <path d="M0 100C300 60 520 110 800 95S1240 50 1440 85V170H0z" fill="#ffc474" />
        <path d="M0 142C280 112 620 150 860 138S1280 112 1440 128V170H0z" fill="#ffa07a" />
      </svg>
    </>
  );
}
