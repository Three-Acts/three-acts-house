import express from 'express';
import {randomUUID, timingSafeEqual} from 'node:crypto';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {z} from 'zod';
import {localPersistence,supabasePersistence,MEDIA_TYPES} from './persistence.mjs';

const here=fileURLToPath(new URL('.',import.meta.url));
const platform=z.enum(['LinkedIn','Instagram','X']);
const text=(max)=>z.string().trim().min(1).max(max);
const id=z.uuid();
const draft=z.object({campaign:id,title:text(140),channel:platform,account:text(100),caption:z.string().max(10000),scheduled:z.union([z.iso.datetime({offset:true}),z.literal('')]),assets:z.array(id).max(10)}).strict();
const result=(v)=>({content:[{type:'text',text:JSON.stringify(v)}]});
const exact=(a,b)=>{let x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)};
const fail=(s,m)=>Object.assign(new Error(m),{status:s});
const now=()=>new Date().toISOString();
const domains={LinkedIn:['www.linkedin.com','linkedin.com'],Instagram:['www.instagram.com','instagram.com'],X:['x.com','www.x.com','twitter.com','www.twitter.com']};
const liveLink=(raw,channel)=>{
  try {
    const u=new URL(raw); if(u.protocol!=='https:'||u.username||u.password||u.port||!domains[channel].includes(u.hostname)) return false;
    if(channel==='Instagram')return /^\/(?:p|reel|tv)\/[\w-]+\/?$/.test(u.pathname);
    if(channel==='X')return /^\/[\w]+\/status\/\d+\/?$/.test(u.pathname);
    return /^\/(?:posts\/[^/]+|feed\/update\/urn:li:(?:activity|share|ugcPost):\d+)\/?$/.test(u.pathname);
  }catch{return false}
};
const extension=(b)=>{
  if(b.length<12)return '';
  if(b[0]===255&&b[1]===216&&b[2]===255)return 'jpg';
  if(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png';
  if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'webp';
  if(b.toString('ascii',4,8)==='ftyp')return 'mp4';
  return '';
};
export function createDesk({dir,ownerKey,agentKey,remote,persistence,mediaLimit='50mb'}) {
  if(!agentKey||agentKey.length<32)throw new Error('Configure a 32+ character agent access key.');
  if(!remote&&(!ownerKey||ownerKey.length<32||exact(ownerKey,agentKey)))throw new Error('Configure distinct 32+ character local access keys.');
  if(remote&&!persistence)throw new Error('Supabase mode requires production persistence.');
  const {db,media}=persistence??localPersistence(dir);
  const remoteOrigin=remote ? new URL(remote.url).origin : '';
  const app=express();app.disable('x-powered-by');
  app.use((req,res,next)=>{res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; form-action 'self'; connect-src 'self'"+(remoteOrigin?' '+remoteOrigin:'')+"; img-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});next()});
  app.get('/',(_,res)=>res.sendFile(join(here,'..','web','dist','index.html')));
  app.use('/assets',express.static(join(here,'..','web','dist','assets'),{index:false}));
  app.get('/api/session-config',(_,res)=>res.json(remote?{mode:'supabase',url:remote.url,publishableKey:remote.publishableKey}:{mode:'local'}));
  const auth=async(req,res,next)=>{
    const value=req.get('Authorization')??'';
    if(exact(value,'Bearer '+agentKey))req.role='agent';
    else if(!remote&&exact(value,'Bearer '+ownerKey))req.role='owner';
    else if(remote&&/^Bearer [^ ]+$/.test(value)){
      const token=value.slice(7);
      const {data,error}=await remote.auth.getUser(token);
      if(error||data?.user?.id!==remote.ownerId)return res.status(401).json({error:'Sign in required'});
      req.role='owner';
    }else return res.status(401).json({error:'Sign in required'});
    next();
  };
  app.use(['/api','/mcp'],auth);
  app.post('/api/assets',express.raw({type:'application/octet-stream',limit:mediaLimit}),async(req,res)=>{
    const bytes=req.body;if(!Buffer.isBuffer(bytes))throw fail(400,'Send a media file.');
    const ext=extension(bytes);if(!ext)throw fail(415,'Use PNG, JPEG, WEBP or MP4.');
    const aid=randomUUID(),name=text(180).parse(req.query.name),key=aid+'.'+ext;
    await media.put(key,bytes,ext);
    try{await db.run('INSERT INTO assets VALUES (?,?,?,?,?)',aid,name,ext,bytes.length,now());}
    catch(e){await media.remove(key).catch(()=>{});throw e;}
    res.status(201).json({id:aid,name,ext,bytes:bytes.length});
  });
  app.use(['/api','/mcp'],express.json({limit:'512kb'}));
  const assets=()=>db.all('SELECT * FROM assets ORDER BY created DESC');
  const campaigns=()=>db.all('SELECT * FROM campaigns ORDER BY created DESC');
  const row=async(pid,q=db,lock=false)=>{
    const p=lock&&q.lockPost?await q.lockPost(pid):await q.get('SELECT * FROM posts WHERE id=?',pid);
    if(!p)throw fail(404,'Post not found');
    return p;
  };
  const materialise=(p)=>{const {body,...rest}=p;return {...JSON.parse(body),...rest}};
  const list=async(status)=>{
    const order=' ORDER BY scheduled IS NULL,scheduled,updated DESC';
    const rows=status ? await db.all('SELECT * FROM posts WHERE status=?'+order,status) : await db.all('SELECT * FROM posts'+order);
    return rows.map(materialise);
  };
  const audit=(q,p,role,event,next)=>q.run('INSERT INTO audit(post,actor,event,from_status,to_status,revision,at) VALUES (?,?,?,?,?,?,?)',p.id,role,event,p.status??null,next,p.revision,now());
  async function save(data,role,pid,expected){
    const body=draft.parse(data);
    const scheduled=body.scheduled?new Date(body.scheduled).toISOString():null;
    return db.transaction(async(q)=>{
      if(!await q.get('SELECT 1 FROM campaigns WHERE id=?',body.campaign))throw fail(400,'Unknown campaign');
      for(const aid of body.assets)if(!await q.get('SELECT 1 FROM assets WHERE id=?',aid))throw fail(400,'Unknown asset');
      if(!pid){pid=randomUUID();await q.run('INSERT INTO posts VALUES (?,?,?,?,?,?,?,?,?,?)',pid,body.campaign,JSON.stringify(body),'draft',1,null,scheduled,null,null,now());await audit(q,{id:pid,revision:1},role,'created','draft');}
      else {const p=await row(pid,q,true);if(p.revision!==expected)throw fail(409,'Reload before editing a newer revision.');if(!['draft','review','approved'].includes(p.status))throw fail(409,'This post cannot be edited before reconciliation.');
        await q.run("UPDATE posts SET campaign=?,body=?,status='draft',revision=revision+1,scheduled=?,approved_revision=NULL,error=NULL,updated=? WHERE id=?",body.campaign,JSON.stringify(body),scheduled,now(),pid);
        await audit(q,{...p,revision:p.revision+1},role,'edited','draft');
      }
      return materialise(await row(pid,q));
    });
  }
  const actions=z.enum(['submit','approve','claim','published','blocked','retry','cancel']);
  function act(pid,action,role,data={}){
    return db.transaction(async(q)=>{
      const p=await row(pid,q,true), b=materialise(p);
      if(p.revision!==data.revision)throw fail(409,'This version changed; reload before taking action.');
      let next, link=p.link,error=null,approved=p.approved_revision;
      switch(action){
        case 'submit':if(p.status!=='draft')break;next='review';break;
        case 'approve':if(role!=='owner')throw fail(403,'Only the owner can approve.');if(p.status!=='review')break;
          if(!b.caption.trim()&&!b.assets.length)throw fail(400,'Add a caption or media first.');
          if(b.channel==='Instagram'&&!b.assets.length)throw fail(400,'Instagram requires an image or video.');
          if(!p.scheduled)throw fail(400,'Set the publishing time first.');
          next='approved';approved=p.revision;break;
        case 'claim':if(p.status!=='approved'||approved!==p.revision)break;if(!p.scheduled||p.scheduled>now())throw fail(409,'Not due yet.');next='publishing';break;
        case 'published':if(p.status!=='publishing'&&p.status!=='blocked')break;
          if(p.approved_revision!==p.revision||!liveLink(data.link,b.channel))throw fail(400,'Use a post permalink for this platform. Verify the post is live before recording it.');
          next='published';link=data.link;break;
        case 'blocked':if(p.status!=='publishing')break;next='blocked';error=text(500).parse(data.reason);break;
        case 'retry':if(role!=='owner')throw fail(403,'Only the owner can release a blocked post.');if(p.status!=='blocked'||approved!==p.revision)break;next='approved';break;
        case 'cancel':if(role!=='owner')throw fail(403,'Only the owner can cancel.');if(!['draft','review','approved','blocked'].includes(p.status))break;next='cancelled';approved=null;break;
      }
      if(!next)throw fail(409,'That action does not apply to this post.');
      await q.run('UPDATE posts SET status=?,approved_revision=?,link=?,error=?,updated=? WHERE id=?',next,approved,link,error,now(),pid);
      await audit(q,p,role,action,next);return materialise(await row(pid,q));
    });
  }
  app.get('/api/workspace',async(_,res)=>{
    const [items,files,posts]=await Promise.all([campaigns(),assets(),list()]);
    res.json({campaigns:items,assets:files,posts});
  });
  app.post('/api/campaigns',async(req,res)=>{const {name,brief}=z.object({name:text(100),brief:z.string().max(8000)}).parse(req.body);const newId=randomUUID();await db.run('INSERT INTO campaigns VALUES (?,?,?,?)',newId,name,brief,now());res.status(201).json({id:newId,name,brief});});
  app.post('/api/posts',async(req,res)=>res.status(201).json(await save(req.body,req.role)));
  app.put('/api/posts/:id',async(req,res)=>{const {post,revision}=z.object({post:draft,revision:z.number().int().positive()}).parse(req.body);res.json(await save(post,req.role,id.parse(req.params.id),revision));});
  app.get('/api/posts/:id/audit',async(req,res)=>{const pid=id.parse(req.params.id);await row(pid);res.json(await db.all('SELECT * FROM audit WHERE post=? ORDER BY id DESC',pid));});
  app.post('/api/posts/:id/:action',async(req,res)=>res.json(await act(id.parse(req.params.id),actions.parse(req.params.action),req.role,z.object({revision:z.number().int().positive(),link:z.string().max(1000).optional(),reason:z.string().max(500).optional()}).parse(req.body))));
  app.get('/api/assets/:id',async(req,res)=>{
    const asset=await db.get('SELECT * FROM assets WHERE id=?',id.parse(req.params.id));if(!asset)throw fail(404,'Asset not found');
    const bytes=await media.get(asset.id+'.'+asset.ext);
    const base=asset.name.replace(/[^\p{L}\p{N}._ -]/gu,'_');
    res.attachment(base||('asset.'+asset.ext)).type(MEDIA_TYPES[asset.ext]).send(bytes);
  });
  app.post('/mcp',async(req,res)=>{
    if(req.get('Origin') && req.get('Origin')!==process.env.PUBLIC_ORIGIN) return res.status(403).end();
    // MCP is deliberately agent-scoped even when called with the owner's credential.
    const m=new McpServer({name:'Three Acts House',version:'0.1.0'});
    const tool=(name,description,inputShape,run)=>m.registerTool(name,{description,inputSchema:inputShape},async(input)=>{try{return result(await run(input))}catch(e){return {...result({error:e.status?e.message:'Tool input or operation failed'}),isError:true}}});
    tool('list_campaigns','Read campaign briefs.',{},campaigns);
    tool('list_assets','Read the private asset inventory.',{},assets);
    tool('list_posts','List posts, optionally by state.',{status:z.string().optional()},({status})=>list(status));
    tool('list_due','List approved posts due for browser publishing. Does not publish.',{},async()=> (await list('approved')).filter(p=>p.scheduled&&p.scheduled<=now()));
    tool('create_draft','Create a draft for owner review.',draft.shape,(d)=>save(d,'agent'));
    tool('edit_draft','Replace post content; revokes existing approval.',{id,revision:z.number().int(),post:draft},({id,revision,post})=>save(post,'agent',id,revision));
    tool('submit_for_review','Submit a draft to the owner.',{id,revision:z.number().int()},({id,revision})=>act(id,'submit','agent',{revision}));
    tool('claim_due_post','Reserve a due post and return the approved caption and asset download paths. Does not publish.',{id,revision:z.number().int()},async({id,revision})=>{const p=await act(id,'claim','agent',{revision});return {...p,downloads:p.assets.map(id=>'/api/assets/'+id)}});
    tool('record_publish_result','Log a verified URL or a blocker. Never retry a possibly published post automatically.',{id,revision:z.number().int(),status:z.enum(['published','blocked']),link:z.string().max(1000).optional(),reason:z.string().max(500).optional()},({id,revision,status,link,reason})=>act(id,status,'agent',{revision,link,reason}));
    const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
    res.on('close',()=>{void m.close().catch(()=>{})});
    await m.connect(transport);await transport.handleRequest(req,res,req.body);
  });
  app.all('/mcp',(_,res)=>res.sendStatus(405));
  app.use((err,req,res,next)=>{if(res.headersSent)return next(err);if(!err.status&&!(err instanceof z.ZodError))console.error('House request failed',{method:req.method,path:req.path,code:/^[A-Z0-9_]{2,60}$/.test(err.code??'')?err.code:'UNEXPECTED'});res.status(err.status??(err instanceof z.ZodError?400:500)).json({error:err instanceof z.ZodError?'Check the required fields and formats.':err.status?err.message:'Something went wrong.'})});
  return {app,db};
}
export async function createDeskFromEnv(env=process.env){
  const dir=env.DATA_DIR??join(here,'..','..','data');
  const agentKey=env.DESK_AGENT_KEY;
  if(env.DESK_PERSISTENCE&& !['local','supabase'].includes(env.DESK_PERSISTENCE))throw new Error('Unknown DESK_PERSISTENCE mode.');
  const hosted=env.VERCEL==='1'||env.NODE_ENV==='production';
  const useSupabase=hosted||env.DESK_PERSISTENCE==='supabase'||!!env.HOUSE_DATABASE_URL||!!env.SUPABASE_URL;
  if(!useSupabase)return createDesk({dir,ownerKey:env.DESK_OWNER_KEY,agentKey});
  const {HOUSE_DATABASE_URL:databaseUrl,SUPABASE_URL:projectUrl,SUPABASE_PUBLISHABLE_KEY:publishableKey,SUPABASE_SECRET_KEY:secretKey,DESK_OWNER_USER_ID:ownerId}=env;
  if(!databaseUrl||!projectUrl||!publishableKey||!secretKey||!id.safeParse(ownerId).success)throw new Error('Complete the Supabase environment before running House.');
  try{
    const url=new URL(projectUrl);
    if(url.protocol!=='https:'||url.username||url.password||url.origin!==projectUrl.replace(/\/$/,''))throw new Error();
  }catch{throw new Error('SUPABASE_URL must be an HTTPS project origin.');}
  if(!publishableKey.startsWith('sb_publishable_')||!secretKey.startsWith('sb_secret_')||publishableKey===secretKey)throw new Error('Use distinct Supabase publishable and server-only secret keys.');
  if(!agentKey||agentKey.length<32)throw new Error('Configure a 32+ character agent access key.');
  const {createClient}=await import('@supabase/supabase-js');
  const ownerAuth=createClient(projectUrl,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}).auth;
  const bucket='house-media';
  const persistence=await supabasePersistence({databaseUrl,projectUrl,secretKey,bucket,ca:env.DESK_DATABASE_CA_PEM?.replace(/\\n/g,'\n')});
  return createDesk({dir,agentKey,remote:{url:projectUrl,publishableKey,ownerId,auth:ownerAuth},persistence,mediaLimit:env.VERCEL==='1'?'4mb':'50mb'});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const {app}=await createDeskFromEnv();
  app.listen(Number(process.env.PORT??3000),process.env.HOST??'127.0.0.1',()=>console.log('Three Acts House is running.'));
}
