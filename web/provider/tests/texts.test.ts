import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import i18next from "i18next";
import ts from "typescript";
import { firstKnown, LANGUAGES, type Language, message, number, refusalFor, say, settled, t } from "../src/i18n.ts";
import { shortDay, whenText } from "../src/dates.ts";
import { agesText, rhythmText } from "../src/lists.ts";

const flat = (value: object, path = ""): [string, string][] => Object.entries(value).flatMap(([key, inner]) => (typeof inner === "string" ? [[path + key, inner] as [string, string]] : flat(inner, `${path}${key}.`)));
const PLURAL = /_(zero|one|two|few|many|other)$/;
const texts = Object.entries(LANGUAGES).map(([code, { texts }]) => ({ code: code as Language, all: new Map(flat(texts)) }));
const english = texts.find(({ code }) => code === "en")!.all;
const src = new URL("../src/", import.meta.url);
const sources = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((name) => /\.tsx?$/.test(name)).map((name) => ({ name, code: readFileSync(new URL(name, src), "utf8") }));

afterEach(() => i18next.changeLanguage("en"));

test("every language has every text, with its own plurals and the same parts", () => {
  const bases = (all: Map<string, string>) => [...new Set([...all.keys()].map((key) => key.replace(PLURAL, "")))].sort();
  const partsOf = (all: Map<string, string>, base: string) => {
    const some = [...all].filter(([key]) => key.replace(PLURAL, "") === base).map(([, text]) => [...text.matchAll(/\{\{\w+\}\}|<\/?\w+>/g)].map(([part]) => part).sort().join(" "));
    assert.equal(new Set(some).size, 1, `${base}: the plurals differ in their parts`);
    return some[0];
  };
  for (const { code, all } of texts) {
    assert.deepEqual(bases(all), bases(english), code);
    for (const [key, text] of all) assert.ok(text.trim(), `${code}: ${key} is empty`);
    for (const base of bases(all)) {
      assert.equal(partsOf(all, base), partsOf(english, base), `${code}: ${base}`);
      const plurals = [...all.keys()].filter((key) => PLURAL.test(key) && key.replace(PLURAL, "") === base).map((key) => key.match(PLURAL)![1]!);
      if (plurals.length) assert.deepEqual(plurals.sort(), [...new Intl.PluralRules(code).resolvedOptions().pluralCategories].sort(), `${code}: ${base}`);
    }
  }
});

/** Attributes whose text nobody reads. */
const SILENT = /^(className|style|d|viewBox|fill|stroke\w*|stop\w*|transform|preserveAspectRatio|id|key|type|role|rel|href|src|lang|autoComplete|inputMode|look|name|text|value|category|aria-(hidden|describedby|labelledby|live|current))$/;
/** Stands between tags or in an attribute as it is, also as one side of a choice. */
const isShown = (node: ts.Node): boolean => (ts.isConditionalExpression(node.parent) && node.parent.condition !== node) || ts.isParenthesizedExpression(node.parent) || ts.isTemplateExpression(node.parent) || ts.isTemplateSpan(node.parent)
  || (ts.isBinaryExpression(node.parent) && ["&&", "||", "??"].includes(node.parent.operatorToken.getText())) ? isShown(node.parent) : ts.isJsxAttribute(node.parent) || ts.isJsxExpression(node.parent);
