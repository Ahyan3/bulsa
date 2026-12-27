// The id the database uses to tell a retry from a new entry.
export type RequestIds = ReturnType<typeof requestIds>;

/** Long enough to retry after a dropped connection, short enough that the same coffee tomorrow is a new one. */
const RETRY_MS = 10 * 60_000;

/** Submitting the same values again after a failure keeps the id. New values, a save, or a long wait get a new one. */
export function requestIds(clock: () => number = Date.now) {
  let last: { id: string; values: string; at: number } | null = null;
  return {
    idFor(fd: FormData): string {
      const values = JSON.stringify([...fd].filter(([k]) => k !== "request_id").map(([k, v]) => [k, typeof v === "string" ? v : `${v.name}:${v.size}`]));
      if (last?.values !== values || clock() - last.at > RETRY_MS) last = { id: crypto.randomUUID?.() ?? "", values, at: clock() };
      return last.id;
    },
    done() {
      last = null;
    },
  };
}
