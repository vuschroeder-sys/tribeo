// Trial only: what Tribeo's server would do for encrypted chats, for two phones in the same home network.
// It keeps everything in memory and never sees a readable message. Made-up messages only; there is no sign-in.
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { pathToFileURL } from "node:url";

const MAX_BODY = 2_000_000;
class Refusal extends Error {
  constructor(status, reason) {
    super(reason);
    this.status = status;
  }
}
const required = (value, name) => {
  if (typeof value !== "string" || !value || value.length > MAX_BODY) throw new Refusal(400, `${name}_missing`);
  return value;
};

export function createRelay() {
  /** name -> { epoch, groupInfo, log, joined, leaving } */
  const chats = new Map();
  const chatOf = (name) => {
    const chat = chats.get(name);
    if (!chat) throw new Refusal(404, "no_chat");
    return chat;
  };
  /** Bytes travel as base64 text. `phone` is one installation of the app, `name` the person. */
  const operations = {
    /** Whoever comes first makes the chat; everybody else is told to join. */
    create({ chat, phone, name, groupInfo }) {
      if (chats.has(chat)) return { created: false };
      chats.set(chat, {
        epoch: 0, groupInfo: required(groupInfo, "groupInfo"), log: [], joined: new Map([[required(phone, "phone"), 0]]), leaving: new Set(),
        names: new Map([[phone, required(name, "name")]]),
      });
      return { created: true };
    },
    /** What a phone needs to join, or null when there is no chat yet. */
    groupInfo: ({ chat }) => ({ groupInfo: chats.get(chat)?.groupInfo ?? null }),
    /** Exactly one change of keys for each epoch: the second one has to try again. `joins`: the phone is new in the chat. */
    change({ chat, phone, name, epoch, commit, groupInfo, joins = false, removes = null }) {
      const found = chatOf(chat);
      if (epoch !== found.epoch) return { accepted: false };
      found.epoch++;
      found.groupInfo = required(groupInfo, "groupInfo");
      found.log.push({ phone: required(phone, "phone"), isChange: true, bytes: required(commit, "commit") });
      if (joins) {
        found.joined.set(phone, found.log.length); // nothing older: the phone could not read it anyway
        found.names.set(phone, required(name, "name"));
        found.leaving.delete(name);
      }
      if (removes) found.leaving.delete(removes);
      return { accepted: true };
    },
    send({ chat, phone, bytes }) {
      const found = chatOf(chat);
      if (!found.joined.has(phone)) throw new Refusal(403, "not_in_chat");
      found.log.push({ phone, isChange: false, bytes: required(bytes, "bytes") });
      return {};
    },
    /** Everything new since `after`, without what this phone sent itself. `leaving`: whom the next phone that writes takes out first. */
    read({ chat, phone, after = 0 }) {
      const found = chatOf(chat);
      const start = found.joined.get(phone);
      if (start === undefined) throw new Refusal(403, "not_in_chat");
      const from = Math.max(start, after);
      return {
        entries: found.log.slice(from).filter((entry) => entry.phone !== phone).map(({ isChange, bytes }) => ({ isChange, bytes })),
        next: found.log.length, leaving: [...found.leaving],
      };
    },
    /** Delivery stops at once; the keys change when another phone takes the person out. */
    leave({ chat, phone }) {
      const found = chatOf(chat);
      const name = found.names.get(phone);
      if (!found.joined.delete(phone)) return {};
      if (![...found.joined.keys()].some((other) => found.names.get(other) === name)) found.leaving.add(name);
      return {};
    },
    /** To begin the trial again. */
    reset() {
      chats.clear();
      return {};
    },
  };

  return createServer(async (request, response) => {
    const answer = (status, body) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    try {
      const name = request.url?.slice(1) ?? "";
      if (request.method !== "POST" || !Object.hasOwn(operations, name)) throw new Refusal(404, "unknown");
      let size = 0;
      const chunks = [];
      for await (const chunk of request) {
        size += chunk.length;
        if (size <= MAX_BODY) chunks.push(chunk);
      }
      if (size > MAX_BODY) throw new Refusal(413, "too_large");
      const input = JSON.parse(Buffer.concat(chunks).toString() || "{}");
      if (name !== "reset") required(input.chat, "chat");
      answer(200, operations[name](input));
    } catch (error) {
      if (error instanceof Refusal) answer(error.status, { reason: error.message });
      else answer(error instanceof SyntaxError ? 400 : 500, { reason: error instanceof SyntaxError ? "no_json" : "internal" });
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const port = Number(process.env.PORT ?? 3900);
  createRelay().listen(port, "0.0.0.0", () => {
    const addresses = Object.values(networkInterfaces()).flat().filter((one) => one.family === "IPv4" && !one.internal).map((one) => `http://${one.address}:${port}`);
    console.log(`Trial relay ready. On the phones, in the same Wi-Fi, use one of:\n${addresses.join("\n")}\nStop it with Ctrl+C; everything is forgotten then.`);
  });
}
