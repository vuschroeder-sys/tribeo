import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { startLanguage } from "./i18n.ts";
import "./styles.css";

startLanguage();
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
