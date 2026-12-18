import { useCallback, useEffect, useState } from 'react';
import Home from './Home';
import Workspace from './Workspace';
import Admin from './Admin';
import { apiFetch } from './api';

// Hash routing: "#/" home, "#/analyze?repo=<url>" workspace, "#/admin" admin panel.
const readRoute = () => {
  const hash = window.location.hash;
  if (hash.startsWith('#/admin')) return { view: 'admin', repo: '' };
  if (hash.startsWith('#/analyze')) {
    const repo = new URLSearchParams(hash.split('?')[1] || '').get('repo');
    if (repo) return { view: 'workspace', repo };
  }
  return { view: 'home', repo: '' };
};

export default function App() {
  const [route, setRoute] = useState(readRoute);
  const [ai, setAi] = useState({ online: false, model: null, reachable: true });

  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const refreshAi = useCallback(async () => {
    try {
      const s = await apiFetch('/api/status');
      setAi({ online: s.ai_online, model: s.model, reachable: true });
    } catch {
      setAi({ online: false, model: null, reachable: false });
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(refreshAi, 0);
    const t = setInterval(refreshAi, 15000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [refreshAi]);

  const goHome = () => { window.location.hash = '#/'; };

  if (route.view === 'admin') return <Admin onHome={goHome} onAiChanged={refreshAi} />;

  if (route.view === 'workspace') {
    return <Workspace key={route.repo} initialUrl={route.repo} onHome={goHome} ai={ai} onAiChanged={refreshAi} />;
  }

  return (
    <Home
      onAnalyze={(url) => { window.location.hash = `#/analyze?repo=${encodeURIComponent(url)}`; }}
      ai={ai}
    />
  );
}
