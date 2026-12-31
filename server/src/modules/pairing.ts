// What the clock does for Pairing: ends Pairs whose time is over and finds new ones.
import type { ClientBase } from "pg";
import { z } from "zod";
import { describeError } from "../core/errors.ts";
import { command, type Context } from "../core/operation.ts";
import { INTENTS, type Intent, type Judge, JudgeError, type PairingText, type Provenance } from "../matching/judge.ts";
import { type ChosenPair, choosePairs, type DirectedJudgment, runPairingCycle } from "../matching/pairing.ts";
import { areBlocked } from "./blocks.ts";
import { hasRunningMembership } from "./memberships.ts";
import { toPairingText } from "./pairing-profile.ts";
import { endPairs, lockIntents, ofUser, pairLasts } from "./pairs.ts";
import { TIME_ZONE } from "./values.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** When calls failed or not every candidate fitted into them. */
const TRY_AGAIN = 10 * MINUTE;
/** How long a cycle keeps others away from its Event after its last sign of life. Longer than any one call to the judge. */
const BUSY = 10 * MINUTE;

/**
 * Ends Pairs in which not both wrote within 24 hours, Pairs whose other half deleted the account, and
 * the Pairing of Users without a running Membership.
 */
export const endOverduePairs = command({
  access: "schedule",
  input: z.strictObject({}),
  async run({ transaction, now }): Promise<{ endedPairs: number }> {
    // Several short transactions: acceptances are always locked before Pairs, never after.
    let endedPairs = await transaction((db) => endPairs(db, now, `NOT ${pairLasts("$1")}`, [now]));
    endedPairs += await transaction((db) => endPairs(db, now,
      "EXISTS (SELECT 1 FROM tribeo.pair_members pm WHERE pm.pair_id = p.id AND pm.user_id IS NULL)", []));

    const { rows: lapsed } = await transaction((db) => db.query(
      `SELECT DISTINCT a.user_id AS id FROM tribeo.intents i JOIN tribeo.accepted_events a ON a.id = i.accepted_event_id
       WHERE i.pairing_since IS NOT NULL AND NOT ${hasRunningMembership("a.user_id", "$1")}`,
      [now],
    ));
    for (const { id } of lapsed) endedPairs += await transaction(async (db) => {
      const { rows: accepted } = await db.query("SELECT id FROM tribeo.accepted_events WHERE user_id = $1 ORDER BY id FOR UPDATE", [id]);
      const ended = await endPairs(db, now, ofUser("$1"), [id]);
      await lockIntents(db, accepted.map((one) => one.id));
      const theirs = "accepted_event_id IN (SELECT id FROM tribeo.accepted_events WHERE user_id = $1)";
      await db.query(`DELETE FROM tribeo.intents WHERE intent = 'dating' AND ${theirs}`, [id]);
      await db.query(`UPDATE tribeo.intents SET pairing_since = NULL, looked_at = NULL, next_look_at = NULL WHERE ${theirs}`, [id]);
      return ended;
    });
    return { endedPairs };
  },
});

/** Looks for Pairs at every Event where someone has just started looking, or was last looked for a day ago. */
export const runPairingCycles = command({
  access: "schedule",
  input: z.strictObject({}),
  async run(context): Promise<{ newPairs: number }> {
    const { rows } = await context.transaction((db) => db.query(
      `SELECT DISTINCT a.occurrence_id AS id ${LOOKING} AND i.next_look_at <= $1`, [context.now]));
    let newPairs = 0;
    for (const { id } of rows) {
      // Whoever is looking stays due, so it goes on by itself the next day.
      if (!(await context.aiMayWork("pairing"))) break;
      try {
        newPairs += await runAlone(context, id);
      } catch (error) {
        // Deleted in the meantime: nothing went wrong.
        const { rowCount: exists } = await context.transaction((db) => db.query("SELECT 1 FROM tribeo.occurrences WHERE id = $1", [id]));
        if (!exists) continue;
        // One Event must not keep the others waiting.
        console.error("A Pairing cycle failed:", describeError(error));
      }
    }
    return { newPairs };
  },
});

/**
 * SQL: those looking for a Pair, before the Event starts at time $1. i is their Intent, a their acceptance. Whoever
 * has no photo, because an Admin removed it, is passed over, and goes on where they were once there is a new one.
 */
