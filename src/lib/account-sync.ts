/** Keeps the list of this browser and the one of an account the same, whatever happens to the connection and however many
 * devices are open. The browser notes what the account had the last time that both agreed. What is different here has yet to
 * be saved, even if the page was closed in between, and what is different there was changed on another device. */
import { joinAccount, same, savedOf, type Fleet, type Saved } from "./fleet";

export type Saving = "off" | "saving" | "saved" | "failed";
export type Remote = {
  read: () => Promise<{ saved: Saved; /** Null when there is nothing yet. */ version: string | null }>;
  /** Only writes over the version that it is given. Answers with the new one, or with null when somebody else has written since. */
  write: (saved: Saved, version: string | null) => Promise<string | null>;
};
type Store = { get: () => { fleet: Fleet }; change: (update: (fleet: Fleet) => Fleet) => void };

/** Long enough to type a number, and short enough that few would close the page before. */
const PAUSE_MS = 400;
const RETRIES_MS = [3_000, 10_000, 30_000, 60_000];
/** Coming back to the page asks the account again, but not at every blink. */
const RECENT_MS = 10_000;
const MAX_CONFLICTS = 5;

export function createSync(owner: string, remote: Remote, store: Store, report: (saving: Saving) => void) {
  let stopped = false, running = false, again = false, stale = true, open = false, failures = 0, readAt = 0, timer: ReturnType<typeof setTimeout> | undefined;
  const pending = () => { const { fleet } = store.get(); return fleet.owner !== owner || !fleet.agreed || !same(fleet, fleet.agreed); };

  async function run() {
    clearTimeout(timer);
    if (stopped) return;
    if (running) { again = true; return; }
    running = true;
    try {
      let conflicts = 0;
      do {
        again = false;
        if (stale || store.get().fleet.owner !== owner) {
          const { saved, version } = await remote.read();
          if (stopped) return;
          store.change(fleet => joinAccount(fleet, owner, saved, version, open));
          stale = false; open = true; readAt = Date.now();
        }
        if (!pending()) continue;
        report("saving");
        const { fleet } = store.get(), sent = savedOf(fleet), version = await remote.write(sent, fleet.version);
        if (stopped) return;
        if (version === null) {
          // Another device was faster. What it wrote has to be joined with this first.
          if (++conflicts > MAX_CONFLICTS) throw new Error("The account keeps changing");
          stale = again = true;
        } else {
          store.change(now => ({ ...now, agreed: sent, version }));
          again ||= pending();
        }
      } while (again);
      failures = 0; report("saved");
    } catch {
      if (stopped) return;
      stale = true; report("failed");
      timer = setTimeout(run, RETRIES_MS[Math.min(failures++, RETRIES_MS.length - 1)]);
    } finally { running = false; }
  }

  return {
    start: run,
    /** Something may have changed here. */
    changed: () => {
      if (stopped || running || !pending()) return;
      report("saving"); clearTimeout(timer); timer = setTimeout(run, PAUSE_MS);
    },
    /** The page is about to be left, so there is no time to wait. */
    flush: () => { if (pending()) void run(); },
    /** The page is looked at again, or the connection is back. */
    refresh: () => { if (failures || pending() || Date.now() - readAt > RECENT_MS) { stale = true; void run(); } },
    stop: () => { stopped = true; clearTimeout(timer); report("off"); },
  };
}
