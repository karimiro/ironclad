import { create } from 'zustand';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { getSupabase, supabaseConfigured } from './lib/supabase';
import { useTracker } from './store';
import { contentSignature, isPristineState, mergeTrackerStates, statesEqual } from './lib/merge';
import { sanitizeState } from './lib/model';
import type { TrackerState } from './lib/types';

/**
 * Account + cloud sync layer (Supabase Auth + Postgres).
 *
 * Design goals:
 * - Optional: without env vars the app stays 100% local and no UI changes.
 * - Local-first: every change is saved on the device first; the cloud is a
 *   backup that merges with local data (see lib/merge.ts).
 * - The monotonic clock stays the source of truth for time. Syncing can only
 *   raise the protected high-water mark, never lower it.
 * - Signing out wipes the local copy so the next person on this browser starts
 *   fresh; the data stays safe in the signed-in account.
 */

export interface CloudUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

interface CloudStore {
  /** True when Supabase env vars are configured. */
  available: boolean;
  /** True after the initial session restore finished. */
  authReady: boolean;
  user: CloudUser | null;
  /** A sign-in request (OAuth redirect, magic link, sign-out) is in flight. */
  authBusy: boolean;
  syncing: boolean;
  lastSyncedAt: number | null;
  syncError: string | null;
  authError: string | null;
  authNotice: string | null;

  signInWithGoogle: () => Promise<void>;
  sendMagicLink: (email: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
  clearAuthMessages: () => void;
}

export const useCloud = create<CloudStore>((set, get) => ({
  available: supabaseConfigured,
  authReady: false,
  user: null,
  authBusy: false,
  syncing: false,
  lastSyncedAt: null,
  syncError: null,
  authError: null,
  authNotice: null,

  signInWithGoogle: async () => {
    const client = getSupabase();
    if (!client) return;
    set({ authBusy: true, authError: null, authNotice: null });
    try {
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: getRedirectUrl(), queryParams: { prompt: 'select_account' } },
      });
      if (error) {
        set({ authBusy: false, authError: friendlyAuthError(error.message) });
        return;
      }
      // The browser is navigating to Google. Release the button if the user
      // comes back with the Back button.
      window.setTimeout(() => {
        if (get().authBusy) set({ authBusy: false });
      }, 20_000);
    } catch (err) {
      set({ authBusy: false, authError: friendlyAuthError(errorText(err)) });
    }
  },

  sendMagicLink: async (emailInput) => {
    const client = getSupabase();
    if (!client) return false;
    const email = emailInput.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      set({ authError: 'Please enter a valid email address.', authNotice: null });
      return false;
    }
    set({ authBusy: true, authError: null, authNotice: null });
    try {
      const { error } = await client.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: getRedirectUrl(), shouldCreateUser: true },
      });
      if (error) {
        set({ authBusy: false, authError: friendlyAuthError(error.message) });
        return false;
      }
      set({
        authBusy: false,
        authNotice: `Check your inbox — we sent a sign-in link to ${email}. Open it on this device to finish signing in.`,
      });
      return true;
    } catch (err) {
      set({ authBusy: false, authError: friendlyAuthError(errorText(err)) });
      return false;
    }
  },

  signOut: async () => {
    const client = getSupabase();
    if (!client) return;
    set({ authBusy: true, authError: null, authNotice: null });
    explicitSignOut = true;
    try {
      const { error } = await client.auth.signOut();
      if (error) {
        // Offline or the session was already revoked: still clear this device.
        await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
      }
    } catch {
      await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    } finally {
      explicitSignOut = false;
    }
    applyLocalSignOut();
    useTracker.getState().showToast('Signed out. Your streak is safe in your account and was removed from this device.', {
      tone: 'success',
    });
  },

  syncNow: async () => {
    await runSync();
  },

  clearAuthMessages: () => set({ authError: null, authNotice: null }),
}));

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

const TABLE = 'tracker_states';
const MAX_SYNC_ATTEMPTS = 4;

function getRedirectUrl(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

function errorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message: unknown }).message);
  return '';
}

function mapUser(user: User): CloudUser {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const email = user.email ?? '';
  const name =
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    email.split('@')[0] ||
    'Friend';
  const avatarUrl =
    typeof meta.avatar_url === 'string' ? meta.avatar_url : typeof meta.picture === 'string' ? meta.picture : null;
  return { id: user.id, email, name, avatarUrl };
}

