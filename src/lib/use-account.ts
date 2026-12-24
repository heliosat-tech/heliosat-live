"use client";

/** Who is signed in, and whether what they chose is already in their account. The whole page shares one answer. */
import { useSyncExternalStore } from "react";
import { accountOf } from "@/services/watchPersistenceService";
import { createSync, type Saving } from "./account-sync";
import { createClient } from "./supabase/client";
import { fleetStore } from "./use-fleet";
import { orbitOf } from "./use-satellites";

export type Account = { /** False until the browser has said who is signed in, and for good where there are no accounts. */ known: boolean; user: { id: string; email: string | null } | null; admin: boolean; saving: Saving };
const nobody: Account = { known: false, user: null, admin: false, saving: "off" };

let account = nobody, started = false, answered = () => {};
const listeners = new Set<() => void>();
const change = (next: Partial<Account>) => { account = { ...account, ...next }; for (const listener of [...listeners]) listener(); };

/** Settles once what the account keeps is here, or there is nothing to wait for. */
export const accountRead = new Promise<void>(resolve => { answered = resolve; });

function start() {
  const supabase = createClient();
  if (!supabase) return answered();
  let sync: ReturnType<typeof createSync> | null = null;

  // It says who is signed in right away, and then every time that it changes, also from another tab.
  supabase.auth.onAuthStateChange((_event, session) => {
    const user = session?.user ?? null;
    if (account.known && user?.id === account.user?.id) return;
    sync?.stop(); sync = null;
    change({ ...nobody, known: true, user: user && { id: user.id, email: user.email ?? null } });
    if (!user) return answered();
    sync = createSync(user.id, accountOf(supabase, user.id, orbitOf), fleetStore, saving => { change({ saving }); if (saving === "saved" || saving === "failed") answered(); });
    void sync.start();
    void supabase.from("profiles").select("cargo").eq("id", user.id).maybeSingle<{ cargo: string | null }>()
      .then(({ data }) => { if (account.user?.id === user.id) change({ admin: data?.cargo === "admin" }); });
  });

  // Tabs in the background only follow the one in use.
  fleetStore.subscribe(() => { if (!document.hidden) sync?.changed(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) sync?.flush(); else sync?.refresh(); });
  window.addEventListener("online", () => sync?.refresh());
}

const ASK = "heliosat:sign-in";
/** Opens the window to sign in from anywhere in the page. */
export const askToSignIn = () => { window.dispatchEvent(new Event(ASK)); };
export function onAskToSignIn(listener: () => void) {
  window.addEventListener(ASK, listener);
  return () => window.removeEventListener(ASK, listener);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) { started = true; start(); }
  return () => { listeners.delete(listener); };
}
export const accountNow = () => account;
export const useAccount = () => useSyncExternalStore(subscribe, () => account, () => nobody);