const LOOKING = `
  FROM tribeo.intents i
  JOIN tribeo.accepted_events a ON a.id = i.accepted_event_id
  JOIN tribeo.occurrences o ON o.id = a.occurrence_id
  WHERE i.pairing_since IS NOT NULL AND o.starts_at > $1 AND o.cancelled_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM tribeo.pair_members pm
                    WHERE pm.user_id = a.user_id AND pm.occurrence_id = a.occurrence_id AND pm.is_open)
    AND EXISTS (SELECT 1 FROM tribeo.users photo WHERE photo.id = a.user_id AND photo.photo_path IS NOT NULL)`;

interface Seeker { acceptedEventId: string; userId: string; intent: Intent }

/**
 * Runs a cycle unless one is running for this Event already; then whoever is new waits until the next
 * minute. Two at once would ask the judge the same things twice. The mark ends by itself, so a cycle
 * that crashed blocks the Event for ten minutes at most.
 */
async function runAlone(context: Context<"schedule">, occurrenceId: string): Promise<number> {
  const { transaction, timeNow } = context;
  const runId = crypto.randomUUID();
  const busyUntil = () => new Date(timeNow().getTime() + BUSY);
  const { rowCount: isMine } = await transaction((db) => db.query(
    `INSERT INTO tribeo.pairing_runs (occurrence_id, run_id, busy_until) VALUES ($1, $2, $3)
     ON CONFLICT (occurrence_id) DO UPDATE SET run_id = excluded.run_id, busy_until = excluded.busy_until
     WHERE pairing_runs.busy_until <= $4`,
    [occurrenceId, runId, busyUntil(), timeNow()],
  ));
  if (!isMine) return 0;

  let lastSign = timeNow().getTime();
  const signOfLife = async () => {
    if (timeNow().getTime() < lastSign + MINUTE) return;
    lastSign = timeNow().getTime();
    await transaction((db) => db.query(
      "UPDATE tribeo.pairing_runs SET busy_until = $3 WHERE occurrence_id = $1 AND run_id = $2", [occurrenceId, runId, busyUntil()]));
  };
  try {
    return await runCycle(context, occurrenceId, signOfLife);
  } finally {
    await transaction((db) => db.query("DELETE FROM tribeo.pairing_runs WHERE occurrence_id = $1 AND run_id = $2", [occurrenceId, runId]));
  }
}

