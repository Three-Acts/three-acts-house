import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDesk,createDeskFromEnv} from './server.mjs';
import {localPersistence} from './persistence.mjs';

async function fixture(run,{remote,env}={}){
 const dir=mkdtempSync(join(tmpdir(),'three-acts-test-'));
 const owner='owner-'+ 'a'.repeat(32),agent='agent-'+ 'b'.repeat(32);
 const {app,db}=env?await createDeskFromEnv({...env,DATA_DIR:dir,DESK_OWNER_KEY:owner,DESK_AGENT_KEY:agent}):createDesk({dir,ownerKey:owner,agentKey:agent,remote,...(remote?{persistence:localPersistence(dir)}:{})});
 const server=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s));});
 const base='http://127.0.0.1:'+server.address().port;
 const call=async(path,method='GET',payload,key=owner)=>{const headers={};if(key)headers.Authorization='Bearer '+key;
 if(path==='/mcp')headers.Accept='application/json, text/event-stream';
 if(payload!==undefined)headers['Content-Type']='application/json';
 const res=await fetch(base+path,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload)});
 return [res.status,(res.headers.get('content-type')??'').startsWith('application/json')?await res.json():await res.text()];};
 try{await run({call,agent,owner,base});}finally{await new Promise(r=>server.close(r));await db.close();rmSync(dir,{recursive:true,force:true});}
}
test('posting approvals, revocation, duplicate claim prevention and publish receipt',async()=>fixture(async({call,agent})=>{
 assert.equal((await call('/api/workspace','GET',undefined,null))[0],401);
 assert.match((await call('/'))[1],/(?:Desk|House) · Three Acts|Three Acts House/);
 const w=(await call('/api/workspace'))[1];
 const draft={campaign:w.campaigns[0].id,title:'Editing pilot',channel:'LinkedIn',account:'Craig',caption:'A routine edit',scheduled:'2020-01-01T10:00:00+02:00',assets:[]};
 const p=(await call('/api/posts','POST',draft,agent))[1];
 assert.equal(p.status,'draft');
 const path='/api/posts/'+p.id;
 const act=(name,revision=1,key,more={})=>call(path+'/'+name,'POST',{revision,...more},key);
 assert.equal((await act('submit',1,agent))[1].status,'review');
 assert.equal((await act('approve',1,agent))[0],403);
 assert.equal((await act('approve'))[1].status,'approved');
 assert.equal((await call(path,'PUT',{revision:1,post:{...draft,caption:'Updated copy'}},agent))[1].approved_revision,null);
 assert.equal((await act('claim',1,agent))[0],409);
 assert.equal((await act('submit',2,agent))[1].status,'review');
 assert.equal((await act('approve',2))[1].status,'approved');
 const claim=await Promise.all([act('claim',2,agent),act('claim',2,agent)]);
 assert.deepEqual(claim.map(r=>r[0]).sort(),[200,409]);
 assert.equal((await act('published',2,agent,{link:'https://x.com/test/status/123'}))[0],400);
 assert.equal((await act('blocked',2,agent,{reason:'Browser was signed out'}))[1].status,'blocked');
 assert.equal((await call(path,'PUT',{revision:2,post:{...draft,caption:'Unreconciled edit'}},agent))[0],409);
 assert.equal((await call(path,'PUT',{revision:2,post:{...draft,caption:'Unreconciled edit'}}))[0],409);
 assert.equal((await act('retry',2,agent))[0],403);
 assert.equal((await act('retry',2))[1].status,'approved');
 assert.equal((await act('claim',2,agent))[0],200);
 assert.equal((await act('published',2,agent,{link:'https://www.linkedin.com/feed/update/urn:li:activity:123'}))[1].status,'published');
 assert.equal((await call(path+'/audit'))[1][0].event,'published');
}));
test('MCP tools run behind authentication and cannot grant approval',async()=>fixture(async({call,agent})=>{
 const message=(method,params)=>({jsonrpc:'2.0',id:1,method,params});
 const [no]=await call('/mcp','POST',message('tools/list',{}),null);assert.equal(no,401);
 const [ok,v]=await call('/mcp','POST',message('tools/list',{}),agent);assert.equal(ok,200);
 const names=v.result.tools.map(t=>t.name);
 assert(names.includes('claim_due_post'));assert(!names.includes('approve'));assert(!names.includes('publish_now'));
 const list=await call('/mcp','POST',message('tools/call',{name:'list_campaigns',arguments:{}}),agent);
 assert.equal(JSON.parse(list[1].result.content[0].text)[0].name,'Kickoff');
}));
test('media upload remains authenticated; Instagram cannot be approved without media',async()=>fixture(async({call,owner,base})=>{
 const fakePng=Buffer.from('89504e470d0a1a0a0000000d4948445200000001','hex');
 const up=await fetch(base+'/api/assets?name=sample.png',{method:'POST',headers:{Authorization:'Bearer '+owner,'Content-Type':'application/octet-stream'},body:fakePng});
 assert.equal(up.status,201);const asset=await up.json();
 assert.equal((await fetch(base+'/api/assets/'+asset.id)).status,401);
 assert.deepEqual(Buffer.from(await (await fetch(base+'/api/assets/'+asset.id,{headers:{Authorization:'Bearer '+owner}})).arrayBuffer()),fakePng);
 const w=(await call('/api/workspace'))[1];
 const draft={campaign:w.campaigns[0].id,title:'Editing pilot',channel:'Instagram',account:'Three Acts',caption:'A routine edit',scheduled:'2020-01-01T10:00:00+02:00',assets:[]};
 const p=(await call('/api/posts','POST',draft))[1];
 await call('/api/posts/'+p.id+'/submit','POST',{revision:1});
 assert.equal((await call('/api/posts/'+p.id+'/approve','POST',{revision:1}))[0],400);
}));

