import { LIMITS, type LimitName, type Limits } from "../core/limits.ts";
import { assertLocal } from "./guard.ts";

/**
 * Other limits for checks that do in a minute what people do in a day, on this computer only:
 * TRIBEO_LIMITS="emailsAMinute=1000,signInsFromOnePlace=1000". What is not named keeps its real number.
 */
export function localLimits(setting: string | undefined, databaseUrl: string): Limits {
  if (!setting) return LIMITS;
  assertLocal(databaseUrl);
  const limits: Limits = { ...LIMITS };
  for (const part of setting.split(",")) {
    const [, name, most] = part.trim().match(/^(\w+)=(\d{1,9})$/) ?? [];
    if (!name || !Object.hasOwn(LIMITS, name)) throw new Error(`TRIBEO_LIMITS: "${part}" is not one of ${Object.keys(LIMITS).join(", ")} with a number, such as emailsAMinute=1000.`);
    limits[name as LimitName] = { ...limits[name as LimitName], most: Number(most) };
  }
  return limits;
}