/** Texts that are written directly in a page: anything shown, and elsewhere in the code whatever looks like a sentence or a title. */
function writtenDirectly(name: string, code: string): string[] {
  const found: string[] = [];
  const file = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
    if (ts.isJsxAttribute(node) && SILENT.test(node.name.getText())) return;
    if (ts.isNewExpression(node) && /^(Error|Intl\.\w+)$/.test(node.expression.getText())) return;
    if (ts.isCallExpression(node) && node.expression.getText().startsWith("console.")) return;
    if (ts.isJsxText(node)) { if (/\p{L}/u.test(node.text)) found.push(node.text.trim()); }
    else if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      if (isShown(node) ? /\p{L}/u.test(node.text) : /(^|\P{L})\p{Lu}\p{Ll}|\p{L}[,.:!?…]? \p{L}/u.test(node.text)) found.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

test("no page has a text of its own", () => {
  // The names of the brand and of the languages, technical values, and names of keys.
  const allowed = new Set(["Tribeo", "Deutsch", "English", "Europe/Berlin", "StoreContext", "useStore outside of StoreProvider", "This page needs a Provider",
    "UklGR", "Bearer ", "On"]);
  const isAllowed = (text: string) => allowed.has(text) || english.has(text) || [...english.keys()].some((key) => key.replace(PLURAL, "") === text || (text.endsWith(".") && key.startsWith(text)));
  // Made-up data stands for what Providers write, and that is never translated.
  const pages = sources.filter(({ name }) => !["data/demo-data.ts", "data/demo-geocoder.ts"].includes(name));
  const found = pages.flatMap(({ name, code }) => writtenDirectly(name, code).filter((text) => !isAllowed(text)).map((text) => `${name}: ${text}`));
  assert.deepEqual(found, []);
});

test("the check above finds texts between tags, in labels and in code", () => {
  const page = 'const Page = () => <p className="Quiet one" aria-label="Close">Hello <b>{ok ? "Saved it" : `Until ${day}`}</b><img src="a.png" alt="cup" />{isFull && "full"}{t("some.key")}</p>; const title = "Your Events";';
  assert.deepEqual(writtenDirectly("page.tsx", page), ["Close", "Hello", "Saved it", "Until ", "cup", "full", "Your Events"]);
});

test("every text is used somewhere", () => {
  const all = sources.map(({ code }) => code).join("\n");
  const built = [...all.matchAll(/`([a-z]\w*)\.([^`]*)`/g)].map(([, group, rest]) => new RegExp(`^${group}\\.${rest!.replace(/\$\{[^}]*\}/g, "\u0000").replaceAll(".", "\\.").replaceAll("\u0000", "\\w+")}$`));
  const unused = [...english.keys()].map((key) => key.replace(PLURAL, "")).filter((key) => !all.includes(`"${key}"`) && !built.some((pattern) => pattern.test(key)));
  assert.deepEqual([...new Set(unused)], []);
});

test("starts in the browser's language, and in English when there is none of its languages", () => {
  assert.equal(firstKnown(["de-AT", "en"]), "de");
  assert.equal(firstKnown(["en-US", "de"]), "en");
  assert.equal(firstKnown(["fr-FR", "de"]), "de");
  assert.equal(firstKnown(["fr", "tr"]), "en");
  assert.equal(firstKnown([]), "en");
});

test("dates, numbers and plurals follow the language", async () => {
  const [evening, night, days] = [["2027-01-12T18:00:00Z", "2027-01-12T21:00:00Z"], ["2027-01-12T18:00:00Z", "2027-01-13T01:00:00Z"], ["2027-01-12T09:00:00Z", "2027-01-14T17:00:00Z"]] as const;
  const seen = () => [whenText(...evening), whenText(...night), whenText(...days), rhythmText("monthly", "2027-01-26"), rhythmText("every_two_weeks", "2027-01-12"),
    agesText({ minAge: 18, maxAge: null }), number(4.6, 1), number(1500), t("date.count", { count: 1 }), t("date.count", { count: 2 })];
  assert.deepEqual(seen(), ["Tue 12 Jan, 19:00 – 22:00", "Tue 12 Jan, 19:00 – 02:00", "Tue 12 Jan, 10:00 – Thu 14 Jan, 18:00", "Every month on the fourth Tuesday", "Every 2 weeks on Tuesday", "From 18 years", "4.6", "1,500", "1 date", "2 dates"]);
  await i18next.changeLanguage("de");
  assert.deepEqual(seen(), ["Di., 12. Jan., 19:00 – 22:00 Uhr", "Di., 12. Jan., 19:00 – 02:00 Uhr", "Di., 12. Jan., 10:00 Uhr – Do., 14. Jan., 18:00 Uhr", "Jeden vierten Dienstag im Monat", "Alle 2 Wochen am Dienstag", "Ab 18 Jahren", "4,6", "1.500", "1 Termin", "2 Termine"]);
});

test("a kept message follows the language, also the date in it", async () => {
  const kept = message("event.dayIsCancelled", { day: () => shortDay("2027-01-12") });
  const refused = refusalFor("not_upcoming");
  assert.deepEqual([say(kept), say(refused)], ["Tue 12 Jan is cancelled.", "This date is over or already cancelled."]);
  await i18next.changeLanguage("de");
  assert.deepEqual([say(kept), say(refused)], ["Di., 12. Jan. ist abgesagt.", "Dieser Termin ist vorbei oder schon abgesagt."]);
});

test("a refusal nobody has a text for still says something", (context) => {
  context.mock.method(console, "error", () => {});
  assert.equal(say(refusalFor("something_new")), t("refusal.unknown"));
});

test("after signing in, a language picked in this browser stays and is stored, otherwise the page follows the Login", () => {
  assert.deepEqual(settled(null, "de"), { shown: "de", isNew: false });
  assert.deepEqual(settled("en", "de"), { shown: "en", isNew: true });
  assert.deepEqual(settled("en", "en"), { shown: "en", isNew: false });
});