async function runCycle(
  { transaction, services, recordAiCall, timeNow, counter }: Context<"schedule">, occurrenceId: string, signOfLife: () => Promise<void>,
): Promise<number> {
  const begin = timeNow();
  const plan = await transaction(async (db) => {
    const { rows: seekers } = await db.query<Seeker & { isDue: boolean }>(
      `SELECT a.id AS "acceptedEventId", a.user_id AS "userId", i.intent, i.next_look_at <= $1 AS "isDue" ${LOOKING} AND a.occurrence_id = $2`,
      [begin, occurrenceId],
    );
    if (!seekers.some(({ isDue }) => isDue)) return null;
    await setNextLook(db, seekers, new Date(begin.getTime() + TRY_AGAIN));
    const profiles = await readProfiles(db, seekers.map(({ userId }) => userId));
    const possible = [];
    const waiting = new Set<string>();
    let nextLook = begin.getTime() + DAY;
    for (const intent of INTENTS) {
      const notYet = await readNotYet(db, occurrenceId, intent, begin);
      const eligible = (await readEligible(db, occurrenceId, intent, begin)).filter((two) => {
        const until = notYet(...two);
        if (until === null) return true;
        two.forEach((user) => waiting.add(user));
        nextLook = Math.min(nextLook, until.getTime());
        return false;
      });
      possible.push({ intent, eligible, known: await readJudgments(db, occurrenceId, intent) });
    }
    return { seekers, profiles, possible, waiting, nextLook };
  });
  if (!plan) return 0;

  // No database connection is held here: this can take minutes.
  const texts = new Map([...plan.profiles].map(([id, { text }]) => [id, text]));
  const judged: { intent: Intent; judgments: DirectedJudgment<string>[] }[] = [];
  /** Those for whom not everyone was looked at: they are not told that nobody fits. */
  const unfinished = new Set(plan.waiting);
  let isComplete = true;
  let isLogged = false;
  for (const { intent, eligible: everyone, known } of plan.possible) {
    const { eligible, budgets, withoutBudget } = await setAside(counter, everyone, known, signOfLife);
    withoutBudget.forEach((user) => unfinished.add(user));
    const userWith = new Map([...texts].map(([user, text]) => [text, user]));
    const spent = new Map<string, number>();
    const underWay: Promise<unknown>[] = [];
    // Noted as each call returns: an unexpected error in one must not make the others look free.
    const note = async (user: PairingText, call: Provenance | JudgeError) => {
      spent.set(userWith.get(user)!, (call instanceof JudgeError ? call.call : call)?.inputTokens ?? 0);
      await recordAiCall("pairing", call);
    };
    const ask: Judge["judgeCandidates"] = async (asked, user, candidates) => {
      await signOfLife();
      try {
        const answer = await services.judge.judgeCandidates(asked, user, candidates);
        await note(user, answer.provenance);
        return answer;
      } catch (error) {
        // A mistake of our own counts as a failed call too. Otherwise the answers of the others, already paid for, would be
        // lost and bought again at every cycle.
        if (!(error instanceof JudgeError) && !isLogged) {
          isLogged = true; // once a cycle is enough
          console.error("A Pairing call failed unexpectedly:", describeError(error));
        }
        const failed = error instanceof JudgeError ? error : new JudgeError("unusable_answer");
        await note(user, failed);
        throw failed;
      }
    };
    const judge: Pick<Judge, "judgeCandidates"> = {
      judgeCandidates(...input) {
        const answer = ask(...input);
        underWay.push(answer);
        return answer;
      },
    };
    let result: Awaited<ReturnType<typeof runPairingCycle<string>>>;
    try {
      if (!eligible.length) continue;
      result = await runPairingCycle({ ...services.judge, ...judge }, { intent, profiles: texts, eligible, known });
    } finally {
      await Promise.allSettled(underWay);
      for (const [user, budget] of budgets) await budget.settle(spent.get(user) ?? 0);
    }
    for (const { user } of result.failed) unfinished.add(user);
    if (result.failed.length || result.postponed) isComplete = false;
    judged.push({ intent, judgments: result.judged });
  }

  return transaction(async (db) => {
    // Whoever switches Pairing off, withdraws or ends their consent takes the same lock first.
    const { rows: locked } = await db.query("SELECT id FROM tribeo.accepted_events WHERE id = ANY ($1) ORDER BY id FOR UPDATE",
      [plan.seekers.map(({ acceptedEventId }) => acceptedEventId)]);
    // Taken anew, because the judge may have needed minutes: the Event may have started, and a Pair's 24 hours begin now.
    const now = timeNow();
    for (const { intent, judgments } of judged) await saveJudgments(db, occurrenceId, intent, judgments, plan.profiles);

    // Read again: while the judge was thinking, people may have left or changed their Profile. Whoever has
    // only just come is not locked and could be leaving at this moment, so they wait for the next cycle.
    const options = [];
    for (const intent of INTENTS) {
      options.push({
        intent, eligible: await readEligible(db, occurrenceId, intent, now, locked.map(({ id }) => id)), judgments: await readJudgments(db, occurrenceId, intent),
      });
    }
    const pairs = chooseAcrossIntents(options);
    for (const pair of pairs) await createPair(db, occurrenceId, pair, now);

    // Whoever changed their Profile meanwhile has not been looked at as they are now: the next cycle comes soon.
    const profiles = await readProfiles(db, plan.seekers.map(({ userId }) => userId));
    const lookedAt = plan.seekers.filter(({ userId }) => profiles.get(userId)?.version === plan.profiles.get(userId)?.version);
    await setNextLook(db, lookedAt, new Date(isComplete ? Math.min(plan.nextLook, now.getTime() + DAY) : now.getTime() + TRY_AGAIN));
    await db.query(`UPDATE tribeo.intents SET looked_at = $3 WHERE ${ONLY_THESE}`,
      [...toArrays(lookedAt.filter(({ userId }) => !unfinished.has(userId))), now]);
    return pairs.length;
  });
}

/**
 * Sets aside the cost of one call for everyone who still has to be judged for. Whoever has used up their budget is
 * left out, except where their side is known already: those Pairs cost them nothing.
 */
async function setAside(
  counter: Context<"schedule">["counter"], possible: (readonly [string, string])[], known: DirectedJudgment<string>[], signOfLife: () => Promise<void>,
) {
  const isKnown = new Set(known.map(({ user, candidate }) => `${user} ${candidate}`));
  const mustAsk = ([a, b]: readonly [string, string]) => [[a, b], [b, a]].filter(([user, candidate]) => !isKnown.has(`${user} ${candidate}`)).map(([user]) => user!);
  const budgets = new Map<string, { settle(tokens: number): Promise<void> }>();
  const withoutBudget = new Set<string>();
  for (const user of new Set(possible.flatMap(mustAsk))) {
    await signOfLife();
    const budget = await counter.setAsideTokens(user);
    if (budget) budgets.set(user, budget);
    else withoutBudget.add(user);
  }
  return { budgets, withoutBudget, eligible: possible.filter((two) => !mustAsk(two).some((user) => withoutBudget.has(user))) };
}

