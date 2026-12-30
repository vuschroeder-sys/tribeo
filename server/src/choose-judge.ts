import type { Services } from "./core/services.ts";
import { JevJudge } from "./matching/jev.ts";
import { StandInJudge } from "./matching/stand-in.ts";

/**
 * The real Jev sends what Users type to another company and costs money, so it needs a setting of
 * its own: TRIBEO_JUDGE=jev. A key alone changes nothing.
 */
export function chooseJudge(databaseUrl: string, env: NodeJS.ProcessEnv = process.env): Pick<Services, "judge" | "judgedBy"> {
  switch (env.TRIBEO_JUDGE || "stand-in") {
    case "stand-in": return { judge: new StandInJudge(databaseUrl), judgedBy: "stand_in" };
    case "jev": return { judge: JevJudge.fromEnvironment(env), judgedBy: "ai" };
    default: throw new Error('TRIBEO_JUDGE must be "stand-in" or "jev".');
  }
}
