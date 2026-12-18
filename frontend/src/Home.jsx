import { useState } from 'react';
import AiBadge from './AiBadge';

const EXAMPLES = [
  'https://github.com/pallets/itsdangerous.git',
  'https://github.com/pallets/click.git',
  'https://github.com/psf/requests.git',
];

const FEATURES = [
  {
    icon: '◎',
    title: 'Deterministic AST map',
    body: 'Python’s own ast module parses every file. Classes, functions, methods and call edges are mapped without running any code.',
  },
  {
    icon: '⟲',
    title: 'Blast-radius audits',
    body: 'Pick a function and see every caller up to three levels deep, then get a markdown risk report you can attach to a PR.',
  },
  {
    icon: '⌁',
    title: 'Self-hosted AI',
    body: 'Chat and audits run on a local Ollama model on the owner’s own GPU, not a cloud AI API.',
  },
];

const STEPS = [
  ['01', 'Clone', 'Shallow-clones the repo into a temp folder.'],
  ['02', 'Parse', 'Walks the syntax tree and resolves imports and self.calls.'],
  ['03', 'Graph', 'Builds a dependency graph of folders, files and functions.'],
  ['04', 'Ask', 'Inspect source, trace callers and chat with a local LLM.'],
];

// Decorative constellation for the hero.
const DOTS = [
  [12, 30, 9, 'teal'], [26, 18, 4, 'blue'], [34, 42, 6, 'teal'], [48, 24, 3, 'yellow'],
  [58, 52, 8, 'teal'], [70, 30, 4, 'blue'], [82, 46, 6, 'teal'], [90, 20, 3, 'purple'],
  [20, 64, 3, 'blue'], [42, 72, 4, 'purple'], [66, 76, 3, 'yellow'], [86, 72, 4, 'blue'],
];
const LINKS = [[0, 1], [0, 2], [2, 3], [2, 4], [4, 5], [4, 6], [6, 7], [0, 8], [4, 9], [4, 10], [6, 11], [5, 6]];
const COLORS = { teal: '#2dd4bf', blue: '#3b82f6', yellow: '#facc15', purple: '#a78bfa' };

