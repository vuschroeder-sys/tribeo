import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "typescript";

const app = resolve(import.meta.dirname, "..");
const CODES = ["en", "de"];
const PLURAL = /_(zero|one|two|few|many|other)$/;
const flat = (value, path = "") => Object.entries(value).flatMap(([key, inner]) =>
  (typeof inner === "string" ? [[path + key, inner]] : flat(inner, `${path}${key}.`)));
const texts = Object.fromEntries(CODES.map((code) => [code, new Map(flat(JSON.parse(readFileSync(join(app, `src/texts/${code}.json`), "utf8"))))]));
/** Whether this key is one form of a plural, and not only a name that ends like one. */
const isPlural = (key) => PLURAL.test(key) && texts.en.has(key.replace(PLURAL, "_one")) && texts.en.has(key.replace(PLURAL, "_other"));
const baseOf = (key) => (isPlural(key) ? key.replace(PLURAL, "") : key);

/** The text of a key as the app shows it. For flows that go through the app in any language. */
export const sayIn = (code) => (key, values = {}) => {
  const base = texts[code].get(key) ?? texts[code].get(`${key}_${new Intl.PluralRules(code).select(values.count)}`);
  if (base === undefined) throw new Error(`there is no text ${key}`);
  return base.replace(/<\/?\w+>/g, "").replace(/\{\{(\w+)\}\}/g, (_, name) => values[name]);
};

/** Both files have the same texts, with the plurals of their language and the same placeholders. */
function compareLanguages() {
  const wrong = [];
  const partsOf = (text) => [...text.matchAll(/\{\{\w+\}\}|<\/?\w+>/g)].map(([part]) => part).sort().join(" ");
  const bases = Object.fromEntries(CODES.map((code) => [code, new Set([...texts[code].keys()].map(baseOf))]));
  for (const [code, other] of [["en", "de"], ["de", "en"]]) {
    for (const base of bases[code]) if (!bases[other].has(base)) wrong.push(`${other}: ${base} is missing`);
    for (const [key, text] of texts[code]) {
      if (!text.trim()) wrong.push(`${code}: ${key} is empty`);
      if (!isPlural(key)) continue;
      const forms = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
      for (const form of forms) if (!texts[code].has(`${baseOf(key)}_${form}`)) wrong.push(`${code}: ${baseOf(key)}_${form} is missing`);
    }
  }
  for (const [key, text] of texts.en) {
    const german = texts.de.get(key);
    if (german !== undefined && partsOf(german) !== partsOf(text)) wrong.push(`de: ${key} has other placeholders than in English`);
  }
  return wrong;
}

