import { useEffect, useRef, useState } from 'react';
import './landing.css';

const EXAMPLES = [
  'https://github.com/pallets/itsdangerous.git',
  'https://github.com/pallets/click.git',
  'https://github.com/psf/requests.git',
];

const ICON = {
  graph: <><circle cx="6" cy="6" r="2.5" /><circle cx="18" cy="8" r="2.5" /><circle cx="9" cy="18" r="2.5" /><path d="M8.2 7.2 15.8 7.6M7 8.4l1.5 7.2M16.6 10l-5.8 6.4" /></>,
  cube: <><path d="M12 2 3 7v10l9 5 9-5V7z" /><path d="m3 7 9 5 9-5M12 12v10" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  alert: <><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></>,
  diff: <><circle cx="6" cy="6" r="2.5" /><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="9" r="2.5" /><path d="M6 8.5v7M18 11.5c0 4-6 3-10.5 5.5" /></>,
  lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
};
const Icon = ({ name }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{ICON[name]}</svg>
);

const FEATURES = [
  ['graph', 'Deterministic AST map', 'Python’s own ast module maps classes, functions, methods and call edges, including self.method() resolved to its class. Nothing is executed.'],
  ['cube', '3D / 2D architecture graph', 'A force-directed graph of folders → files → classes → functions. Rotate, zoom, search, and fly to any node.'],
  ['search', 'Graph-RAG retrieval', 'Context is chosen graph-first (selected node, callees, callers), then topped up with code-aware BM25, packed to fit a 4K window.'],
  ['alert', 'Blast-radius audits', 'Every caller up to three levels deep, with their source sent to the model, for a risk report you can attach to a PR.'],
  ['diff', 'PR review from a diff', 'Paste a git diff: hunks map to the changed definitions, their callers are pulled in, and you get severity-ranked issues and a verdict.'],
  ['lock', 'Self-hosted AI', 'Inference runs on Qwen via Ollama on the owner’s own GPU, reached through an outbound agent with an admin kill switch.'],
];

const STEPS = [
  { n: '01', title: 'Parse', tag: 'ast · no execution', body: 'The repo is shallow-cloned and every Python file is walked with the ast module. Each class, function and method becomes a node with its exact source and line range.' },
  { n: '02', title: 'Graph', tag: 'networkx', body: 'Imports and calls are resolved, including self.method() mapped to its class, into a directed call graph. That is what lets us trace a blast radius exactly.' },
  { n: '03', title: 'Retrieve', tag: 'graph + bm25', body: 'For every question, audit or diff, context is chosen graph-first: the node, what it calls, who calls it. Keyword search fills the rest of a 4K-token budget.' },
  { n: '04', title: 'Review', tag: 'qwen3.5 · local', body: 'The local model answers with citations back into the graph. Retrieved nodes glow, so you can see exactly what it looked at.' },
];

// Mini call graph for the product preview (x, y in a 400×460 box).
const G_NODES = [
  ['views.post', 70, 110, 'hot'], ['auth.login', 200, 170, 'sel'], ['db.fetch_user', 300, 110, 'hot'],
  ['auth.verify_password', 250, 265, 'hot'], ['api.routes', 70, 260, ''], ['db.connect', 300, 360, ''],
  ['tests.test_login', 130, 340, 'hot'], ['utils.hash', 210, 415, ''], ['models.User', 50, 405, ''],
];
const G_EDGES = [[0, 1, 1], [1, 2, 1], [1, 3, 1], [6, 1, 1], [4, 0, 0], [2, 5, 0], [3, 7, 0], [4, 8, 0], [6, 7, 0]];

