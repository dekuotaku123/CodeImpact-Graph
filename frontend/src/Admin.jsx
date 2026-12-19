import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from './api';

const TOKEN_KEY = 'codeimpact.admin';
const ago = (ts) => {
  if (!ts) return '—';
  const s = Math.max(0, Math.round(Date.now() / 1000 - ts));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : `${Math.round(s / 3600)}h ago`;
};

function Login({ onToken, onHome }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { token } = await apiFetch('/api/admin/login', { method: 'POST', body: { password } });
      sessionStorage.setItem(TOKEN_KEY, token);
      onToken(token);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      setPassword('');
    }
  };

  return (
    <div className="ci-frame"><div className="ci-shell flex items-center justify-center graph-bg text-gray-200">
      <form onSubmit={submit} className="w-80 p-6 bg-[var(--panel)] border border-[var(--line)] rounded-lg space-y-4">
        <button type="button" onClick={onHome} className="text-[15px] font-bold text-gray-100 cursor-pointer">
          <span className="text-violet-400">&gt;_</span> CodeImpact <span className="text-gray-500 font-normal">admin</span>
        </button>
        <input
          type="password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Admin password"
          autoComplete="current-password"
          className="w-full px-3 py-2 bg-[var(--bg)] border border-[var(--line)] rounded text-[13px] focus:outline-none focus:border-violet-400/60"
        />
        {error && <p className="text-[12px] text-red-400">{error}</p>}
        <button
          disabled={busy || !password}
          className="w-full py-2 bg-violet-400 hover:bg-violet-300 disabled:bg-gray-700 disabled:text-gray-500 text-gray-950 font-semibold rounded text-[13px] cursor-pointer"
        >
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <p className="text-[11px] text-gray-600">5 attempts per 15 minutes.</p>
      </form>
    </div></div>
  );
}

function NumberField({ label, value, onCommit, suffix }) {
  const [v, setV] = useState(value);
  return (
    <label className="flex items-center justify-between gap-3 py-2 text-[12.5px] text-gray-300">
      {label}
      <span className="flex items-center gap-2 text-gray-500">
        <input
          type="number"
          min={0}
          value={v}
          onChange={(e) => setV(e.target.value)}
          onBlur={() => Number(v) !== value && onCommit(Number(v))}
          className="w-20 px-2 py-1 bg-[var(--bg)] border border-[var(--line)] rounded text-right text-gray-200 focus:outline-none focus:border-violet-400/60"
        />
        {suffix}
      </span>
    </label>
  );
}

