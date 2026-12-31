import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { dayAs } from "./days.mjs";
import { sayIn } from "./texts.mjs";

/** How long something may take to appear. */
const PATIENCE = 5000;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** The calendar's label of a day, such as "Tue 12 Jan" or "Di., 12. Jan.". 0 is today in Berlin. */
const dayLabel = (daysAhead, language) => dayAs(daysAhead, language === "de" ? "de-DE" : "en-GB", { weekday: "short", day: "numeric", month: "short" });

// Runs in the page before the app does.
const inPage = () => {
  const visible = (selector) => [...document.querySelectorAll(selector)].filter((element) => element.offsetParent);
  /** Only the first line: a button may carry a detail below its title. */
  const labelOf = (element) => (element.getAttribute("aria-label") || element.innerText).trim().split("\n")[0];
  window.checks = {
    buttons: (label) => visible("[role=button],[role=tab],[role=checkbox],button")
      .filter((element) => labelOf(element).toLowerCase() === label.toLowerCase()),
    isShown: () => visible("[role=button],button").length > 0,
    /** Without a label: the only field on the screen. */
    field: (label) => visible("input,textarea").filter((element) => !label || element.getAttribute("aria-label") === label).at(-1),
    labels: (start) => visible(`[aria-label^="${start}"]`).map((element) => element.getAttribute("aria-label").slice(start.length)),
    /** The Events on the screen, each with all its text. */
    events: () => visible('[aria-label^="Open "]')
      .map((element) => ({ title: element.getAttribute("aria-label").slice(5), text: element.innerText.replace(/\n+/g, " / ") })),
  };
};

/** Chrome hung before the app was open. */
export class StartHung extends Error {}

/**
 * Opens the app in a Chrome of its own. What comes back is all that a flow works with. Chrome sometimes hangs while
 * starting: after `seconds` it is closed, and StartHung is thrown. `onStarted` gets what must be stopped, at once.
 */