function ProductPreview({ inView }) {
  return (
    <div className={`app-frame ${inView ? 'in-view' : ''}`}>
      <div className="frame-bar"><i /><i /><i /><span className="frame-url">codeimpact · acme/payments-api</span></div>
      <div className="frame-body">
        <div className="f-side">
          <div className="f-label">Repository</div>
          <div className="f-proj">payments-api <small>142 defs</small></div>
          <div className="f-label">Explorer</div>
          <div className="f-row dir">▾ app</div>
          <div className="f-row in"><span className="sq" style={{ background: '#818cf8' }} />auth.py</div>
          <div className="f-row in on"><span className="sq" style={{ background: '#67e8f9' }} />ƒ login</div>
          <div className="f-row in"><span className="sq" style={{ background: '#67e8f9' }} />ƒ verify_password</div>
          <div className="f-row in"><span className="sq" style={{ background: '#818cf8' }} />db.py</div>
          <div className="f-row in"><span className="sq" style={{ background: '#fcd34d' }} />C SessionView</div>
          <div className="f-row dir">▸ tests</div>
        </div>
        <div className="g-mock">
          <svg viewBox="0 0 400 460" preserveAspectRatio="xMidYMid meet">
            {G_EDGES.map(([a, b, hot], i) => (
              <line key={i} className={`e ${hot ? 'hot' : ''}`} x1={G_NODES[a][1]} y1={G_NODES[a][2]} x2={G_NODES[b][1]} y2={G_NODES[b][2]} />
            ))}
            {G_NODES.map(([label, x, y, cls]) => (
              <g key={label}>
                <circle className={`n ${cls}`} cx={x} cy={y} r={cls === 'sel' ? 8 : 5.5} />
                <text className={cls ? 'hot' : ''} x={x + 11} y={y + 4}>{label}</text>
              </g>
            ))}
          </svg>
          <span className="g-chip"><span className="dot ok" />5 retrieved nodes highlighted</span>
        </div>
        <div className="f-review">
          <div className="rv-head"><b>PR Review</b><span className="rv-live"><span className="dot" />qwen3.5:4b</span></div>
          <div className="rv-src"><span>auth.login</span><span>views.post</span><span>tests.test_login</span></div>
          <div className="issue">
            <div className="top"><span className="sev critical">CRITICAL</span><span className="ln">db.py · line 7</span></div>
            <div className="ttl">SQL built with an f-string</div>
            <p><code>fetch_user</code> now interpolates <code>user_id</code>; use a bound parameter.</p>
          </div>
          <div className="issue">
            <div className="top"><span className="sev high">HIGH</span><span className="ln">2 callers</span></div>
            <div className="ttl">Callers expect a dict, now get a tuple</div>
            <p><code>auth.login</code> reads <code>user["hash"]</code>, which will raise.</p>
          </div>
          <div className="issue">
            <div className="top"><span className="sev medium">MEDIUM</span><span className="ln">tests</span></div>
            <div className="ttl">No test covers a missing user</div>
            <p><code>test_login</code> only exercises the happy path.</p>
          </div>
          <div className="verdict"><b>Request changes</b><span>graph-confirmed impact: 3</span></div>
        </div>
      </div>
    </div>
  );
}

