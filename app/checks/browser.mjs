import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

/** How long something may take to appear. */
const PATIENCE = 5000;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const berlinDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" });
/** The calendar's label of a day, such as "Tue 12 Jan". 0 is today in Berlin. */
function dayLabel(daysAhead) {
  const date = new Date(`${berlinDay.format(new Date())}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + daysAhead);
  const part = (options) => date.toLocaleDateString("en-US", { timeZone: "UTC", ...options });
  return `${part({ weekday: "short" })} ${date.getUTCDate()} ${part({ month: "short" })}`;
}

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

/** Opens the app in a Chrome of its own. What comes back is all that a flow works with. */
export async function openApp({ chrome, profile, url, report, pictures }) {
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

  try {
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
    return { ...await createPage({ socket, url, report, pictures }), close };
  } catch (error) {
    await close();
    throw error;
  }
}

async function createPage({ socket, url, report, pictures }) {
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
    const label = dayLabel(daysAhead);
    if (!await hasButton(label)) {
      while (!(await tap("Previous month")).isOff);
      while (!await hasButton(label)) await tap("Next month");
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

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `(${inPage})()` });
  await size(400, 862);
  await open();

  return {
    problems, requests, url, evaluate, until, check, text, has, hasButton, tap, write, written, pressEnter, open, size, sleep,
    events: () => evaluate(() => window.checks.events()),
    titles: () => evaluate(() => window.checks.events().map(({ title }) => title)),
    /** The rest of every label on the screen that starts like this. */
    labels: (start) => evaluate((start) => window.checks.labels(start), start),
    /** Taps the arrow at the top, wherever it leads. */
    goBack: async () => tap(`Back to ${await evaluate(() => window.checks.labels("Back to ").at(-1))}`),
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
