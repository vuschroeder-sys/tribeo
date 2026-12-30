import type { ServerResponse } from "node:http";
import { type InterfaceLanguage, textsIn } from "./texts/index.ts";

const escape = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** The two links in emails after which a password is chosen: the command each one runs, and the texts of its page. */
export const PASSWORD_PAGES = {
  "/confirm-email": { command: "confirmEmail", texts: "confirmPage" },
  "/reset-password": { command: "resetPassword", texts: "resetPage" },
} as const;
export type PasswordPath = keyof typeof PASSWORD_PAGES;

export function passwordPage(path: PasswordPath, token: string, language: InterfaceLanguage, problem?: string): string {
  const texts = textsIn(language);
  const { choose, repeat } = texts.passwordPage;
  return `${problem ? `<p role="alert">${escape(problem)}</p>` : ""}
    <form method="post" action="${path}">
      <input type="hidden" name="language" value="${language}">
      <input type="hidden" name="token" value="${escape(token)}">
      <p><label>${choose}<br>
        <input type="password" name="password" minlength="8" maxlength="200" autocomplete="new-password" required></label></p>
      <p><label>${repeat}<br>
        <input type="password" name="repeated" autocomplete="new-password" required></label></p>
      <button>${texts[PASSWORD_PAGES[path].texts].submit}</button>
    </form>`;
}

export function showPage(response: ServerResponse, status: number, language: InterfaceLanguage, content: string) {
  response.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    // The address holds the token: keep it out of caches and other sites, and run no scripts.
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; form-action 'self'; frame-ancestors 'none'",
  }).end(`<!doctype html><html lang="${language}"><meta name="viewport" content="width=device-width"><title>Tribeo</title><h1>Tribeo</h1>${content}</html>`);
}