function friendlyAuthError(message: string): string {
  const m = (message || '').toLowerCase();
  if (m.includes('rate limit') || m.includes('too many')) {
    return 'Too many sign-in emails requested. Wait a few minutes and try again.';
  }
  if (m.includes('failed to fetch') || m.includes('networkerror') || m.includes('load failed') || m.includes('network')) {
    return 'Could not reach the sign-in service. Check your internet connection and try again.';
  }
  if (m.includes('provider is not enabled') || m.includes('unsupported provider')) {
    return 'Google sign-in is not enabled for this project yet. Use email sign-in below, or enable Google in Supabase.';
  }
  if (m.includes('access_denied') || m.includes('cancelled') || m.includes('canceled')) {
    return 'Sign-in was cancelled. You can try again any time.';
  }
  if (m.includes('invalid email') || m.includes('unable to validate email')) {
    return 'Please enter a valid email address.';
  }
  if (m.includes('signups not allowed') || m.includes('signup is disabled')) {
    return 'New accounts are disabled for this project. Enable sign-ups in Supabase → Authentication → Providers.';
  }
  return message ? `Sign-in failed: ${message}` : 'Sign-in failed. Please try again.';
}

function friendlySyncError(err: unknown): string {
  const raw = errorText(err);
  const m = raw.toLowerCase();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'You are offline. Changes are saved on this device and will sync when you reconnect.';
  }
  if (m.includes('failed to fetch') || m.includes('networkerror') || m.includes('load failed') || m.includes('fetch failed')) {
    return 'Could not reach cloud sync. Changes are saved on this device and will sync when you reconnect.';
  }
  if (m.includes('does not exist') || m.includes('could not find the table') || m.includes('schema cache')) {
    return 'Cloud sync is not set up yet: the tracker_states table is missing. Run supabase/schema.sql in your Supabase SQL editor.';
  }
  if (m.includes('row-level security') || m.includes('permission denied')) {
    return 'Cloud sync was blocked by database permissions. Re-run supabase/schema.sql to restore the access rules.';
  }
  return raw ? `Sync paused: ${raw}` : 'Sync paused. Changes are saved on this device and will retry automatically.';
}

/* ------------------------------------------------------------------ */
/*  URL cleanup + auth errors                                          */
/* ------------------------------------------------------------------ */

const AUTH_QUERY_KEYS = [
  'code',
  'state',
  'error',
  'error_code',
  'error_description',
  'access_token',
  'refresh_token',
  'expires_in',
  'expires_at',
  'token_type',
  'provider_token',
  'provider_refresh_token',
  'type',
];

function takeAuthErrorFromUrl(): string | null {
  try {
    const url = new URL(window.location.href);
    const hash = url.hash.startsWith('#') ? url.hash.slice(1) : '';
    const hashParams = new URLSearchParams(hash.includes('=') ? hash : '');
    const code = url.searchParams.get('error_code') || hashParams.get('error_code') || '';
    const desc =
      url.searchParams.get('error_description') ||
      hashParams.get('error_description') ||
      url.searchParams.get('error') ||
      hashParams.get('error') ||
      '';
    if (!desc && !code) return null;
    if (code === 'otp_expired' || /expired/i.test(desc)) {
      return 'That sign-in link has expired or was already used. Request a new one below.';
    }
    if (/access_denied|cancel/i.test(desc)) return 'Sign-in was cancelled. You can try again any time.';
    return friendlyAuthError(desc);
  } catch {
    return null;
  }
}