function Walkthrough({ rootRef }) {
  const [cur, setCur] = useState(0);
  const [tick, setTick] = useState(0);
  const [hover, setHover] = useState(false);
  const [visible, setVisible] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { root: rootRef.current, threshold: 0.35 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [rootRef]);

  const show = (i) => { setCur((i + STEPS.length) % STEPS.length); setTick((t) => t + 1); };
  const paused = hover || !visible;

  return (
    <div className={`how ${paused ? 'paused' : ''}`} ref={ref} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <ol className="how-steps">
        {STEPS.map((s, i) => (
          <li key={s.n} className={`how-step ${i === cur ? 'on' : ''}`}>
            <button type="button" onClick={() => show(i)}>
              <span className="hn">{s.n}</span><span className="ht">{s.title}</span><span className="hk">{s.tag}</span>
            </button>
            <p>{s.body}</p>
            <span className="prog">
              <i key={`${i}-${tick}`} onAnimationEnd={() => i === cur && show(cur + 1)} />
            </span>
          </li>
        ))}
      </ol>

      <div className="how-stage" aria-live="polite">
        <div className="stage-bar"><span className="dotlive" /><span>{STEPS[cur].title}</span><span className="stage-path">acme/payments-api</span></div>
        {cur === 0 && (
          <div className="scene on" key={`s0-${tick}`}>
            <div className="sc-input st" style={{ '--i': 0 }}><span className="muted">$ analyze</span> github.com/acme/payments-api <span className="sc-pill">parsing</span></div>
            <ul className="sc-files">
              {[['app/auth.py', '4 defs'], ['app/db.py', '3 defs'], ['README.md', 'not python', 1], ['app/views.py', '6 defs'], ['assets/logo.png', 'skipped', 1], ['tests/test_auth.py', '9 defs']].map(([f, m, skip], i) => (
                <li key={f} className={`st ${skip ? 'skip' : ''}`} style={{ '--i': i + 1 }}><span className="ck">{skip ? '✕' : '✓'}</span>{f}<em>{m}</em></li>
              ))}
            </ul>
            <div className="sc-foot st" style={{ '--i': 8 }}><b>142</b> definitions <span className="muted">· 0 lines executed</span></div>
          </div>
        )}
        {cur === 1 && (
          <div className="scene on" key={`s1-${tick}`}>
            <div className="sc-file st" style={{ '--i': 0 }}>resolved call edges</div>
            {[['views.SessionView.post', 'auth.login'], ['auth.login', 'db.fetch_user'], ['auth.login', 'auth.verify_password'], ['tests.test_login', 'auth.login']].map(([a, b], i) => (
              <div className="edge st" key={a + b} style={{ '--i': i + 1 }}><span className="nd">{a}</span><span className="ar">→</span><span className="nd to">{b}</span></div>
            ))}
            <div className="edge note st" style={{ '--i': 5 }}><span className="ar">↺</span><span><b>self.render()</b> inside SessionView resolved to <b>SessionView.render</b></span></div>
            <div className="sc-foot st" style={{ '--i': 6 }}><b>317</b> call edges <span className="muted">· blast radius up to depth 3</span></div>
          </div>
        )}
        {cur === 2 && (
          <div className="scene on" key={`s2-${tick}`}>
            <div className="sc-q st" style={{ '--i': 0 }}><span className="muted">question</span><span className="tok">password</span><span className="tok">check</span><span className="tok">login</span></div>
            <div className="ranks">
              {[['auth.login', 'selected', 'g', '96%'], ['auth.verify_password', 'callee', 'g', '88%'], ['views.SessionView.post', 'caller', 'g', '74%'], ['utils.hash_password', 'bm25', 'b', '51%']].map(([id, why, k, w], i) => (
                <div className="rank st" key={id} style={{ '--i': i + 1 }}>
                  <span className="rn">{i + 1}</span>
                  <span className="rp">{id}<span className={`why ${k}`}>{why}</span></span>
                  <span className="bar"><i style={{ '--w': w }} /></span>
                </div>
              ))}
            </div>
            <div className="sc-foot st" style={{ '--i': 6 }}><b>2.6k</b> tokens of context <span className="muted">· fits the 4K window</span></div>
          </div>
        )}
        {cur === 3 && (
          <div className="scene on" key={`s3-${tick}`}>
            <div className="rv-line st" style={{ '--i': 0 }}><span className="sev critical">CRITICAL</span><span>SQL built with an f-string</span><em>db.py:7</em></div>
            <div className="rv-line st" style={{ '--i': 1 }}><span className="sev high">HIGH</span><span><code>login</code> expects a dict from fetch_user</span><em>auth.py:9</em></div>
            <div className="rv-line st" style={{ '--i': 2 }}><span className="sev medium">MEDIUM</span><span>Missing user path untested</span><em>tests</em></div>
            <div className="rv-cite st" style={{ '--i': 3 }}>↳ cited <span>auth.login</span><span>views.SessionView.post</span></div>
            <div className="rv-verdict st" style={{ '--i': 4 }}><b>Request changes</b><span>sources glow in the graph</span></div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Home({ onAnalyze, ai }) {
  const [url, setUrl] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const [previewIn, setPreviewIn] = useState(false);
  const rootRef = useRef(null);
  const previewRef = useRef(null);
  const inputRef = useRef(null);

  const submit = (value = url) => { if (value.trim()) onAnalyze(value.trim()); };
  const scrollTo = (id) => rootRef.current?.querySelector(id)?.scrollIntoView({ behavior: 'smooth' });
  const focusInput = () => { rootRef.current?.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => inputRef.current?.focus(), 350); };

  useEffect(() => {
    const root = rootRef.current;
    const onScroll = () => setScrolled(root.scrollTop > 10);
    root.addEventListener('scroll', onScroll, { passive: true });
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setPreviewIn(true); io.disconnect(); } }, { root, threshold: 0.3 });
    io.observe(previewRef.current);
    return () => { root.removeEventListener('scroll', onScroll); io.disconnect(); };
  }, []);

  const status = !ai.reachable
    ? { cls: 'warn', text: 'Server waking up' }
    : ai.online ? { cls: 'ok', text: ai.model || 'AI online' } : { cls: 'bad', text: 'AI offline' };

  return (
    <div className="landing" ref={rootRef}>
      <div className="shell">
        {/* ================= hero stage ================= */}
        <div className="stage">
          <div className="stage-glow" aria-hidden="true" />
          <div className="stage-noise" aria-hidden="true" />
          <svg className="orbits" viewBox="0 0 1400 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <ellipse cx="760" cy="400" rx="600" ry="190" transform="rotate(-14 760 400)" />
            <path d="M300 940 C 520 560, 900 300, 1460 120" />
            <path d="M-40 520 C 260 470, 520 520, 700 640" />
            <circle cx="1188" cy="232" r="3.5" />
            <circle cx="512" cy="650" r="3" />
          </svg>

          <nav className={`topnav ${scrolled ? 'scrolled' : ''}`}>
            <div className="nav-inner">
              <a className="brand" href="#/">Code<span className="dim">Impact</span></a>
              <div className="nav-right">
                <span className="nav-links">
                  <button className="pill" onClick={() => scrollTo('#features')}>Features</button>
                  <button className="pill" onClick={() => scrollTo('#how')}>How it works</button>
                  <a className="pill" href="https://github.com/dekuotaku123/CodeImpact-Graph" target="_blank" rel="noreferrer">GitHub</a>
                </span>
                <span className="pill nav-status" title={ai.online ? 'The owner’s local model is accepting requests' : 'AI requests are not reaching the owner’s PC right now'}>
                  <span className={`dot ${status.cls}`} />{status.text}
                </span>
                <button className="pill solid" onClick={focusInput}>Analyze <span className="arr">↗</span></button>
              </div>
            </div>
          </nav>

          <header className="hero">
            <h1 className="headline">
              <span className="ln in1"><span className="brace">{'}'}</span>CodeImpact</span>
              <span className="ln">Know What Breaks</span>
              <span className="ln">Before You</span>
              <span className="ln in4">Push C<span className="ring" />de</span>
            </h1>
            <div className="hero-side">
              <p>
                Paste a Python repository. CodeImpact maps it into a 3D dependency graph, traces the blast radius of any
                function, and reviews your diffs with a local LLM grounded in the graph.
              </p>
              <form className="repo-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
                <span className="prompt">$</span>
                <input
                  ref={inputRef}
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                  aria-label="GitHub repository URL"
                />
                <button type="submit" className="pill solid" disabled={!url.trim()}>Analyze <span className="arr">↗</span></button>
              </form>
              <div className="examples">
                <span>try</span>
                {EXAMPLES.map((ex) => (
                  <button key={ex} onClick={() => submit(ex)}>{ex.replace('https://github.com/', '').replace('.git', '')}</button>
                ))}
              </div>
              <div className="ai-line">
                <span className={`dot ${status.cls}`} />
                {!ai.reachable
                  ? 'Server is waking up (free hosting sleeps when idle, give it ~30 s).'
                  : ai.online
                    ? `AI chat, audits and PR review are live on ${ai.model}.`
                    : 'Graph exploration is always on. AI comes online when the owner switches it on.'}
              </div>
            </div>
          </header>

          <div className="steps">
            <div className="step-card h1">
              <span className="mini">Built on</span>
              <div className="chips-row" style={{ marginTop: 14 }}>
                <span className="chip-dot" style={{ background: '#f3eeff' }} title="Python ast">AST</span>
                <span className="chip-dot" style={{ background: '#c4b0ff' }} title="NetworkX">NX</span>
                <span className="chip-dot" style={{ background: '#9b80f5' }} title="Ollama">OL</span>
                <span className="chip-dot" style={{ background: '#6f52d9', color: '#fff' }} title="three.js">3D</span>
              </div>
              <span className="link-line" style={{ top: 44, left: '72%', right: -14 }} />
            </div>
            <div className="step-card h2">
              <div className="num">0</div>
              <div className="cap">Lines of your code executed — pure static analysis</div>
            </div>
            <div className="step-card h3">
              <div className="num">3×</div>
              <div className="cap">Levels of callers traced for every blast radius</div>
              <span className="link-line" style={{ bottom: 58, left: '62%', right: -14 }} />
            </div>
            <div className="step-card h4">
              <div className="num">4K</div>
              <div className="cap">Token window — Graph-RAG packs it tight</div>
            </div>
          </div>
        </div>

        {/* ================= below the fold ================= */}
        <div className="below">
          <section className="block" id="preview">
            <div className="kicker">Graph-RAG review</div>
            <h2>Every finding, <span className="soft">traced through the call graph.</span></h2>
            <p className="sub">Paste a diff and CodeImpact finds the changed definitions, walks their callers, and shows the exact nodes the model was given, lit up in the graph.</p>
            <div className="preview-wrap" ref={previewRef} aria-hidden="true">
              <ProductPreview inView={previewIn} />
            </div>
          </section>

          <section className="block" id="features">
            <div className="kicker">Features</div>
            <h2>Static analysis first, <span className="soft">AI second.</span></h2>
            <p className="sub">The graph is deterministic and always available. The model only ever sees code the graph selected for it.</p>
            <div className="features">
              {FEATURES.map(([icon, title, body], i) => (
                <div className="feature" key={title}>
                  <span className="idx">{String(i + 1).padStart(2, '0')}</span>
                  <div className="ic"><Icon name={icon} /></div>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="block" id="how">
            <div className="kicker">How it works</div>
            <h2>From repository to review, <span className="soft">in four moves.</span></h2>
            <p className="sub">Every answer lists the definitions it was grounded on, so you can see exactly what the model saw. Click a step or let it play.</p>
            <Walkthrough rootRef={rootRef} />
          </section>

          <div className="cta-band">
            <div>
              <h2>See your blast radius.</h2>
              <p>Paste any public Python repo on GitHub. Graph exploration works even when the AI is offline.</p>
            </div>
            <button className="pill solid lg" onClick={focusInput}>Analyze a repo <span className="arr">↗</span></button>
          </div>

          <footer className="site">
            <div className="inner">
              <span>CodeImpact-Graph</span>
              <span>FastAPI · NetworkX · React · Ollama · <a href="#/admin">admin</a></span>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