export async function openApp({ chrome, profile, url, report, pictures, language = "en", seconds, onStarted }) {
  const browser = spawn(chrome, [
    "--headless=new", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--hide-scrollbars",
    "--disable-background-networking", "--remote-debugging-port=0", "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  const gone = new Promise((done) => browser.once("exit", done));
  const close = async () => {
    if (browser.exitCode === null && browser.signalCode === null) browser.kill();
    // Chrome sometimes hangs while closing.
    const force = setTimeout(() => browser.kill("SIGKILL"), 3000);
    await gone;
    clearTimeout(force);
  };
  onStarted(close);

  const connect = async () => {
    const debugUrl = await new Promise((done, fail) => {
      let output = "";
      browser.on("error", fail);
      browser.once("exit", () => fail(new Error(`Chrome did not start. ${output}`)));
      browser.stderr.on("data", (data) => {
        output += data;
        const found = output.match(/ws:\/\/\S+/);
        if (found) done(new URL(found[0]));
      });
    });
    const targets = await (await fetch(`http://${debugUrl.host}/json`)).json();
    const socket = new WebSocket(targets.find(({ type }) => type === "page").webSocketDebuggerUrl);
    await new Promise((done, fail) => {
      socket.onopen = done;
      socket.onerror = () => fail(new Error("Chrome does not answer."));
    });
    return createPage({ socket, url, report, pictures, language });
  };
  let timer;
  const tooLong = new Promise((_, fail) => {
    timer = setTimeout(() => fail(new StartHung(`Chrome was not ready after ${seconds} seconds`)), seconds * 1000);
  });
  try {
    return { ...await Promise.race([connect(), tooLong]), close };
  } catch (error) {
    await close();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function createPage({ socket, url, report, pictures, language }) {
  const say = sayIn(language);
  /** Every error and warning of the browser console. */
  const problems = [];
  /** Everything the app asked the network for. */
  const requests = [];
  const answers = new Map();
  let lastId = 0;
  socket.onmessage = ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    if (id) {
      const { done, fail } = answers.get(id);
      answers.delete(id);
      if (error) fail(new Error(error.message));
      else done(result);
    } else if (method === "Network.requestWillBeSent") {
      requests.push({ method: params.request.method, url: params.request.url });
    } else if (method === "Runtime.exceptionThrown") {
      const { exception, text } = params.exceptionDetails;
      problems.push((exception?.description ?? text).slice(0, 300));
    } else if (method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(params.type)) {
      problems.push(params.args.map(({ value, description }) => value ?? description).join(" ").slice(0, 300));
    }
  };
  socket.onclose = () => answers.forEach(({ fail }) => fail(new Error("Chrome was closed.")));
  const send = (method, params = {}) => new Promise((done, fail) => {
    answers.set(++lastId, { done, fail });
    socket.send(JSON.stringify({ id: lastId, method, params }));
  });

  /** Runs a function in the page. */
  const evaluate = async (work, ...args) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression: `(${work})(...${JSON.stringify(args)})`, returnByValue: true, awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };

  /** Asks again until the answer is a yes. Gives the last answer. */
  const until = async (question, patience = PATIENCE) => {
    for (const end = Date.now() + patience; ;) {
      const answer = await question();
      if (answer || Date.now() > end) return answer;
      await sleep(40);
    }
  };
  /** One line of the report. A function is asked until it says yes; use a plain value for what must hold right now. */
  const check = async (name, condition, patience) => report(!!(typeof condition === "function" ? await until(condition, patience) : condition), name);

  const text = () => evaluate(() => document.body.innerText);
  const has = async (pattern) => pattern.test(await text());
  const hasButton = (label) => evaluate((label) => window.checks.buttons(label).length > 0, label);

  const click = async ({ x, y }) => {
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    await sleep(120);
  };
  /**
   * Taps a button like a finger would, once it is there. `onTop` takes the last one of that name, as in a sheet
   * over the page. Throws when the button is missing or covered. Tells whether it was disabled.
   */
  const tap = async (label, { onTop = false } = {}) => {
    const find = () => evaluate((label, onTop) => {
      const element = window.checks.buttons(label).at(onTop ? -1 : 0);
      if (!element) return null;
      element.scrollIntoView({ block: "center" });
      const { x, y, width, height } = element.getBoundingClientRect();
      const middle = { x: x + width / 2, y: y + height / 2 };
      return {
        ...middle, isOff: element.getAttribute("aria-disabled") === "true" || element.disabled === true,
        isReachable: element.contains(document.elementFromPoint(middle.x, middle.y)),
      };
    }, label, onTop);
    const button = await until(async () => {
      const found = await find();
      return found && (found.isReachable || found.isOff) ? found : null;
    });
    if (!button) throw new Error(`the button "${label}" ${await find() ? "is covered" : "is missing"}`);
    await click(button);
    return { isOff: button.isOff };
  };

  /** Writes into the field with this label, in place of what is there. */
  const write = async (label, words) => {
    const isThere = await until(() => evaluate((label) => {
      const field = window.checks.field(label);
      field?.focus();
      field?.select();
      return !!field;
    }, label));
    if (!isThere) throw new Error(`the field "${label ?? ""}" is missing`);
    await send("Input.insertText", { text: words });
    await sleep(60);
  };
  const written = (label) => evaluate((label) => window.checks.field(label)?.value, label);
  const pressEnter = async () => {
    const key = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 };
    await send("Input.dispatchKeyEvent", { type: "keyDown", text: "\r", ...key });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
  };

  /** Taps a day of the calendar, after turning to its month. */
  const pickDay = async (daysAhead) => {
    const label = dayLabel(daysAhead, language);
    if (!await hasButton(label)) {
      while (!(await tap(say("dates.previousMonth"))).isOff);
      while (!await hasButton(label)) await tap(say("dates.nextMonth"));
    }
    await tap(label);
  };

  const isOpen = () => evaluate(() => document.readyState === "complete" && !!window.checks?.isShown()).catch(() => false);
  /** Starts the app anew, as a reload does. */
  const open = async () => {
    await send("Page.navigate", { url });
    // The page before this one was shown too.
    await sleep(100);
    if (!await until(isOpen)) throw new Error("the app does not open");
  };
  const size = (width, height) =>
    send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: pictures ? 2 : 1, mobile: false });

  /** What the browser says its user speaks, such as "de-DE,en". Counts from the next reload on. */
  const setLanguages = async (acceptLanguage) => {
    const { userAgent } = await send("Browser.getVersion");
    await send("Emulation.setUserAgentOverride", { userAgent, acceptLanguage });
  };

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `(${inPage})()` });
  await setLanguages(language);
  await size(400, 862);
  // Otherwise Chrome hides the page when the computer's display goes off, and a hidden app does not ask for news.
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  let otherTab = null;
  await open();

  return {
    /** Puts another tab in front of the app, as if the User had gone elsewhere. */
    leave: async () => {
      await send("Emulation.setFocusEmulationEnabled", { enabled: false });
      otherTab = (await send("Target.createTarget", { url: "about:blank" })).targetId;
      await until(() => evaluate(() => document.visibilityState === "hidden"));
    },
    comeBack: async () => {
      await send("Target.closeTarget", { targetId: otherTab });
      await send("Emulation.setFocusEmulationEnabled", { enabled: true });
      await until(() => evaluate(() => document.visibilityState === "visible"));
    },
    problems, requests, url, say, setLanguages, evaluate, until, check, text, has, hasButton, tap, write, written, pressEnter, open, size, sleep,
    events: () => evaluate(() => window.checks.events()),
    titles: () => evaluate(() => window.checks.events().map(({ title }) => title)),
    /** The rest of every label on the screen that starts like this. */
    labels: (start) => evaluate((start) => window.checks.labels(start), start),
    /** Taps the arrow at the top, wherever it leads. */
    goBack: async () => tap(await evaluate((start) => start + window.checks.labels(start).at(-1), say("common.backTo", { page: "" }))),
    pickDay,
    /** From the first screen to the Feeds. */
    search: async (first, last, categories) => {
      await pickDay(first);
      await pickDay(last);
      await tap("Next");
      for (const category of categories) await tap(category);
      await tap("Show Events");
    },
    /** Whether this button can be seen without scrolling. */
    isInView: (label) => evaluate((label) => {
      const box = window.checks.buttons(label).at(-1)?.getBoundingClientRect();
      return !!box && box.top >= 0 && box.bottom <= window.innerHeight;
    }, label),
    /** Answers the computer's file window with this picture, given as Base64. */
    pickFile: (data, type) => evaluate((data, type) => {
      HTMLInputElement.prototype.click = function () {
        const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
        const files = new DataTransfer();
        files.items.add(new File([bytes], "me", { type }));
        this.files = files.files;
        this.dispatchEvent(new Event("change"));
      };
    }, data, type),
    /** Whatever is cut off, sticks out of the screen or is broken in the middle of a word. For a small phone in every language. */
    misfits: () => evaluate(() => {
      const found = [];
      const scrolls = (element) => element && (/auto|scroll/.test(getComputedStyle(element).overflowX) || scrolls(element.parentElement));
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const element = node.parentElement;
        // The first words of a message may be cut off.
        if (!element.offsetParent || !node.data.trim() || element.closest("[data-testid=preview]")) continue;
        const { textOverflow, whiteSpace } = getComputedStyle(element);
        if (textOverflow === "ellipsis" && whiteSpace === "nowrap" && element.scrollWidth > element.clientWidth + 1) found.push(`cut off: ${node.data}`);
        for (const { 0: word, index } of node.data.matchAll(/[^\s\u2013-]+/g)) {
          range.setStart(node, index);
          range.setEnd(node, index + word.length);
          const lines = new Set([...range.getClientRects()].filter(({ width }) => width > 0).map(({ top }) => Math.round(top)));
          if (lines.size > 1) found.push(`broken word: ${word}`);
          const box = range.getBoundingClientRect();
          if ((box.right > window.innerWidth + 1 || box.left < -1) && !scrolls(element.parentElement)) found.push(`outside: ${word}`);
        }
      }
      return [...new Set(found)];
    }),
    fitsWidth: () => evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    /** Everything a browser would still have after a reload. */
    stored: () => evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, location.href])),
    /** Saved only when PICTURES names a folder. */
    picture: async (name) => {
      if (!pictures) return;
      await sleep(350);
      const { data } = await send("Page.captureScreenshot");
      await writeFile(join(pictures, `${name}.png`), Buffer.from(data, "base64"));
    },
  };
}
