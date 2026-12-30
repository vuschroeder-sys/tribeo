import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { createRelay } from "./relay.mjs";

const relay = createRelay();
let url;
before(async () => {
  await new Promise((resolve) => relay.listen(0, "localhost", resolve));
  url = `http://localhost:${relay.address().port}/`;
});
after(() => relay.close());
beforeEach(() => ask("reset"));
const ask = async (name, input = {}) => (await fetch(url + name, { method: "POST", body: JSON.stringify(input) })).json();
const chat = "quiz";
const kim = { chat, phone: "p1", name: "Kim" }, bo = { chat, phone: "p2", name: "Bo" }, mia = { chat, phone: "p3", name: "Mia" };
const change = (epoch, more = {}) => ({ epoch, commit: `c${epoch}`, groupInfo: `g${epoch + 1}`, ...more });

test("the first phone makes the chat, the others join, and each gets only what is new to it", async () => {
  assert.deepEqual(await ask("groupInfo", { chat }), { groupInfo: null });
  assert.deepEqual(await ask("create", { ...kim, groupInfo: "g0" }), { created: true });
  assert.deepEqual(await ask("create", { ...bo, groupInfo: "x" }), { created: false });
  assert.deepEqual(await ask("groupInfo", { chat }), { groupInfo: "g0" });
  assert.deepEqual(await ask("change", { ...bo, ...change(0, { joins: true }) }), { accepted: true });
  await ask("send", { ...kim, bytes: "m1" });
  await ask("change", { ...mia, ...change(1, { joins: true }) });
  await ask("send", { ...bo, bytes: "m2" });
  assert.deepEqual((await ask("read", mia)).entries, [{ isChange: false, bytes: "m2" }]);
  const first = await ask("read", kim);
  assert.deepEqual(first.entries.map(({ bytes }) => bytes), ["c0", "c1", "m2"]);
  assert.deepEqual((await ask("read", { ...kim, after: first.next })).entries, []);
});

test("of two changes at once one is accepted", async () => {
  await ask("create", { ...kim, groupInfo: "g0" });
  const answers = await Promise.all([bo, mia].map((person) => ask("change", { ...person, ...change(0, { joins: true }) })));
  assert.deepEqual(answers.map(({ accepted }) => accepted).sort(), [false, true]);
  assert.deepEqual(await ask("groupInfo", { chat }), { groupInfo: "g1" });
});

test("whoever leaves gets nothing any more and is named until another phone takes them out", async () => {
  await ask("create", { ...kim, groupInfo: "g0" });
  await ask("change", { ...bo, ...change(0, { joins: true }) });
  await ask("leave", bo);
  assert.deepEqual(await ask("read", bo), { reason: "not_in_chat" });
  assert.deepEqual(await ask("send", { ...bo, bytes: "x" }), { reason: "not_in_chat" });
  assert.deepEqual((await ask("read", kim)).leaving, ["Bo"]);
  await ask("change", { ...kim, ...change(1, { removes: "Bo" }) });
  assert.deepEqual((await ask("read", kim)).leaving, []);
});

test("a new phone of the same person: leaving with the old one does not take the person out", async () => {
  await ask("create", { ...kim, groupInfo: "g0" });
  await ask("change", { ...kim, phone: "p1-new", ...change(0, { joins: true }) });
  await ask("leave", kim);
  assert.deepEqual((await ask("read", { ...kim, phone: "p1-new" })).leaving, []);
});

test("nonsense is refused and does not stop the relay", async () => {
  for (const [name, body] of [["nothing", "{}"], ["send", "{"], ["send", "{}"], ["send", `{"chat":"x","phone":"y"}`], ["toString", "{}"]]) {
    assert.ok((await fetch(url + name, { method: "POST", body })).status >= 400);
  }
  assert.equal((await fetch(url)).status, 404);
  assert.deepEqual(await ask("reset"), {});
});