function cleanAuthUrl(): void {
  try {
    const url = new URL(window.location.href);
    let changed = false;
    for (const key of AUTH_QUERY_KEYS) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    const hash = url.hash.slice(1);
    if (hash && !hash.startsWith('/')) {
      // An auth fragment (tokens or error) replaced the route hash.
      url.hash = '#/dashboard';
      changed = true;
    }
    if (changed) window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/*  Sync engine                                                        */
/* ------------------------------------------------------------------ */

const authStorageKey = 'ironclad.auth.v1';

let initialized = false;
let initialAuthResolved = false;
let activeUserId: string | null = null;
let generation = 0;
let explicitSignOut = false;
let applyingRemote = false;
let lastObservedSignature = '';
let debounceTimer: number | null = null;
let syncChain: Promise<void> | null = null;
let pendingRun = false;
let lastSyncStartedAt = 0;
let removeStoreWatcher: (() => void) | null = null;

function stopSyncTimer(): void {
  if (debounceTimer !== null) {
    window.clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  pendingRun = false;
}

/** Debounced sync after a local change. Also enforces a small gap between runs. */
function scheduleSync(delayMs = 1200): void {
  if (!activeUserId) return;
  if (debounceTimer !== null) return;
  const gap = Math.max(0, 2000 - (Date.now() - lastSyncStartedAt));
  const wait = Math.max(delayMs, gap);
  debounceTimer = window.setTimeout(() => {
    debounceTimer = null;
    void runSync();
  }, wait);
}

function runSync(): Promise<void> {
  if (!activeUserId) return Promise.resolve();
  if (syncChain) {
    pendingRun = true;
    return syncChain;
  }
  const gen = generation;
  const run = (async () => {
    try {
      do {
        pendingRun = false;
        await syncOnce(gen);
      } while (pendingRun && gen === generation && activeUserId);
    } finally {
      syncChain = null;
    }
  })();
  syncChain = run;
  return run;
}

async function pushState(client: SupabaseClient, userId: string, gen: number, state: TrackerState): Promise<void> {
  const { error } = await client
    .from(TABLE)
    .upsert({ user_id: userId, state, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) throw error;
  if (gen !== generation || activeUserId !== userId) return;
}

/** Pull the cloud copy, merge it with this device, apply and push back if needed. */
async function syncOnce(gen: number): Promise<void> {
  const client = getSupabase();
  const userId = activeUserId;
  if (!client || !userId || gen !== generation) return;
  lastSyncStartedAt = Date.now();
  useCloud.setState({ syncing: true, syncError: null });

  try {
    for (let attempt = 0; attempt < MAX_SYNC_ATTEMPTS; attempt += 1) {
      if (gen !== generation || activeUserId !== userId) return;
      const local = useTracker.getState().data;

      const { data, error } = await client.from(TABLE).select('state').eq('user_id', userId).maybeSingle();
      if (error) throw error;
      if (gen !== generation || activeUserId !== userId) return;

      const raw = data && typeof data === 'object' && 'state' in data ? (data as { state: unknown }).state : null;
      const remote = raw ? sanitizeState(raw) : null;

      if (!remote) {
        if (isPristineState(local)) {
          useCloud.setState({ syncing: false, lastSyncedAt: Date.now(), syncError: null });
          return;
        }
        await pushState(client, userId, gen, local);
        if (gen === generation) useCloud.setState({ syncing: false, lastSyncedAt: Date.now(), syncError: null });
        return;
      }

      const merged = mergeTrackerStates(local, remote);

      // The user changed data while we were fetching: retry with fresh state.
      if (contentSignature(useTracker.getState().data) !== contentSignature(local)) continue;

      if (!statesEqual(merged, local)) {
        applyingRemote = true;
        try {
          useTracker.getState().applySyncedState(merged);
        } finally {
          applyingRemote = false;
        }
      }

      const toPush = useTracker.getState().data;
      if (!statesEqual(merged, remote)) {
        await pushState(client, userId, gen, toPush);
      }

      if (gen === generation) useCloud.setState({ syncing: false, lastSyncedAt: Date.now(), syncError: null });
      return;
    }
    if (gen === generation) {
      // Local data kept changing during every attempt. A debounced retry will follow.
      useCloud.setState({ syncing: false });
      scheduleSync(1200);
    }
  } catch (err) {
    if (gen !== generation) return;
    useCloud.setState({ syncing: false, syncError: friendlySyncError(err) });
  }
}

/* ------------------------------------------------------------------ */
/*  Auth transitions                                                   */
/* ------------------------------------------------------------------ */

function wipeLocal(): void {
  applyingRemote = true;
  try {
    useTracker.getState().wipeLocalForSignOut();
  } finally {
    applyingRemote = false;
  }
  lastObservedSignature = contentSignature(useTracker.getState().data);
}

async function handleSignedIn(user: User, announce: boolean): Promise<void> {
  const mapped = mapUser(user);
  const previousId = activeUserId;
  if (previousId === user.id) {
    useCloud.setState({ user: mapped, authReady: true });
    return;
  }

  // A different account was signed in on this tab: remove the old user's data.
  if (previousId) {
    stopSyncTimer();
    generation += 1;
    activeUserId = null;
    wipeLocal();
  }

  activeUserId = user.id;
  const gen = ++generation;
  const wasPristine = isPristineState(useTracker.getState().data);
  useCloud.setState({
    user: mapped,
    authReady: true,
    authError: null,
    authNotice: null,
    authBusy: false,
    syncError: null,
    lastSyncedAt: null,
  });
  cleanAuthUrl();

  await runSync();
  if (gen !== generation || activeUserId !== user.id) return;

  const after = useTracker.getState().data;
  if (announce) {
    useTracker.getState().showToast(`Signed in as ${mapped.email || mapped.name}. Your streak is now synced.`, { tone: 'success' });
  } else if (wasPristine && !isPristineState(after)) {
    useTracker.getState().showToast(`Welcome back, ${mapped.name}. Your streak was restored from your account.`, {
      tone: 'success',
    });
  }
}

/** Session ended without an explicit sign-out (for example token revoked). Keep local data. */
function handleSessionEnded(): void {
  stopSyncTimer();
  activeUserId = null;
  generation += 1;
  useCloud.setState({ user: null, syncing: false, syncError: null, lastSyncedAt: null, authBusy: false });
}

/** Explicit sign-out: clear this device so the next person starts fresh. */
function applyLocalSignOut(): void {
  stopSyncTimer();
  activeUserId = null;
  generation += 1;
  wipeLocal();
  useCloud.setState({ user: null, syncing: false, syncError: null, lastSyncedAt: null, authBusy: false });
  cleanAuthUrl();
}

/* ------------------------------------------------------------------ */
/*  Boot                                                               */
/* ------------------------------------------------------------------ */

let initPromise: Promise<void> | null = null;

/** Initializes auth + cloud sync. Safe to call more than once. */
export function initCloud(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const client = getSupabase();
    if (!client) {
      initialized = true;
      useCloud.setState({ available: false, authReady: true });
      return;
    }
    if (initialized) return;
    initialized = true;

    // Watch local content changes — timer ticks only raise highWater and are ignored.
    lastObservedSignature = contentSignature(useTracker.getState().data);
    removeStoreWatcher = useTracker.subscribe((state) => {
      const sig = contentSignature(state.data);
      if (sig === lastObservedSignature) return;
      lastObservedSignature = sig;
      if (applyingRemote || !activeUserId) return;
      scheduleSync(1200);
    });

    const urlError = takeAuthErrorFromUrl();
    if (urlError) useCloud.setState({ authError: urlError });

    client.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        const announce = initialAuthResolved && event !== 'INITIAL_SESSION';
        void handleSignedIn(session.user, announce);
        return;
      }
      if (event === 'SIGNED_OUT' && !explicitSignOut) {
        handleSessionEnded();
      }
    });

    try {
      const { data, error } = await client.auth.getSession();
      if (error) useCloud.setState({ authError: friendlyAuthError(error.message) });
      if (data.session?.user) {
        await handleSignedIn(data.session.user, false);
      } else if (!useCloud.getState().authError) {
        cleanAuthUrl();
      }
    } catch (err) {
      useCloud.setState({ authError: friendlyAuthError(errorText(err)) });
    } finally {
      initialAuthResolved = true;
      useCloud.setState({ authReady: true });
    }

    // Keep other open tabs on this browser in step with sign-in / sign-out.
    window.addEventListener('storage', (event) => {
      if (event.key !== authStorageKey) return;
      void client.auth
        .getSession()
        .then(({ data }) => {
          if (data.session?.user) {
            void handleSignedIn(data.session.user, true);
          } else if (activeUserId) {
            handleSessionEnded();
          }
        })
        .catch(() => undefined);
    });

    window.addEventListener('online', () => {
      if (activeUserId) scheduleSync(300);
    });
    window.addEventListener('focus', () => {
      if (activeUserId) scheduleSync(800);
    });
    window.addEventListener('pageshow', () => {
      if (useCloud.getState().authBusy) useCloud.setState({ authBusy: false });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && activeUserId) scheduleSync(500);
    });
    window.setInterval(() => {
      if (activeUserId && document.visibilityState === 'visible') scheduleSync(200);
    }, 60_000);
  })();
  return initPromise;
}

/** Test-only / hot-reload safety: detach the store watcher. */
export function __resetCloudWatcher(): void {
  removeStoreWatcher?.();
  removeStoreWatcher = null;
}