export default function Admin({ onHome, onAiChanged }) {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY));
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const signOut = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setState(null);
  }, []);

  const call = useCallback(async (path, body) => {
    try {
      const data = await apiFetch(path, { method: body ? 'POST' : 'GET', body, token });
      setError('');
      return data;
    } catch (err) {
      if (err.status === 401) signOut();
      setError(err.message);
      return null;
    }
  }, [token, signOut]);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    const load = async () => {
      const data = await call('/api/admin/state');
      if (alive && data) setState(data);
    };
    load();
    const t = setInterval(load, 4000);
    return () => { alive = false; clearInterval(t); };
  }, [token, call]);

  const save = async (patch) => {
    setSaving(true);
    const data = await call('/api/admin/settings', patch);
    if (data) setState((s) => ({ ...s, ...data }));
    setSaving(false);
    onAiChanged();
  };

  if (!token) return <Login onToken={setToken} onHome={onHome} />;

  const agent = state?.agent;
  const live = state && state.enabled && agent?.online && state.model;

  return (
    <div className="ci-frame"><div className="ci-shell overflow-y-auto text-gray-200">
      <nav className="app-header h-12 flex items-center gap-4 px-6 border-b border-[var(--line)]">
        <button onClick={onHome} className="text-[15px] font-bold text-gray-100 cursor-pointer">
          <span className="text-violet-400">&gt;_</span> CodeImpact <span className="text-gray-500 font-normal">admin</span>
        </button>
        <button onClick={signOut} className="ml-auto text-[12px] text-gray-400 hover:text-gray-200 cursor-pointer">Sign out</button>
      </nav>

      <main className="max-w-4xl mx-auto px-6 py-8 space-y-5">
        {error && <p className="px-4 py-2 rounded border border-red-400/30 text-[12px] text-red-400">{error}</p>}
        {!state ? (
          <p className="text-[13px] text-gray-500">Loading…</p>
        ) : (
          <>
            {/* Master switch */}
            <section className={`p-6 rounded-lg border ${state.enabled ? 'border-violet-400/40 bg-violet-400/5' : 'border-[var(--line)] bg-[var(--panel)]'}`}>
              <div className="flex items-center gap-6">
                <div className="flex-1">
                  <h1 className="text-lg font-bold text-gray-100">Allow AI requests to my PC</h1>
                  <p className="mt-1 text-[12.5px] text-gray-400 leading-relaxed">
                    When off, the server never forwards anything to your machine and visitors see “AI offline”.
                    It always starts <span className="text-gray-200">off</span> after a server restart.
                  </p>
                </div>
                <button
                  onClick={() => save({ enabled: !state.enabled })}
                  disabled={saving}
                  aria-pressed={state.enabled}
                  className={`relative w-20 h-10 rounded-full transition-colors cursor-pointer shrink-0 ${state.enabled ? 'bg-violet-400' : 'bg-gray-700'}`}
                >
                  <span className={`absolute top-1 w-8 h-8 rounded-full bg-gray-950 transition-all ${state.enabled ? 'left-11' : 'left-1'}`} />
                </button>
              </div>
              <p className={`mt-4 text-[12px] ${live ? 'text-violet-300' : 'text-gray-500'}`}>
                {live
                  ? `● Live: visitors can use ${state.model}.`
                  : state.enabled
                    ? '○ Switched on, but waiting for your PC agent to connect.'
                    : '○ Off: no requests reach your PC.'}
              </p>
            </section>

            <div className="grid md:grid-cols-2 gap-5">
              {/* Agent */}
              <section className="p-5 rounded-lg border border-[var(--line)] bg-[var(--panel)]">
                <h2 className="text-[13px] font-semibold text-gray-100">PC agent</h2>
                <div className="mt-3 space-y-1.5 text-[12.5px]">
                  <p className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${agent.online ? 'bg-violet-400' : 'bg-red-400'}`} />
                    {agent.online ? 'Connected' : 'Not connected'}
                  </p>
                  <p className="text-gray-500">Connected: {ago(agent.connected_at)} · last seen {ago(agent.last_seen)}</p>
                </div>
                <label className="mt-4 flex items-center justify-between text-[12.5px] text-gray-300">
                  Model
                  <select
                    value={state.model || ''}
                    onChange={(e) => save({ model: e.target.value })}
                    disabled={!agent.models.length}
                    className="bg-[var(--bg)] border border-[var(--line)] rounded px-2 py-1 text-gray-200 focus:outline-none"
                  >
                    {!agent.models.length && <option value="">—</option>}
                    {agent.models.map((m) => <option key={m}>{m}</option>)}
                  </select>
                </label>
                {agent.online && (
                  <button
                    onClick={() => call('/api/admin/agent/disconnect', {})}
                    className="mt-4 text-[12px] px-3 py-1.5 rounded border border-red-400/30 text-red-300 hover:bg-red-400/10 cursor-pointer"
                  >
                    Disconnect agent
                  </button>
                )}
                {!agent.online && (
                  <pre className="mt-4 p-3 rounded bg-[var(--bg)] border border-[var(--line)] text-[11px] text-gray-400 whitespace-pre-wrap">
{`$env:AGENT_TOKEN="<your token>"
python agent.py --server ${window.location.origin.replace(/^http/, 'ws')}`}
                  </pre>
                )}
              </section>

              {/* Usage */}
              <section className="p-5 rounded-lg border border-[var(--line)] bg-[var(--panel)]">
                <h2 className="text-[13px] font-semibold text-gray-100">Usage today</h2>
                <div className="mt-3 flex items-end gap-2">
                  <span className="text-3xl font-bold text-gray-100">{state.jobs_today}</span>
                  <span className="pb-1 text-[12px] text-gray-500">/ {state.daily_cap} AI jobs</span>
                </div>
                <div className="mt-2 h-1.5 rounded bg-gray-800 overflow-hidden">
                  <div className="h-full bg-violet-400" style={{ width: `${Math.min(100, (state.jobs_today / Math.max(1, state.daily_cap)) * 100)}%` }} />
                </div>
                <p className="mt-3 text-[12px] text-gray-500">{state.pending} running now · {state.graphs_cached} graphs cached</p>
              </section>
            </div>

            {/* Guardrails */}
            <section className="p-5 rounded-lg border border-[var(--line)] bg-[var(--panel)]">
              <h2 className="text-[13px] font-semibold text-gray-100">Guardrails</h2>
              <div className="mt-2 grid md:grid-cols-2 gap-x-10 divide-y md:divide-y-0 divide-[var(--line)]">
                <NumberField key={`${state.daily_cap}-${JSON.stringify(state.limits)}`} label="Daily AI job cap (all visitors)" value={state.daily_cap} onCommit={(v) => save({ daily_cap: v })} suffix="/day" />
                <NumberField key={`${state.daily_cap}-${JSON.stringify(state.limits)}`} label="Chat messages per visitor" value={state.limits.chat_per_hour} onCommit={(v) => save({ chat_per_hour: v })} suffix="/hr" />
                <NumberField key={`${state.daily_cap}-${JSON.stringify(state.limits)}`} label="Risk audits per visitor" value={state.limits.audit_per_hour} onCommit={(v) => save({ audit_per_hour: v })} suffix="/hr" />
                <NumberField key={`${state.daily_cap}-${JSON.stringify(state.limits)}`} label="Repo analyses per visitor" value={state.limits.ingest_per_hour} onCommit={(v) => save({ ingest_per_hour: v })} suffix="/hr" />
              </div>
              <p className="mt-3 text-[11.5px] text-gray-600 leading-relaxed">
                Always enforced: public GitHub URLs only, 90 s clone timeout, 300 MB repo limit, 1,500 Python files, max 4 queued AI
                jobs, 1,500-char questions, code context taken from the server’s own graph. The agent also clamps context to 4K tokens and
                only runs chat on models you allowed.
              </p>
            </section>

            {/* Recent jobs */}
            <section className="p-5 rounded-lg border border-[var(--line)] bg-[var(--panel)]">
              <h2 className="text-[13px] font-semibold text-gray-100">Recent AI jobs</h2>
              {state.recent.length === 0 ? (
                <p className="mt-3 text-[12px] text-gray-600">None yet.</p>
              ) : (
                <table className="mt-3 w-full text-[12px]">
                  <thead className="text-gray-500 text-left">
                    <tr><th className="py-1 font-normal">When</th><th className="font-normal">Type</th><th className="font-normal">Visitor</th><th className="font-normal">Status</th><th className="font-normal text-right">Time</th></tr>
                  </thead>
                  <tbody>
                    {state.recent.map((j, i) => (
                      <tr key={i} className="border-t border-[var(--line)] text-gray-300">
                        <td className="py-1.5">{ago(j.ts)}</td>
                        <td>{j.kind}</td>
                        <td className="text-gray-500">#{j.who}</td>
                        <td className={j.status === 'ok' ? 'text-violet-300' : j.status === 'running' ? 'text-amber-300' : 'text-red-400'}>{j.status}</td>
                        <td className="text-right text-gray-500">{j.ms != null ? `${(j.ms / 1000).toFixed(1)}s` : '…'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )}
      </main>
    </div></div>
  );
}