export default function Home({ onAnalyze, ai }) {
  const [url, setUrl] = useState('');
  const submit = (value = url) => {
    if (value.trim()) onAnalyze(value.trim());
  };

  return (
    <div className="h-screen overflow-y-auto bg-[var(--bg)] text-gray-200">
      <nav className="sticky top-0 z-20 h-14 flex items-center px-8 border-b border-[var(--line)] bg-[var(--bg)]/85 backdrop-blur">
        <div className="flex items-center gap-2 text-[15px] font-bold text-gray-100">
          <span className="text-teal-400">&gt;_</span> CodeImpact
        </div>
        <div className="ml-auto flex items-center gap-3 text-[11px]">
          <AiBadge ai={ai} />
          <a
            href="https://github.com/dekuotaku123/CodeImpact-Graph"
            target="_blank"
            rel="noreferrer"
            className="px-2.5 py-1 rounded border border-[var(--line)] text-gray-400 hover:text-gray-200"
          >
            GitHub ↗
          </a>
        </div>
      </nav>

      {/* Hero */}
      <section className="relative overflow-hidden graph-bg border-b border-[var(--line)]">
        <svg className="absolute inset-0 w-full h-full opacity-40 pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
          {LINKS.map(([a, b], i) => (
            <line key={i} x1={DOTS[a][0]} y1={DOTS[a][1]} x2={DOTS[b][0]} y2={DOTS[b][1]} stroke="#2dd4bf" strokeOpacity="0.25" strokeWidth="0.15" />
          ))}
        </svg>
        <div className="absolute inset-0 pointer-events-none">
          {DOTS.map(([x, y, r, c], i) => (
            <span
              key={i}
              className="absolute rounded-full animate-pulse"
              style={{
                left: `${x}%`, top: `${y}%`, width: r * 2, height: r * 2,
                background: COLORS[c], opacity: 0.35, animationDelay: `${i * 0.3}s`,
                transform: 'translate(-50%, -50%)',
              }}
            />
          ))}
        </div>

        <div className="relative max-w-3xl mx-auto px-6 py-28 text-center">
          <span className="inline-block px-3 py-1 mb-6 text-[11px] text-teal-300 border border-teal-400/30 rounded-full bg-teal-400/5">
            AST static analysis · local LLM · zero cloud
          </span>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-gray-50 leading-tight">
            See what breaks <span className="text-teal-400">before</span> you change it.
          </h1>
          <p className="mt-5 text-[14px] text-gray-400 leading-relaxed max-w-xl mx-auto">
            Paste a Python repository. CodeImpact maps its architecture into an interactive graph,
            traces the blast radius of any function, and answers questions with a model running on the owner’s own machine.
          </p>

          <form
            onSubmit={(e) => { e.preventDefault(); submit(); }}
            className="mt-10 flex items-center gap-2 p-1.5 bg-[var(--panel)] border border-[var(--line)] rounded-lg shadow-2xl shadow-teal-950/30 focus-within:border-teal-400/50"
          >
            <span className="pl-3 text-teal-400 text-[13px]">$</span>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://github.com/owner/repo.git"
              className="flex-1 min-w-0 bg-transparent px-2 py-2.5 text-[13px] placeholder:text-gray-600 focus:outline-none"
              autoFocus
            />
            <button
              type="submit"
              disabled={!url.trim()}
              className="px-5 py-2.5 bg-teal-400 hover:bg-teal-300 disabled:bg-gray-700 disabled:text-gray-500 text-gray-950 font-semibold rounded text-[13px] cursor-pointer"
            >
              Analyze →
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[11.5px]">
            <span className="text-gray-600">Try:</span>
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                onClick={() => submit(ex)}
                className="px-2.5 py-1 rounded border border-[var(--line)] text-gray-400 hover:text-teal-300 hover:border-teal-400/40 cursor-pointer"
              >
                {ex.replace('https://github.com/', '').replace('.git', '')}
              </button>
            ))}
          </div>

          <p className="mt-6 text-[11.5px] text-gray-500">
            {!ai.reachable
              ? 'Server is waking up… (free hosting sleeps when idle, give it ~30 s)'
              : ai.online
                ? `AI chat & audits are live, powered by ${ai.model} on the owner’s PC.`
                : 'Graph exploration is always available. AI chat & audits come online when the owner switches them on.'}
          </p>
        </div>
      </section>

      {/* Features */}
      <section className="max-w-5xl mx-auto px-6 py-20 grid md:grid-cols-3 gap-4">
        {FEATURES.map((f) => (
          <div key={f.title} className="p-6 bg-[var(--panel)] border border-[var(--line)] rounded-lg hover:border-teal-400/30 transition-colors">
            <div className="w-9 h-9 flex items-center justify-center rounded bg-teal-400/10 text-teal-300 text-lg">{f.icon}</div>
            <h3 className="mt-4 text-[14px] font-semibold text-gray-100">{f.title}</h3>
            <p className="mt-2 text-[12.5px] text-gray-500 leading-relaxed">{f.body}</p>
          </div>
        ))}
      </section>

      {/* How it works */}
      <section className="max-w-5xl mx-auto px-6 pb-24">
        <h2 className="text-[12px] uppercase tracking-widest text-gray-500 mb-6">How it works</h2>
        <div className="grid md:grid-cols-4 border border-[var(--line)] rounded-lg overflow-hidden">
          {STEPS.map(([n, title, body], i) => (
            <div key={n} className={`p-6 bg-[var(--panel)] ${i ? 'md:border-l border-t md:border-t-0 border-[var(--line)]' : ''}`}>
              <span className="text-teal-400 text-[12px]">{n}</span>
              <h4 className="mt-2 text-[13.5px] font-semibold text-gray-100">{title}</h4>
              <p className="mt-1.5 text-[12px] text-gray-500 leading-relaxed">{body}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-[var(--line)] py-6 text-center text-[11px] text-gray-600">
        CodeImpact-Graph · FastAPI + React + Ollama ·{' '}
        <a href="#/admin" className="hover:text-gray-400">admin</a>
      </footer>
    </div>
  );
}
