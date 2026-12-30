import { useEffect } from "react";
import { IS_DEMO } from "./data/index.ts";
import { to, useRoute } from "./router.ts";
import { DeleteScreen } from "./screens/DeleteScreen.tsx";
import { EventScreen, EventsScreen } from "./screens/EventScreens.tsx";
import { FileScreen } from "./screens/FileScreen.tsx";
import { LaunchScreen } from "./screens/LaunchScreen.tsx";
import { LoginScreen } from "./screens/LoginScreen.tsx";
import { ReportScreen, ReportsScreen } from "./screens/ReportScreens.tsx";
import { SanctionsScreen } from "./screens/SanctionsScreen.tsx";
import { SearchScreen } from "./screens/SearchScreen.tsx";
import { SignInScreen } from "./screens/SignInScreen.tsx";
import { WarnScreen } from "./screens/WarnScreen.tsx";
import { StoreProvider, useStore } from "./store.tsx";
import { Button, PageTitle } from "./ui.tsx";

export function App() {
  return <StoreProvider><Site /></StoreProvider>;
}

const PAGES = [["reports", "Reports"], ["events", "Events"], ["search", "Search"], ["sanctions", "Sanctions"], ["launch", "Launch phase"]] as const;
/** Which entry is marked for the pages below it. */
const PARENT: Record<string, string> = { "": "reports", report: "reports", file: "reports", warn: "reports", event: "events", login: "search" };

function Site() {
  const { adminName, notice, clearNotice, signOut } = useStore();
  const route = useRoute();
  const path = route.join("/");
  const [page = "", id = "", more] = route;

  useEffect(() => { if (notice && notice.route !== path) clearNotice(); }, [notice, path, clearNotice]);

  const screen = () => {
    if (!adminName) return <SignInScreen />;
    if (page === "" || page === "reports") return <ReportsScreen />;
    if (page === "report") return <ReportScreen reportId={id} />;
    if (page === "file" && (id === "event" || id === "login") && more) return <FileScreen kind={id} id={more} />;
    if (page === "warn") return <WarnScreen reportId={id} />;
    if (page === "events") return <EventsScreen />;
    if (page === "event") return <EventScreen eventId={id} fromReport={more} />;
    if (page === "search") return <SearchScreen text={id} />;
    if (page === "login") return <LoginScreen loginId={id} fromReport={more} />;
    if (page === "delete" && more) return <DeleteScreen kind={id} id={more} occurrenceId={route[3] || undefined} reportId={route[4]} />;
    if (page === "sanctions") return <SanctionsScreen />;
    if (page === "launch") return <LaunchScreen />;
    return <><PageTitle>Page not found</PageTitle><p><a href={to("reports")}>Go to the Reports</a></p></>;
  };

  return (
    <>
      <a className="skip" href="#main" onClick={(event) => { event.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to the content</a>
      <header>
        <div className="bar">
          <p className="logo">Tribeo <span>Admin Console</span></p>
          {adminName && (
            <>
              <nav aria-label="Main">
                {PAGES.map(([name, label]) => <a key={name} href={to(name)} aria-current={(PARENT[page] ?? page) === name ? "page" : undefined}>{label}</a>)}
              </nav>
              <p className="who">{adminName} <Button look="plain" onClick={signOut}>Sign out</Button></p>
            </>
          )}
        </div>
      </header>
      <aside className="demo-line" aria-label={IS_DEMO ? "Demo" : "Test server"}>
        {IS_DEMO ? "Demo with made-up data. Nothing is sent, stored or deleted, and reloading the page resets everything."
          : "Test server with made-up data. What you do here is stored, and deletions are final."}
      </aside>
      <main id="main" tabIndex={-1}>
        <div role="status">{notice?.route === path && <p className="notice">{notice.text}</p>}</div>
        <div key={path}>{screen()}</div>
      </main>
    </>
  );
}