/** Someone may look with both Intents but have only one open Pair: the best score of either comes first. */
export function chooseAcrossIntents(
  options: { intent: Intent; eligible: (readonly [string, string])[]; judgments: DirectedJudgment<string>[] }[],
): (ChosenPair<string> & { intent: Intent })[] {
  const taken = new Set<string>();
  const isFree = (two: readonly string[]) => !two.some((user) => taken.has(user));
  const choose = (option: (typeof options)[number]) => choosePairs(option.eligible.filter(isFree), option.judgments);
  const open = options.map((option) => ({ option, pairs: choose(option) }));
  const chosen: (ChosenPair<string> & { intent: Intent })[] = [];
  while (true) {
    const best = open.filter(({ pairs }) => pairs.length).sort((a, b) => b.pairs[0]!.score - a.pairs[0]!.score)[0];
    if (!best) return chosen;
    const pair = best.pairs.shift()!;
    chosen.push({ ...pair, intent: best.option.intent });
    pair.users.forEach((user) => taken.add(user));
    // The other list stays right unless it had plans for one of these two.
    for (const other of open) if (other.pairs.some(({ users }) => !isFree(users))) other.pairs = choose(other.option);
  }
}

/** SQL: exactly the Intents of these seekers ($1 and $2, from toArrays), not a second one picked in the meantime. */
const ONLY_THESE = `pairing_since IS NOT NULL
  AND (accepted_event_id, intent) IN (SELECT * FROM unnest($1::uuid[], $2::text[]))`;
const toArrays = (seekers: Seeker[]) =>
  [seekers.map(({ acceptedEventId }) => acceptedEventId), seekers.map(({ intent }) => intent)] as const;

async function setNextLook(db: ClientBase, seekers: Seeker[], at: Date) {
  await lockIntents(db, seekers.map(({ acceptedEventId }) => acceptedEventId));
  await db.query(`UPDATE tribeo.intents SET next_look_at = $3 WHERE ${ONLY_THESE}`, [...toArrays(seekers), at]);
}

/** Only of those with a photo: somebody whose photo was removed while the judge was thinking has not been looked at. */
type Profiles = Map<string, { text: PairingText; version: number }>;
async function readProfiles(db: ClientBase, userIds: string[]): Promise<Profiles> {
  const { rows } = await db.query(
    `SELECT user_id AS id, version, who_are_you AS "whoAreYou", looking_for AS "lookingFor", not_looking_for AS "notLookingFor",
            interests, job, industry, relationship, has_children AS "hasChildren", education
     FROM tribeo.pairing_profiles
     WHERE user_id = ANY ($1) AND EXISTS (SELECT 1 FROM tribeo.users u WHERE u.id = user_id AND u.photo_path IS NOT NULL)`,
    [userIds],
  );
  return new Map(rows.map(({ id, version, ...profile }) => [id, { version, text: toPairingText(profile) }]));
}

/** SQL: do the wishes of `one` admit `other`? Only the year of birth is known, so either of two ages may fit. */
const admits = (one: string, other: string) => `(
  (cardinality(${one}.wished_genders) = 0 OR ${other}.gender = ANY (${one}.wished_genders))
  AND (${one}.wished_age_min IS NULL OR ${other}.age >= ${one}.wished_age_min)
  AND (${one}.wished_age_max IS NULL OR ${other}.age - 1 <= ${one}.wished_age_max)
  AND ($3 <> 'dating' OR (
    (${one}.dating_intent = 'open' OR ${other}.dating_intent IN ('open', ${one}.dating_intent))
    AND (${one}.wished_height_min IS NULL OR ${other}.height_cm >= ${one}.wished_height_min)
    AND (${one}.wished_height_max IS NULL OR ${other}.height_cm <= ${one}.wished_height_max)
    AND (cardinality(${one}.wished_physiques) = 0 OR ${other}.physique = ANY (${one}.wished_physiques)))))`;

/**
 * The hard filter: who may be paired with whom at this Occurrence for this Intent. Each two Users once.
 * `only`: none but those with these acceptances.
 */