test('upcoming posts cannot be claimed and the calendar groups dates in SAST',async()=>fixture(async({call,agent})=>{
 const {scheduledDay,weekOf}=await import('../../packages/core/index.mjs');
 assert.equal(scheduledDay('2027-01-04T23:30:00Z'),'2027-01-05');
 assert.deepEqual(weekOf('2027-01-05'),['2027-01-04','2027-01-05','2027-01-06','2027-01-07','2027-01-08','2027-01-09','2027-01-10']);
 const w=(await call('/api/workspace'))[1];
 const p=(await call('/api/posts','POST',{campaign:w.campaigns[0].id,title:'Future post',channel:'X',account:'Three Acts',caption:'caption',scheduled:'2090-01-01T10:00:00+02:00',assets:[]}))[1];
 const id='/api/posts/'+p.id;
 await call(id+'/submit','POST',{revision:1});await call(id+'/approve','POST',{revision:1});
 assert.equal((await call(id+'/claim','POST',{revision:1},agent))[0],409);
}));


test('Supabase browser config exposes only publishable fields; only the exact owner can sign in',async()=>{
 const ownerId='4132ed96-5aea-4548-90df-a334e90f1453';
 const remote={url:'https://example.supabase.co',publishableKey:'sb_publishable_fixture',ownerId,auth:{async getUser(token){
  if(token==='owner-jwt')return {data:{user:{id:ownerId}}};
  if(token==='not-owner-jwt')return {data:{user:{id:'5232ed96-5aea-4548-90df-a334e90f1453',user_metadata:{owner:true}}}};
  return {error:Error('invalid token')};
 }}};
 await fixture(async({call,owner,agent,base})=>{
  const [code,config]=await call('/api/session-config','GET',undefined,null);
  assert.equal(code,200);assert.deepEqual(config,{mode:'supabase',url:remote.url,publishableKey:remote.publishableKey});
  assert.match((await fetch(base+'/api/session-config')).headers.get('content-security-policy'),/connect-src 'self' https:\/\/example\.supabase\.co/);
  assert.equal((await call('/api/workspace','GET',undefined,owner))[0],401);
  assert.equal((await call('/api/workspace','GET',undefined,'not-owner-jwt'))[0],401);
  assert.equal((await call('/api/workspace','GET',undefined,'invalid-jwt'))[0],401);
  assert.equal((await call('/api/workspace','GET',undefined,'owner-jwt'))[0],200);
  assert.equal((await call('/api/workspace','GET',undefined,agent))[0],200);
 },{remote});
});

test('missing hosted Supabase configuration does not fall back to SQLite',async()=>{
 await assert.rejects(createDeskFromEnv({VERCEL:'1',DESK_PERSISTENCE:'local'}),/Complete the Supabase environment/);
 await assert.rejects(createDeskFromEnv({SUPABASE_URL:'https://example.supabase.co'}),/Complete the Supabase environment/);
 await fixture(async({call})=>assert.deepEqual((await call('/api/session-config','GET',undefined,null))[1],{mode:'local'}),{env:{}});
});
