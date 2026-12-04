import React,{useEffect,useRef,useState} from 'react';
import {statuses,initials,fmtDate,inSast,startOfDay,addDays,scheduledDay,weekOf} from '@three-acts/core';
import {Brand, EmptyState, PanelHeader} from './HouseUI.jsx';
import {PostEditor} from './PostEditor.jsx';
import {SignIn} from './SignIn.jsx';
import {useHouseSession} from './session.js';
import './desk.css';

const labels={queue:['Publishing queue','○'],review:['Review inbox','▤'],calendar:['Calendar','▦'],campaigns:['Campaigns','◇'],media:['Media library','▧'],history:['Publishing history','◷']};
const blank={campaign:'',title:'',channel:'LinkedIn',account:'',caption:'',scheduled:'',assets:[]};
export function Desk(){
 const session=useHouseSession(),key=session.token;
 const [loadedKey,setLoadedKey]=useState('');
 const signingOut=useRef(false);
 const activeKey=useRef('');
 activeKey.current=key;
 const [state,setState]=useState(null),[view,setView]=useState('queue'),[selected,setSelected]=useState(''),[editing,setEditing]=useState(null),[message,setMessage]=useState(''),[day,setDay]=useState(startOfDay),[audit,setAudit]=useState(null);
 const choose=p=>{setSelected(p.id);setAudit(null)};
 async function call(path,{method='GET',data,body,headers={},withKey=key}={}){
  const res=await fetch('/api'+path,{method,body:data===undefined?body:JSON.stringify(data),headers:{Authorization:'Bearer '+withKey,...(data===undefined?{}:{'Content-Type':'application/json'}),...headers}});
  if(!res.ok){const failure=new Error((await res.json().catch(()=>({}))).error??'Request failed');failure.status=res.status;throw failure;}
  return res;
 }
 async function reload(withKey=key){const next=await (await call('/workspace',{withKey})).json();if(!signingOut.current&&activeKey.current===withKey){setState(next);setLoadedKey(withKey)}return next}
 useEffect(()=>{
  if(!key||signingOut.current){setState(null);setLoadedKey('');return}
  let current=true;
  call('/workspace',{withKey:key}).then(r=>r.json()).then(value=>{if(current&&!signingOut.current&&activeKey.current===key){setState(value);setLoadedKey(key);setMessage('')}}).catch(error=>{if(current&&!signingOut.current){setState(null);setLoadedKey('');setMessage(error.status===401||error.status===403?'This account does not have access to House.':'House could not load the workspace. Reload the page to try again.')}});
  return ()=>{current=false};
 },[key]);
 const run=f=>async (...p)=>{setMessage('');try{await f(...p);}catch(e){setMessage(e.message)}};
 const newPost=()=>setEditing({...blank,campaign:state.campaigns[0]?.id??''});
 useEffect(()=>{const handler=e=>{if(!state||editing||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.target instanceof HTMLElement&&['INPUT','TEXTAREA','SELECT','BUTTON'].includes(e.target.tagName))return;if(e.key==='n'){e.preventDefault();newPost();}};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler)},[state,editing]);
 const switchView=v=>{setView(v);setSelected('');setAudit(null);setMessage('')};
 async function download(a){const res=await call('/assets/'+a.id),url=URL.createObjectURL(await res.blob());const link=document.createElement('a');link.href=url;link.download=a.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}
 async function action(p,kind,details={}){await call('/posts/'+p.id+'/'+kind,{method:'POST',data:{revision:p.revision,...details}});await reload();setAudit(null)}
 function submit(e){e.preventDefault();const fd=new FormData(e.currentTarget),data=Object.fromEntries(fd);data.assets=fd.getAll('assets');if(data.scheduled)data.scheduled=new Date(data.scheduled+':00+02:00').toISOString();return (async()=>{const r=await call(editing.id?'/posts/'+editing.id:'/posts',{method:editing.id?'PUT':'POST',data:editing.id?{post:data,revision:editing.revision}:data});const post=await r.json();setEditing(null);await reload();setView('queue');choose(post)})()}
 if(!state||!key||loadedKey!==key)return <SignIn mode={session.mode} ready={session.ready} error={message||session.error} onEmailLink={session.emailLink} onSignIn={async input=>{setMessage('');signingOut.current=false;if(session.mode==='local'){const next=await session.credentials(input);activeKey.current=next;await reload(next);session.acceptLocalToken(next)}else{await session.credentials(input)}}}/>;
 const posts=state.posts.filter(p=>view==='review'?p.status==='review':view==='history'?['published','blocked','cancelled'].includes(p.status):view==='queue'?!['published','cancelled'].includes(p.status):true);
 const current=posts.find(p=>p.id===selected)??posts[0];
 const counts={queue:state.posts.filter(p=>!['published','cancelled'].includes(p.status)).length,review:state.posts.filter(p=>p.status==='review').length};
 return <div className="desk">
  <aside className="rail"><Brand/><small className="section">Workspace</small><nav aria-label="Workspace">{Object.entries(labels).map(([v,[label,icon]])=><button key={v} aria-current={view===v?'page':undefined} onClick={()=>switchView(v)}><span className="navIcon" aria-hidden="true">{icon}</span>{label}{counts[v]>0&&<span className="count">{counts[v]}</span>}</button>)}</nav>
  <small className="section">Campaigns</small><nav aria-label="Campaigns">{state.campaigns.slice(0,4).map(c=><button key={c.id} onClick={()=>switchView('campaigns')}><span className="campaignMark">◇</span>{c.name}</button>)}</nav>
  <div className="railFoot"><span className="dot"/> Browser publishing <button onClick={run(async()=>{signingOut.current=true;setState(null);setLoadedKey('');setSelected('');setAudit(null);setEditing(null);await session.signOut();})}>Sign out</button></div></aside>
  <main className="surface"><div className="top"><span>Workspace <b>/</b> {labels[view][0]}</span><button onClick={newPost} className="accent">＋ New draft</button></div>
  {message&&<p className="error strip" role="status">{message}</p>}
  {['queue','review','history'].includes(view)&&<div className="split">
    <section className="list" aria-label={labels[view][0]}><PanelHeader><h1>{labels[view][0]}</h1><small>{posts.length} {posts.length===1?'post':'posts'}</small></PanelHeader>
    {posts.length?posts.map(p=><button key={p.id} className={'row '+(current?.id===p.id?'active':'')} aria-pressed={current?.id===p.id} onClick={()=>choose(p)}><span className={'platform '+p.channel.toLowerCase()}>{initials[p.channel]}</span><span className="rowText"><strong>{p.title}</strong><small>{p.account} · {p.scheduled?fmtDate(p.scheduled):'No time set'}</small></span><span className={'tag '+p.status}>{statuses[p.status]}</span></button>):<p className="quiet">No posts in this view yet.</p>}</section>
    <section className="detail">{current?<><PanelHeader><small>{current.channel} / {current.account}</small><span className={'tag '+current.status}>{statuses[current.status]}</span></PanelHeader><div className="detailBody"><h2>{current.title}</h2><p className="meta">{current.scheduled?fmtDate(current.scheduled)+' SAST':'Not scheduled'} · Version {current.revision}</p>
    <div className="caption">{current.caption||'No caption yet.'}</div>
    {current.assets.map(id=>{const a=state.assets.find(x=>x.id===id);return a&&<button className="asset" key={id} onClick={run(()=>download(a))}>↓ {a.name}</button>})}
    {current.error&&<p className="error">{current.error}</p>}
    {current.link&&<a href={current.link} target="_blank" rel="noopener noreferrer">Open recorded live link ↗</a>}
    <div className="actionBox"><small>Publishing controls</small><div className="actions">
    {['draft','review','approved'].includes(current.status)&&<button onClick={()=>setEditing({...current,scheduled:inSast(current.scheduled)})}>Edit</button>}
    {current.status==='draft'&&<button className="accent" onClick={run(()=>action(current,'submit'))}>Send for review</button>}
    {current.status==='review'&&<button className="accent" onClick={run(()=>confirm('Approve this version, including its account and time?')&&action(current,'approve'))}>Approve version</button>}
    {current.status==='approved'&&<button className="accent" disabled={current.scheduled>new Date().toISOString()} onClick={run(()=>action(current,'claim'))}>Begin browser publishing</button>}
    {['publishing','blocked'].includes(current.status)&&<button className="accent" onClick={run(()=>{const link=prompt('Verified live post URL');return link&&action(current,'published',{link})})}>Record live link</button>}
    {current.status==='publishing'&&<button onClick={run(()=>{const reason=prompt('Why couldn’t you confirm publication?');return reason&&action(current,'blocked',{reason})})}>Flag blocker</button>}
    {current.status==='blocked'&&<button onClick={run(()=>confirm('Have you checked that the original post did not go live?')&&action(current,'retry'))}>Release for retry</button>}
    {['draft','review','approved','blocked'].includes(current.status)&&<button onClick={run(()=>confirm('Cancel this post?')&&action(current,'cancel'))}>Cancel post</button>}
    <button onClick={run(async()=>{if(audit)setAudit(null);else setAudit(await (await call('/posts/'+current.id+'/audit')).json());})}>{audit?'Hide activity':'Activity'}</button>
    </div>{audit&&<ul className="audit">{audit.map(e=><li key={e.id}>{fmtDate(e.at)} · {e.actor} · {e.event}</li>)}</ul>}</div></div></>:<EmptyState><h2>Nothing to review here</h2><p>Open a post to see its caption, media and approval history.</p></EmptyState>}</section></div>}
  {view==='calendar'&&<section><div className="panelTitle"><div><h1>Calendar</h1><small>{weekOf(day)[0]} to {weekOf(day)[6]} · SAST</small></div><div className="actions"><button onClick={()=>setDay(addDays(day,-7))}>‹</button><button onClick={()=>setDay(startOfDay())}>Today</button><button onClick={()=>setDay(addDays(day,7))}>›</button></div></div><div className="week">{weekOf(day).map(d=><div className="day" key={d}><header><strong>{new Intl.DateTimeFormat('en',{weekday:'short',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'))}</strong><small>{d.slice(-2)}</small></header>{posts.filter(p=>p.scheduled&&p.status!=='cancelled'&&scheduledDay(p.scheduled)===d).map(p=><button key={p.id} onClick={()=>{setView(p.status==='published'?'history':'queue');choose(p)}}><small>{inSast(p.scheduled).slice(11)}</small> {p.title}</button>)}</div>)}</div></section>}
  {view==='campaigns'&&<section><div className="panelTitle"><h1>Campaigns</h1><button onClick={run(async()=>{const name=prompt('Campaign name');if(!name)return;const brief=prompt('Campaign brief')??'';await call('/campaigns',{method:'POST',data:{name,brief}});await reload()})}>New campaign</button></div><div className="cards">{state.campaigns.map(c=><article key={c.id}><small>CAMPAIGN</small><h2>{c.name}</h2><p>{c.brief}</p><small>{state.posts.filter(p=>p.campaign===c.id).length} posts</small></article>)}</div></section>}
  {view==='media'&&<section><div className="panelTitle"><h1>Media library</h1><label className="upload">Upload image or MP4<input type="file" accept="image/png,image/jpeg,image/webp,video/mp4" onChange={run(async e=>{const file=e.target.files[0];if(!file)return;await call('/assets?name='+encodeURIComponent(file.name),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});await reload()})}/></label></div><div className="cards">{state.assets.map(a=><article key={a.id}><small>{a.ext.toUpperCase()} · {Math.round(a.bytes/1024)} KB</small><h2>{a.name}</h2><button onClick={run(()=>download(a))}>Download</button></article>)}{!state.assets.length&&<p className="quiet">No media uploaded yet.</p>}</div></section>}
  </main>
  <PostEditor draft={editing} campaigns={state.campaigns} assets={state.assets} error={message} onClose={()=>{setEditing(null);setMessage('')}} onSave={run(submit)}/>
 </div>;
}
