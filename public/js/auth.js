// Google sign-in and role-based application startup.
(function () {
  'use strict';

  const cfg = window.APP_CONFIG || {};
  const configured = Boolean(cfg.supabaseUrl && cfg.supabaseKey);
  const DEMO_KEY = 'sgt.demoSession';

  const byId = (id) => document.getElementById(id);

  const Auth = {
    configured,
    client: null,
    session: null,
    profile: null,
    mode: null,
    signInWithGoogle,
    openDashboard,
    signOut,
  };
  window.Auth = Auth;

  function openDashboard() {
    if (!Auth.session || !Auth.profile) return;
    history.replaceState(null, '', '#admin');
    window.location.reload();
  }

  /* ── Gate screens ─────────────────────────────────────────────────────── */
  function showGate(state, { message = '', email = '' } = {}) {
    document.body.classList.add('is-gated');
    const gate = byId('auth-gate');
    gate.dataset.state = state;

    const gateErr = byId('gate-error');
    if (gateErr) {
      gateErr.textContent = message;
      gateErr.hidden = !message;
    }

    document.querySelectorAll('.val-gate-email').forEach(el => { el.textContent = email; });
    setBusy(false);
  }

  function setBusy(busy) {
    const btn = byId('btn-google-signin');
    if (!btn) return;
    btn.disabled = busy;
    btn.classList.toggle('is-busy', busy);
  }

  // Drop the OAuth ?code / ?error parameters once they have been handled
  function cleanUrl() {
    const url = new URL(window.location.href);
    let changed = false;
    for (const k of ['code', 'state', 'error', 'error_code', 'error_description']) {
      if (url.searchParams.has(k)) { url.searchParams.delete(k); changed = true; }
    }
    if (changed) history.replaceState(null, '', url.pathname + url.search + url.hash);
  }

  /* ── Start the app for a signed-in person ─────────────────────────────── */
  async function launch(profile, store, targetHash = '') {
    Auth.profile = profile;
    window.AppDataStore = store;
    await store.load();
    document.body.classList.remove('is-gated');
    if (targetHash) history.replaceState(null, '', targetHash);
    window.app = new window.SmartWasteApp(profile);
    window.app.init();
  }

  // The demo lasts for this tab only (a reload stays in it; a new visit shows
  // the sign-in page again), and never grants Admin access
  function demoRemembered() {
    try { return sessionStorage.getItem(DEMO_KEY) === '1'; } catch (e) { return false; }
  }
  function forgetDemo() {
    try { sessionStorage.removeItem(DEMO_KEY); localStorage.removeItem(DEMO_KEY); } catch (e) { /* storage unavailable */ }
  }

  function launchDemo() {
    if (window.app) {
      document.body.classList.remove('is-gated');
      return;
    }
    try { sessionStorage.setItem(DEMO_KEY, '1'); } catch (e) { /* storage unavailable */ }
    Auth.mode = 'demo';
    const store = window.AppDataStore;
    const demoProfile = {
      id: 'demo-visitor',
      fullName: 'Demo Visitor',
      email: 'demo@ward4.local',
      role: 'demo',
      status: 'active',
      avatarUrl: null,
    };
    return launch(demoProfile, store);
  }

  let entering = false;
  async function enter(targetHash = '') {
    if (entering) return;
    entering = true;
    showGate('loading');
    try {
      const { data, error } = await Auth.client.rpc('me');
      if (error) throw new Error(window.SupabaseStore.friendlyError(error));
      const profile = window.SupabaseStore.mapProfile(data);
      Auth.profile = profile;
      Auth.mode = 'supabase';
      if (profile.status === 'suspended') { entering = false; return showGate('suspended', { email: profile.email }); }
      if (profile.role === 'pending') byId('apply-driver-pending').hidden = false;
      if (profile.role === 'pending')     { entering = false; return showGate('pending',   { email: profile.email }); }

      if (targetHash) {
        const result = await Auth.client.rpc('open_municipal_admin_session');
        if (result.error) throw new Error(window.SupabaseStore.friendlyError(result.error));
        if (result.data !== true) {
          history.replaceState(null, '', window.location.pathname);
          window.location.reload();
          return;
        }
        if (profile.role !== 'admin') {
          profile.role = 'admin';
          profile.municipalSession = true;
        }
      } else {
        const approval = await Auth.client.rpc('can_open_municipal_dashboard');
        byId('btn-open-municipal').hidden = Boolean(approval.error) || approval.data !== true;
        if (profile.role === 'admin') {
          profile.regularAdminView = true;
          profile.role = 'driver';
        }
      }
      byId('apply-driver-resident').hidden = profile.role !== 'resident';
      if (profile.role === 'admin') window.DriverApplications.openReview();
      const route = window.AppDataStore.simulation.route;
      await launch(profile, new window.SupabaseStore(Auth.client, profile, route), targetHash);
    } catch (err) {
      entering = false;
      console.error(err);
      showGate('signin', { message: `Could not open your account: ${err.message}` });
    }
  }

  /* ── Actions ──────────────────────────────────────────────────────────── */
  async function signInWithGoogle() {
    if (!configured) {
      showGate('signin', {
        message: 'Google sign-in turns on once Supabase is connected (see README, "Deploy on Supabase"). You can explore the Resident & Driver demo meanwhile.',
      });
      return;
    }
    setBusy(true);
    try {
      const { error } = await Auth.client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin + window.location.pathname,
          queryParams: { prompt: 'select_account' },
        },
      });
      if (error) throw error;
    } catch (error) {
      showGate('signin', { message: error.message });
    }
  }

  async function signOut() {
    if (window.DeviceAccess) window.DeviceAccess.stopLiveTracking();
    if (window.AppSimulatorEngine) window.AppSimulatorEngine.stop();
    forgetDemo();
    if (Auth.mode !== 'demo' && configured && Auth.client) await Auth.client.auth.signOut({ scope: 'local' });
    window.location.replace(window.location.pathname);
  }

  /* ── Boot ─────────────────────────────────────────────────────────────── */
  async function start() {
    byId('btn-google-signin').addEventListener('click', () => signInWithGoogle());
    byId('btn-open-municipal').addEventListener('click', openDashboard);
    byId('btn-demo').addEventListener('click', () => { launchDemo(); });
    document.querySelectorAll('.btn-gate-signout').forEach(b => b.addEventListener('click', signOut));
    byId('btn-gate-recheck').addEventListener('click', () => enter());


    const gate = byId('auth-gate');
    gate.classList.toggle('is-demo', !configured);
    try { localStorage.removeItem(DEMO_KEY); } catch (e) { /* older versions kept the demo flag here */ }

    const target = ['#admin', '#control'].includes(window.location.hash) ? window.location.hash : '';

    if (!configured) {
      return demoRemembered() ? launchDemo() : showGate('signin');
    }

    if (!window.supabase || !window.supabase.createClient) {
      return showGate('signin', { message: 'Could not load the sign-in library. Check your connection and reload.' });
    }

    const params = new URLSearchParams(window.location.search);
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const oauthError = params.get('error_description') || params.get('error')
      || fragment.get('error_description') || fragment.get('error');
    Auth.client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      global: target ? { headers: { 'X-Client-Info': 'sgt-municipal' } } : {},
    });

    showGate('loading');
    const { data, error } = await Auth.client.auth.getSession();
    cleanUrl();
    if (oauthError) return showGate('signin', { message: `Google sign-in did not complete: ${oauthError}` });
    if (error) return showGate('signin', { message: error.message });

    Auth.client.auth.onAuthStateChange((event, session) => {
      if (Auth.mode === 'demo') return;
      if (event === 'SIGNED_OUT') {
        window.location.replace(window.location.pathname);
      } else if (event === 'SIGNED_IN' && session && !Auth.session) {
        Auth.session = session;
        setTimeout(() => enter(target), 0);
      }
    });

    if (data.session) {
      forgetDemo();
      Auth.session = data.session;
      return enter(target);
    }
    return demoRemembered() ? launchDemo() : showGate('signin');
  }

  window.addEventListener('DOMContentLoaded', () => {
    start().catch(err => {
      console.error(err);
      showGate('signin', { message: err.message });
    });
  });
})();
