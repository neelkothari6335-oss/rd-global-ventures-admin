import React, { useEffect, useState } from 'react';
import { RefreshCw, Save, Plus, AlertCircle } from 'lucide-react';

const SITE = 'neelkothari6335-oss/rd-global-ventures-1';
const API = 'https://api.github.com';
async function request(path, token, options = {}) {
  const response = await fetch(API + path, { ...options, headers: {
    Accept: 'application/vnd.github+json',
    Authorization: 'Bearer ' + token,
    'X-GitHub-Api-Version': '2022-11-28',
    ...(options.body ? { 'Content-Type': 'application/json' } : {})
  }});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'GitHub request failed');
  return data;
}
function decode(value) {
  const binary = atob(value.replace(/\n/g, ''));
  return new TextDecoder().decode(Uint8Array.from(binary, c => c.charCodeAt(0)));
}
function encode(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  bytes.forEach(b => { binary += String.fromCharCode(b); });
  return btoa(binary);
}
function parse(raw, path, sha) {
  const match = raw.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  const header = match ? match[1] : '';
  const field = key => {
    const line = header.match(new RegExp('^' + key + ':\\s*(.*)$', 'm'));
    if (!line) return '';
    try { return JSON.parse(line[1]); } catch { return line[1].replace(/^["']|["']$/g, ''); }
  };
  const tags = header.match(/^tags:\s*\[(.*?)\]/m);
  return {
    slug: path.split('/').pop().replace(/\.md$/, ''), path, sha,
    title: field('title'), date: field('date'), excerpt: field('excerpt'),
    category: field('category'), author: field('author'), cover: field('cover'),
    tags: tags ? tags[1].split(',').map(x => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean).join(', ') : '',
    featured: field('featured') === true || field('featured') === 'true',
    draft: field('draft') === true || field('draft') === 'true',
    body: match ? match[2].trim() : raw
  };
}
function markdown(a) {
  const q = v => JSON.stringify(String(v || ''));
  const tags = a.tags.split(',').map(x => x.trim()).filter(Boolean);
  return [
    '---', 'title: ' + q(a.title), 'date: ' + q(a.date), 'excerpt: ' + q(a.excerpt),
    'category: ' + q(a.category), 'author: ' + q(a.author), 'cover: ' + q(a.cover),
    'tags: [' + tags.map(q).join(', ') + ']', 'featured: ' + Boolean(a.featured),
    'draft: ' + Boolean(a.draft), '---', '', a.body.trim(), ''
  ].join('\n');
}
const blank = () => ({ slug:'', title:'', date:new Date().toISOString().slice(0,10), excerpt:'', category:'', author:'RD Global Ventures', cover:'', tags:'', body:'', featured:false, draft:false });

export default function BlogManager({ token, notice }) {
  const [articles, setArticles] = useState([]);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const change = (key, value) => setForm(old => ({ ...old, [key]: value }));
  async function reload() {
    setBusy(true);
    try {
      const files = await request('/repos/' + SITE + '/contents/src/content/blog', token);
      const md = files.filter(f => f.type === 'file' && f.name.endsWith('.md'));
      const loaded = await Promise.all(md.map(async f => {
        const result = await request('/repos/' + SITE + '/contents/' + f.path, token);
        return parse(decode(result.content), f.path, result.sha);
      }));
      setArticles(loaded.sort((a,b) => String(b.date).localeCompare(String(a.date))));
    } catch (e) { notice('error', 'Could not load blog articles: ' + e.message); }
    finally { setBusy(false); }
  }
  useEffect(() => { reload(); }, []);
  function edit(a) { setEditing(a.slug); setForm({ ...a }); }
  function fresh() { setEditing(null); setForm(blank()); }
  async function save() {
    const slug = (form.slug || form.title).toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
    if (!slug || !form.title.trim() || !form.body.trim()) return notice('error', 'Add an article title and body before saving.');
    setBusy(true);
    try {
      const path = 'src/content/blog/' + slug + '.md';
      const old = articles.find(a => a.slug === editing);
      await request('/repos/' + SITE + '/contents/' + path, token, {
        method:'PUT', body:JSON.stringify({
          message:(old ? 'Update' : 'Create') + ' blog article: ' + form.title,
          content:encode(markdown(form)), branch:'main',
          ...(old && old.path === path ? { sha:old.sha } : {})
        })
      });
      if (old && old.path !== path) {
        await request('/repos/' + SITE + '/contents/' + old.path, token, {
          method:'DELETE', body:JSON.stringify({ message:'Remove renamed article: ' + old.title, sha:old.sha, branch:'main' })
        });
      }
      notice('success', form.draft ? 'Draft saved. It will remain hidden from public listings.' : 'Article committed to GitHub. The live website will update after deployment.');
      setEditing(slug);
      await reload();
    } catch (e) { notice('error', 'Save failed: ' + e.message); }
    finally { setBusy(false); }
  }
  const input = (label, key, placeholder='') => <label className="field-label" style={{display:'block',color:'#26384a'}}>{label}<input className="token-input" value={form[key]} placeholder={placeholder} onChange={e=>change(key,e.target.value)}/></label>;
  return <section className="editor-layout">
    <div className="editor-intro"><div><h2>Blog Articles</h2><p>Edit the Markdown articles used by your live website.</p></div><div style={{display:'flex',gap:8}}><button className="secondary-button" onClick={reload}><RefreshCw size={15}/> Reload</button><button className="primary-button" onClick={fresh}><Plus size={16}/> New article</button></div></div>
    <div className="editor-warning"><AlertCircle size={17}/><span>Articles are saved in src/content/blog. Published articles appear on the website after the GitHub Pages deployment completes. Drafts remain hidden.</span></div>
    <div style={{display:'grid',gridTemplateColumns:'minmax(220px,.8fr) minmax(0,1.6fr)',gap:16}}>
      <div className="editor-card" style={{padding:16}}><h3>Existing articles ({articles.length})</h3>
        {articles.map(a=><button key={a.slug} onClick={()=>edit(a)} style={{display:'block',width:'100%',textAlign:'left',padding:12,marginBottom:8,border:'1px solid #d8dee6',borderRadius:8,background:editing===a.slug?'#eaf0f7':'white',color:'#172433',cursor:'pointer'}}><strong>{a.title}</strong><small style={{display:'block',marginTop:5,color:'#687789'}}>{a.date} · {a.draft?'Draft':'Published'}</small></button>)}
        {!articles.length && <p>No blog articles found.</p>}
      </div>
      <div className="editor-card" style={{padding:18}}>
        <div className="editor-toolbar"><strong>{editing ? 'Edit article' : 'Create article'}</strong><button className="secondary-button" onClick={fresh}>Clear form</button></div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginTop:14}}>
          {input('Article title','title','Article title')}
          {input('URL slug','slug','article-url-slug')}
          <label className="field-label" style={{color:'#26384a'}}>Publication date<input className="token-input" type="date" value={form.date} onChange={e=>change('date',e.target.value)}/></label>
          {input('Category','category','Business Growth')}
          {input('Author','author')}
          {input('Featured image URL','cover','/uploads/image.webp')}
          <label className="field-label" style={{gridColumn:'1 / -1',color:'#26384a'}}>Short excerpt<textarea className="code-editor" style={{minHeight:75}} value={form.excerpt} onChange={e=>change('excerpt',e.target.value)}/></label>
          <div style={{gridColumn:'1 / -1'}}>{input('Tags (comma separated)','tags','SEO, Business Growth')}</div>
          <label className="field-label" style={{gridColumn:'1 / -1',color:'#26384a'}}>Article body (Markdown supported)<textarea className="code-editor" style={{minHeight:280}} value={form.body} onChange={e=>change('body',e.target.value)} placeholder="Write your article here..."/></label>
          <label style={{display:'flex',gap:8,alignItems:'center',color:'#26384a'}}><input type="checkbox" checked={form.featured} onChange={e=>change('featured',e.target.checked)}/> Featured article</label>
          <label style={{display:'flex',gap:8,alignItems:'center',color:'#26384a'}}><input type="checkbox" checked={form.draft} onChange={e=>change('draft',e.target.checked)}/> Save as draft</label>
        </div>
        <div style={{display:'flex',justifyContent:'flex-end',marginTop:16}}><button className="primary-button" disabled={busy} onClick={save}><Save size={16}/>{busy?'Saving…':'Save article'}</button></div>
      </div>
    </div>
  </section>;
}