async function readEligible(
  db: ClientBase, occurrenceId: string, intent: Intent, now: Date, only: string[] | null = null,
): Promise<[string, string][]> {
  const { rows } = await db.query(
    `WITH seeker AS (
       SELECT u.id, u.gender, u.languages, pp.wished_genders, pp.wished_age_min, pp.wished_age_max,
              extract(year FROM o.starts_at AT TIME ZONE '${TIME_ZONE}') - u.year_of_birth AS age,
              d.intent AS dating_intent, d.height_cm, d.wished_height_min, d.wished_height_max, d.physique, d.wished_physiques
       ${LOOKING.replace("WHERE", `
       JOIN tribeo.users u ON u.id = a.user_id
       JOIN tribeo.pairing_profiles pp ON pp.user_id = u.id
       LEFT JOIN tribeo.dating_sections d ON d.user_id = u.id
       WHERE`)} AND a.occurrence_id = $2 AND i.intent = $3
         AND ($4::uuid[] IS NULL OR a.id = ANY ($4))
         AND ($3 <> 'dating' OR d.user_id IS NOT NULL)
         AND ${hasRunningMembership("u.id", "$1")}
     )
     SELECT x.id AS one, y.id AS other FROM seeker x JOIN seeker y ON x.id < y.id
     WHERE x.languages && y.languages AND ${admits("x", "y")} AND ${admits("y", "x")}
       AND NOT EXISTS (SELECT 1 FROM tribeo.pair_members before
                       JOIN tribeo.pair_members with_whom ON with_whom.pair_id = before.pair_id
                       WHERE before.occurrence_id = $2 AND before.user_id = x.id AND with_whom.user_id = y.id)
       AND NOT EXISTS (SELECT 1 FROM tribeo.kept_apart k WHERE k.user_a = x.id AND k.user_b = y.id)
       AND NOT ${areBlocked("x.id", "y.id")}
     ORDER BY x.id, y.id`,
    [now, occurrenceId, intent, only],
  );
  return rows.map(({ one, other }) => [one, other]);
}

/**
 * Asking costs money, so the judge is asked about the same two at most once a day and Event, however
 * often they change their Profiles. Consenting to dating anew does not get around that, although the
 * old answers are deleted. Returns until when two people have to wait; null: they may be judged, or have been.
 */
async function readNotYet(db: ClientBase, occurrenceId: string, intent: Intent, now: Date) {
  const { rows: outdated } = await db.query<{ one: string; other: string; until: Date }>(
    `SELECT j.user_id AS one, j.candidate_id AS other, j.judged_at + interval '24 hours' AS until
     FROM tribeo.pair_judgments j
     JOIN tribeo.pairing_profiles mine ON mine.user_id = j.user_id
     JOIN tribeo.pairing_profiles theirs ON theirs.user_id = j.candidate_id
     WHERE j.occurrence_id = $1 AND j.intent = $2 AND j.judged_at + interval '24 hours' > $3
       AND (mine.version, theirs.version) <> (j.user_version, j.candidate_version)`,
    [occurrenceId, intent, now],
  );
  const { rows: consentedAnew } = intent !== "dating" ? { rows: [] } : await db.query<{ id: string; until: Date }>(
    `SELECT c.user_id AS id, max(c.withdrawn_at) + interval '24 hours' AS until
     FROM tribeo.consents c JOIN tribeo.accepted_events a ON a.user_id = c.user_id AND a.occurrence_id = $1
     WHERE c.purpose = 'dating' AND c.withdrawn_at + interval '24 hours' > $2 GROUP BY c.user_id`,
    [occurrenceId, now],
  );
  const pairs = new Map(outdated.map(({ one, other, until }) => [`${one} ${other}`, until]));
  const people = new Map(consentedAnew.map(({ id, until }) => [id, until]));
  return (a: string, b: string): Date | null => {
    const times = [pairs.get(`${a} ${b}`), pairs.get(`${b} ${a}`), people.get(a), people.get(b)].filter((time) => time !== undefined);
    return times.length ? new Date(Math.max(...times.map((time) => time.getTime()))) : null;
  };
}