/** Attributes whose text nobody reads. */
const SILENT = /^(style|d|viewBox|fill|stroke\w*|preserveAspectRatio|id|key|role|as|name|icon|tone|text|value|about|testID|behavior|resizeMode|animationType|keyboard\w*|auto\w*|returnKeyType|submitBehavior|accessibilityRole|aria-(live|hidden))$/;
/** Stands between tags or in an attribute as it is, also as one side of a choice. */
const isShown = (node) => {
  const { parent } = node;
  const isPart = (ts.isConditionalExpression(parent) && parent.condition !== node) || ts.isParenthesizedExpression(parent) || ts.isTemplateExpression(parent)
    || ts.isTemplateSpan(parent) || (ts.isBinaryExpression(parent) && ["&&", "||", "??"].includes(parent.operatorToken.getText()));
  return isPart ? isShown(parent) : ts.isJsxAttribute(parent) || ts.isJsxExpression(parent);
};
/** Texts that are written directly in the code: anything shown, and elsewhere whatever looks like a sentence or a title. */
function writtenDirectly(name, code) {
  const found = [];
  const file = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
    if (ts.isJsxAttribute(node) && SILENT.test(node.name.getText())) return;
    if (ts.isNewExpression(node) && /^(Error|Intl\.\w+)$/.test(node.expression.getText())) return;
    if (ts.isCallExpression(node) && node.expression.getText().startsWith("console.")) return;
    if (ts.isJsxText(node)) {
      if (/\p{L}/u.test(node.text)) found.push(node.text.trim());
    } else if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      if (isShown(node) ? /\p{L}/u.test(node.text) : /(^|\P{L})\p{Lu}\p{Ll}|\p{L}[,.:!?…]? \p{L}/u.test(node.text)) found.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** Made-up data stands for what Users and Providers write, and that is never translated. */
const MADE_UP = ["src/data/demo-events.ts", "src/data/demo-people.ts", "src/data/demo-judge.ts"];
/** Names of fonts and of languages, each in its own language. */
const NAMES = ["src/theme.ts", "src/languages.ts", "src/i18n.ts"];
/** Names, technical values, and the made-up town. */
const ALLOWED = new Set(["Europe/Berlin", "Enter", "Bearer ", "Brückstadt", "Beispielland"]);

/** Reasons only Providers and Admins get, or that only a fault in the app could cause. */
const NOT_FOR_USERS = new Set([
  "provider_account_required", "admin_required", "login_not_found", "already_resolved", "report_not_found", "occurrence_not_found", "in_the_past", "too_far_ahead", "too_long",
  "capacity_below_taken", "image_missing", "moves_changed", "not_upcoming", "address_not_found", "image_not_found", "photo_changed", "unknown_operation", "invalid_json", "address_lookups_used_up",
]);

/** Needs no browser. Returns one line for everything that is wrong, by the name of the check. */
export function checkTexts() {
  const sources = ["App.tsx", ...readdirSync(join(app, "src"), { recursive: true }).filter((name) => /\.tsx?$/.test(name)).map((name) => `src/${name}`)]
    .map((name) => ({ name, code: readFileSync(join(app, name), "utf8") }));
  const all = sources.map(({ code }) => code).join("\n");
  const keys = [...new Set([...texts.en.keys()].map(baseOf))];

  const isKey = (text) => keys.includes(text) || (/^[a-z]\w*\./.test(text) && keys.some((key) => key.startsWith(text)));
  const direct = sources.filter(({ name }) => ![...MADE_UP, ...NAMES].includes(name))
    .flatMap(({ name, code }) => writtenDirectly(name, code).filter((text) => !ALLOWED.has(text) && !isKey(text)).map((text) => `${name}: ${text}`));
  // The check has to find something too.
  const sample = 'const Page = () => <T as="title" label="Close">Hello {ok ? "Saved it" : `Until ${day}`}{isFull && "full"}{t("event.full")}</T>; const title = "Your Events";';
  const finds = writtenDirectly("page.tsx", sample).filter((text) => !isKey(text)).join("|");
  if (finds !== "Close|Hello|Saved it|Until |full|Your Events") direct.push(`the check itself found only ${finds}`);

  const built = [...all.matchAll(/`([a-z]\w*)\.([^`]*)`/g)].map(([, group, rest]) =>
    new RegExp(`^${group}\\.${rest.replace(/\$\{[^}]*\}/g, "\0").replaceAll(".", "\\.").replaceAll("\0", "\\w+")}$`));
  const unused = keys.filter((key) => !all.includes(`"${key}"`) && !built.some((pattern) => pattern.test(key)));

  const server = join(app, "../server/src");
  const reasons = !existsSync(server) ? [] : readdirSync(server, { recursive: true }).filter((name) => name.endsWith(".ts"))
    .flatMap((name) => [...readFileSync(join(server, name), "utf8").matchAll(/(?:new CoreError\(\s*"\w+",\s*|missing\(|\breason: )"(\w+)"/g)].map(([, reason]) => reason));
  const unnamed = [...new Set(reasons)].filter((reason) => !NOT_FOR_USERS.has(reason) && !texts.en.has(`refusal.${reason}`));

  return [
    ["every text is there in both languages", compareLanguages()], ["no text is written directly in a screen", direct],
    ["every text is used", unused], ["every refusal of the server has a text", unnamed],
  ];
}
