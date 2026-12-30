import type { ServerResponse } from "node:http";
import { type InterfaceLanguage, textsIn } from "./texts/index.ts";

const escape = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** The page behind the link in the confirmation email, where the password is chosen. */
export function confirmPage(token: string, language: InterfaceLanguage, problem?: string): string {
  const { choose, repeat, confirm } = textsIn(language).confirmPage;
  return `${problem ? `<p role="alert">${escape(problem)}</p>` : ""}
    <form method="post" action="/confirm-email">
      <input type="hidden" name="language" value="${language}">
      <input type="hidden" name="token" value="${escape(token)}">
      <p><label>${choose}<br>
        <input type="password" name="password" minlength="8" maxlength="200" autocomplete="new-password" required></label></p>
      <p><label>${repeat}<br>
        <input type="password" name="repeated" autocomplete="new-password" required></label></p>
      <button>${confirm}</button>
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
