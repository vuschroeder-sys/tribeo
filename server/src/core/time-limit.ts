/** Waits for an outside service no longer than this. What it still does afterwards is not known. */
export async function withTimeLimit(action: () => Promise<void>, limitMs: number) {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DOMException("No answer in time", "TimeoutError")), limitMs);
  });
  try {
    await Promise.race([action(), limit]);
  } finally {
    clearTimeout(timer);
  }
}
