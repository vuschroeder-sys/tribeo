import type { ClientBase } from "pg";
import { CoreError, describeError } from "../core/errors.ts";
import type { Image } from "../core/services.ts";

interface Storage {
  save(image: Image): Promise<{ path: string }>;
  remove(path: string): Promise<void>;
}
type Transaction = <T>(action: (db: ClientBase) => Promise<T>) => Promise<T>;

/**
 * Stores a picture and then saves what it belongs to. When that fails, the picture is deleted again,
 * because nobody else would ever do it. `whereUsed` is a query for the path that finds a row if
 * something was saved after all: the database may have saved and only its answer was lost.
 */
export async function withStoredImage<T>(
  options: { storage: Storage; image: Image; transaction: Transaction; whereUsed: string },
  save: (path: string) => Promise<T>,
): Promise<T> {
  const { path } = await options.storage.save(options.image);
  try {
    return await save(path);
  } catch (error) {
    if (!(await isUsed(path, options))) await removeUnused(options.storage, path);
    throw error;
  }
}

/** When in doubt, yes: an image too many does less harm than one that is missing. */
async function isUsed(path: string, { transaction, whereUsed }: { transaction: Transaction; whereUsed: string }) {
  try {
    return await transaction(async (db) => Boolean((await db.query(whereUsed, [path])).rowCount));
  } catch (error) {
    // Refused because the account is gone, and everything of theirs with it.
    return !(error instanceof CoreError);
  }
}

export async function removeUnused(storage: Storage, path: string) {
  await storage.remove(path).catch((error: unknown) =>
    console.error("An unused image could not be deleted:", describeError(error)));
}