/** Only answers about the Profiles as they are now. */
async function readJudgments(db: ClientBase, occurrenceId: string, intent: Intent): Promise<DirectedJudgment<string>[]> {
  const { rows } = await db.query(
    `SELECT j.user_id AS "user", j.candidate_id AS candidate, j.suits_intent AS "suitsIntent", j.nothing_ruled_out AS "nothingRuledOut",
            j.model, j.judged_at AS "judgedAt", j.input_tokens AS "inputTokens"
     FROM tribeo.pair_judgments j
     JOIN tribeo.pairing_profiles mine ON mine.user_id = j.user_id AND mine.version = j.user_version
     JOIN tribeo.pairing_profiles theirs ON theirs.user_id = j.candidate_id AND theirs.version = j.candidate_version
     WHERE j.occurrence_id = $1 AND j.intent = $2`,
    [occurrenceId, intent],
  );
  return rows.map(({ user, candidate, suitsIntent, nothingRuledOut, ...provenance }) =>
    ({ user, candidate, judgment: { suitsIntent, nothingRuledOut }, provenance }));
}

async function saveJudgments(
  db: ClientBase, occurrenceId: string, intent: Intent, judgments: DirectedJudgment<string>[], profiles: Profiles,
) {
  if (intent === "dating") {
    // Whoever has withdrawn the consent in the meantime has no Dating Section any more. Whoever is
    // withdrawing it at this moment waits for this lock, and then deletes what is saved here.
    const people = [...new Set(judgments.flatMap(({ user, candidate }) => [user, candidate]))];
    const { rows: sections } = await db.query<{ id: string }>(
      "SELECT user_id AS id FROM tribeo.dating_sections WHERE user_id = ANY ($1) ORDER BY user_id FOR KEY SHARE", [people]);
    const consenting = new Set(sections.map(({ id }) => id));
    judgments = judgments.filter(({ user, candidate }) => consenting.has(user) && consenting.has(candidate));
  }
  if (!judgments.length) return;
  const rows = judgments.map(({ user, candidate, judgment, provenance }) => ({
    user_id: user, candidate_id: candidate, user_version: profiles.get(user)!.version, candidate_version: profiles.get(candidate)!.version,
    suits_intent: judgment.suitsIntent, nothing_ruled_out: judgment.nothingRuledOut,
    model: provenance.model, judged_at: provenance.judgedAt, input_tokens: provenance.inputTokens,
  }));
  // The join leaves out people who deleted their account in the meantime.
  await db.query(
    `INSERT INTO tribeo.pair_judgments
     SELECT $1, $2, j.user_id, j.candidate_id, j.user_version, j.candidate_version, j.suits_intent, j.nothing_ruled_out,
            j.model, j.judged_at, j.input_tokens
     FROM json_to_recordset($3) AS j (user_id uuid, candidate_id uuid, user_version int, candidate_version int,
       suits_intent double precision, nothing_ruled_out double precision, model text, judged_at timestamptz, input_tokens int)
     JOIN tribeo.users one ON one.id = j.user_id JOIN tribeo.users other ON other.id = j.candidate_id
     ON CONFLICT (occurrence_id, intent, user_id, candidate_id) DO UPDATE SET
       user_version = excluded.user_version, candidate_version = excluded.candidate_version,
       suits_intent = excluded.suits_intent, nothing_ruled_out = excluded.nothing_ruled_out,
       model = excluded.model, judged_at = excluded.judged_at, input_tokens = excluded.input_tokens`,
    [occurrenceId, intent, JSON.stringify(rows)],
  );
}

/** The Pair and its chat start for both at the same moment. */
async function createPair(db: ClientBase, occurrenceId: string, pair: ChosenPair<string> & { intent: Intent }, now: Date) {
  const { rows: [{ id }] } = await db.query( // the ids of the chat and its members are made here and outlive it
    "INSERT INTO tribeo.pairs (occurrence_id, intent, score, created_at) VALUES ($1, $2, $3, $4) RETURNING id",
    [occurrenceId, pair.intent, pair.score, now]);
  await db.query(
    "INSERT INTO tribeo.pair_members (pair_id, occurrence_id, user_id) SELECT $1, $2, unnest($3::uuid[])", [id, occurrenceId, pair.users]);
  await db.query("INSERT INTO tribeo.chats (id, occurrence_id, pair_id) SELECT chat_id, occurrence_id, id FROM tribeo.pairs WHERE id = $1", [id]);
  await db.query(
    `INSERT INTO tribeo.chat_members (id, chat_id, accepted_event_id)
     SELECT pm.member_id, p.chat_id, a.id FROM tribeo.pair_members pm JOIN tribeo.pairs p ON p.id = pm.pair_id
     JOIN tribeo.accepted_events a ON a.occurrence_id = pm.occurrence_id AND a.user_id = pm.user_id WHERE p.id = $1`,
    [id],
  );
}
