import React, { useEffect, useMemo, useState } from 'react';
import BlogManager from './BlogManager.jsx';
import {
  Activity, FileText, Image as ImageIcon, LayoutDashboard, LogOut,
  Newspaper, Save, Search, Settings, ShieldCheck, UploadCloud, Globe,
  ExternalLink, RefreshCw, AlertCircle, CheckCircle2
} from 'lucide-react';

const SITE_REPO = 'neelkothari6335-oss/rd-global-ventures-1';
const ADMIN_REPO = 'neelkothari6335-oss/rd-global-ventures-admin';
const API = 'https://api.github.com';
const CONTENT_FILES = [
  { id: 'pages', label: 'Website Pages', path: 'cms/pages.json', icon: FileText, description: 'Page copy, headings and SEO fields' },
  { id: 'blogs', label: 'Blog Articles', path: 'cms/blogs.json', icon: Newspaper, description: 'Create and manage website blogs' },
  { id: 'news', label: 'Dholera Times', path: 'cms/news.json', icon: Activity, description: 'News and updates about Dholera SIR' },
];

async function github(path, token, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + token,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const data = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.message || 'GitHub request failed (' + response.status + ')');
  return data;
}

function encodeBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem('rd_admin_token') || '');
  const [connected, setConnected] = useState(false);
  const [user, setUser] = useState(null);
  const [active, setActive] = useState('dashboard');
  const [status, setStatus] = useState({ kind: '', message: '' });
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [documents, setDocuments] = useState({});
  const [draft, setDraft] = useState('');
  const [selected, setSelected] = useState(CONTENT_FILES[0]);
  const [fileSha, setFileSha] = useState(null);
  const [uploading, setUploading] = useState(false);

  const notice = (kind, message) => setStatus({ kind, message });

  async function connect(value = token) {
    if (!value.trim()) return notice('error', 'Enter your GitHub fine-grained access token.');
    setBusy(true);
    try {
      const profile = await github('/user', value.trim());
      const repo = await github('/repos/' + SITE_REPO, value.trim());
      if (!repo.permissions?.push) throw new Error('This GitHub account does not have write access to the website repository.');
      sessionStorage.setItem('rd_admin_token', value.trim());
      setToken(value.trim());
      setUser(profile);
      setConnected(true);
      notice('success', 'Connected securely to GitHub as @' + profile.login + '.');
      await loadContent(value.trim());
    } catch (error) {
      setConnected(false);
      notice('error', error.message + ' Check the token permissions and repository access.');
    } finally {
      setBusy(false);
    }
  }

  async function loadContent(value = token) {
    setBusy(true);
    try {
      const loaded = {};
      for (const item of CONTENT_FILES) {
        try {
          const result = await github('/repos/' + SITE_REPO + '/contents/' + item.path, value);
          const raw = new TextDecoder().decode(Uint8Array.from(atob(result.content.replace(/\n/g, '')), c => c.charCodeAt(0)));
          loaded[item.id] = { data: JSON.parse(raw), sha: result.sha, path: item.path };
        } catch (error) {
          if (error.message.includes('Not Found')) loaded[item.id] = { data: null, sha: null, path: item.path };
          else throw error;
        }
      }
      setDocuments(loaded);
      const current = loaded[selected.id];
      setDraft(current?.data ? JSON.stringify(current.data, null, 2) : '');
    } catch (error) {
      notice('error', 'Could not load CMS content: ' + error.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (token && !connected) connect(token);
    // Reconnect once when a session token exists.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function choose(item) {
    setSelected(item);
    setActive(item.id);
    setDraft(documents[item.id]?.data ? JSON.stringify(documents[item.id].data, null, 2) : '');
    setFileSha(documents[item.id]?.sha || null);
    notice('', '');
  }

  async function saveDocument() {
    let parsed;
    try { parsed = JSON.parse(draft); }
    catch { return notice('error', 'The content is not valid JSON. Please correct it before saving.'); }
    setBusy(true);
    try {
      const existing = documents[selected.id];
      const body = {
        message: 'Update ' + selected.label + ' from RD Global Ventures Admin',
        content: encodeBase64(JSON.stringify(parsed, null, 2) + '\n'),
        branch: 'main',
        ...(existing?.sha ? { sha: existing.sha } : {}),
      };
      const result = await github('/repos/' + SITE_REPO + '/contents/' + selected.path, token, {
        method: 'PUT', body: JSON.stringify(body),
      });
      setDocuments((old) => ({ ...old, [selected.id]: { data: parsed, sha: result.content.sha, path: selected.path } }));
      setFileSha(result.content.sha);
      notice('success', 'Saved to GitHub. Your website deployment will start automatically after the site is connected to these CMS files.');
    } catch (error) {
      notice('error', 'Save failed: ' + error.message);
    } finally { setBusy(false); }
  }

  async function uploadMedia(event) {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    setUploading(true);
    try {
      for (const file of files) {
        if (!file.type.startsWith('image/')) throw new Error(file.name + ' is not an image.');
        if (file.size > 8 * 1024 * 1024) throw new Error(file.name + ' exceeds the 8 MB upload limit.');
        const content = encodeBytesBase64(await file.arrayBuffer());
        const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
        const path = 'public/uploads/' + Date.now() + '-' + safeName;
        await github('/repos/' + SITE_REPO + '/contents/' + path, token, {
          method: 'PUT',
          body: JSON.stringify({ message: 'Upload media: ' + file.name, content, branch: 'main' }),
        });
      }
      notice('success', files.length + ' image(s) uploaded to the website repository.');
    } catch (error) { notice('error', 'Upload failed: ' + error.message); }
    finally { setUploading(false); event.target.value = ''; }
  }

  function logout() {
    sessionStorage.removeItem('rd_admin_token');
    setToken(''); setConnected(false); setUser(null); setDocuments({});
    setActive('dashboard'); notice('success', 'Signed out. Your session token has been cleared from this browser tab.');
  }

  const counts = useMemo(() => ({
    pages: documents.pages?.data ? Object.keys(documents.pages.data).length : 0,
    blogs: Array.isArray(documents.blogs?.data) ? documents.blogs.data.length : 0,
    news: Array.isArray(documents.news?.data) ? documents.news.data.length : 0,
  }), [documents]);

  if (!connected) return (
    <main className="login-shell">
      <section className="login-card">
        <div className="brand-mark">RD</div>
        <p className="eyebrow">RD GLOBAL VENTURES</p>
        <h1>Website Admin</h1>
        <p className="muted">Sign in with a GitHub fine-grained token to manage your website content.</p>
        <label className="field-label" htmlFor="token">GitHub access token</label>
        <input id="token" className="token-input" type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} placeholder="github_pat_..." />
        <button className="primary-button full" disabled={busy} onClick={() => connect()}>
          <ShieldCheck size={17} /> {busy ? 'Connecting…' : 'Connect securely'}
        </button>
        <p className="hint">Create a fine-grained token for only the website repository, with Contents: Read and write and Metadata: Read-only. Never share it with anyone.</p>
        {status.message && <div className={'notice ' + status.kind}>{status.message}</div>}
        <a className="text-link" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">Create GitHub token <ExternalLink size={13}/></a>
      </section>
      <p className="login-foot">Private content controls · Powered by your GitHub repository</p>
    </main>
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand"><div className="brand-mark small">RD</div><div><strong>RD Global</strong><span>VENTURES CMS</span></div></div>
        <div className="side-label">WORKSPACE</div>
        <button className={'nav-item ' + (active === 'dashboard' ? 'active' : '')} onClick={() => setActive('dashboard')}><LayoutDashboard size={18}/> Dashboard</button>
        <div className="side-label">CONTENT</div>
        {CONTENT_FILES.map(item => <button key={item.id} className={'nav-item ' + (active === item.id ? 'active' : '')} onClick={() => choose(item)}><item.icon size={18}/>{item.label}</button>)}
        <button className={'nav-item ' + (active === 'media' ? 'active' : '')} onClick={() => {setActive('media'); notice('', '');}}><ImageIcon size={18}/> Media Library</button>
        <div className="sidebar-bottom">
          <a className="nav-item" href="https://www.rdglobalventures.com/" target="_blank" rel="noreferrer"><Globe size={18}/> View website <ExternalLink size={13}/></a>
          <button className="nav-item" onClick={logout}><LogOut size={18}/> Sign out</button>
          <div className="user-chip"><span className="avatar">{user?.login?.slice(0,1)?.toUpperCase()}</span><div><strong>{user?.login}</strong><span>GitHub connected</span></div><CheckCircle2 size={15} className="ok"/></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar"><div><span className="eyebrow">CONTENT MANAGEMENT</span><h1>{active === 'dashboard' ? 'Dashboard' : active === 'media' ? 'Media Library' : selected.label}</h1></div><div className="top-actions"><span className="live-dot">Connected</span><button className="icon-button" title="Refresh content" onClick={() => loadContent()}><RefreshCw size={17}/></button></div></header>
        {status.message && <div className={'notice ' + status.kind}>{status.kind === 'error' ? <AlertCircle size={16}/> : <CheckCircle2 size={16}/>} {status.message}</div>}

        {active === 'dashboard' && <section className="content-wrap">
          <div className="welcome-panel"><div><span className="eyebrow light">YOUR DIGITAL WORKSPACE</span><h2>Welcome back, {user?.name?.split(' ')[0] || user?.login}.</h2><p>Manage your website content, articles and media from one place.</p></div><div className="welcome-icon"><LayoutDashboard size={38}/></div></div>
          <div className="stats-grid">
            <div className="stat-card"><span>Website pages</span><strong>{counts.pages || '—'}</strong><small>Editable page records</small></div>
            <div className="stat-card"><span>Blog articles</span><strong>{counts.blogs || '—'}</strong><small>CMS blog entries</small></div>
            <div className="stat-card"><span>Dholera Times</span><strong>{counts.news || '—'}</strong><small>News entries</small></div>
          </div>
          <div className="section-heading"><div><h3>Content workspace</h3><p>Choose an area to start managing your website.</p></div></div>
          <div className="workspace-grid">{CONTENT_FILES.map(item => <button className="workspace-card" key={item.id} onClick={() => choose(item)}><span className="workspace-icon"><item.icon size={21}/></span><strong>{item.label}</strong><p>{item.description}</p><span className="card-link">Open editor →</span></button>)}<button className="workspace-card" onClick={() => setActive('media')}><span className="workspace-icon"><ImageIcon size={21}/></span><strong>Media Library</strong><p>Upload and organize website images.</p><span className="card-link">Open library →</span></button></div>
          <div className="info-strip"><ShieldCheck size={18}/><div><strong>Secure GitHub connection</strong><p>Changes are committed to your private workflow through your own GitHub account. Never paste tokens into public files or share them.</p></div></div>
        </section>}

        {active === 'blogs' && <BlogManager token={token} notice={notice} />}

        {CONTENT_FILES.some(item => item.id === active) && active !== 'blogs' && <section className="editor-layout">
          <div className="editor-intro"><div><h2>{selected.label}</h2><p>{selected.description}. Content is stored in a version-controlled JSON file.</p></div><button className="secondary-button" onClick={() => loadContent()}><RefreshCw size={15}/> Reload</button></div>
          <div className="editor-warning"><AlertCircle size={17}/><span>This editor currently edits structured JSON. The next integration step connects these records to the live website and adds friendly visual page and article forms.</span></div>
          <div className="editor-card">
            <div className="editor-toolbar"><div><strong>{selected.path}</strong><span>{documents[selected.id]?.sha ? 'Existing content file' : 'Not created yet'}</span></div><button className="primary-button" disabled={busy} onClick={saveDocument}><Save size={16}/>{busy ? 'Saving…' : 'Save changes'}</button></div>
            <textarea className="code-editor" spellCheck="false" value={draft} onChange={e => setDraft(e.target.value)} placeholder={'{\n  "items": []\n}'} />
          </div>
        </section>}

        {active === 'media' && <section className="content-wrap"><div className="upload-card"><div className="upload-icon"><UploadCloud size={30}/></div><h2>Upload website media</h2><p>Images are committed to <code>public/uploads/</code> in your website repository.</p><label className="upload-button">{uploading ? 'Uploading…' : 'Choose images'}<input type="file" accept="image/*" multiple disabled={uploading} onChange={uploadMedia}/></label><small>Images only · Maximum 8 MB per file</small></div></section>}
        <footer className="main-footer">© {new Date().getFullYear()} RD Global Ventures <span>·</span> Admin workspace</footer>
      </main>
    </div>
  );
}
