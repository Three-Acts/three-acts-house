import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {readFile, writeFile, unlink} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';

export const MEDIA_TYPES=Object.freeze({jpg:'image/jpeg',png:'image/png',webp:'image/webp',mp4:'video/mp4'});
const initialBrief='Help business owners decide what to fix before they rebuild.';

export function localPersistence(dir){
  const mediaDir=join(resolve(dir),'media');
  mkdirSync(mediaDir,{recursive:true,mode:0o700});
  const raw=new DatabaseSync(join(resolve(dir),'desk.db'));
  raw.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS campaigns(id TEXT PRIMARY KEY,name TEXT NOT NULL,brief TEXT NOT NULL,created TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY,name TEXT NOT NULL,ext TEXT NOT NULL,bytes INTEGER NOT NULL,created TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY,campaign TEXT NOT NULL REFERENCES campaigns(id),body TEXT NOT NULL,status TEXT NOT NULL,revision INTEGER NOT NULL,approved_revision INTEGER,scheduled TEXT,link TEXT,error TEXT,updated TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,post TEXT NOT NULL,actor TEXT NOT NULL,event TEXT NOT NULL,from_status TEXT,to_status TEXT,revision INTEGER NOT NULL,at TEXT NOT NULL);`);
  if(!raw.prepare('SELECT 1 FROM campaigns LIMIT 1').get())raw.prepare('INSERT INTO campaigns VALUES (?,?,?,?)').run(randomUUID(),'Kickoff',initialBrief,new Date().toISOString());
  // A SQLite transaction awaits multiple statements. Keep all other access on
  // this connection outside it; separate processes are serialised by SQLite.
  let pending=Promise.resolve();
  const queue=(task)=>{const current=pending.then(task);pending=current.catch(()=>{});return current;};
  const access=Object.fromEntries(['get','all','run'].map(method=>[method,(sql,...args)=>raw.prepare(sql)[method](...args)]));
  return {
    db:{
      ...Object.fromEntries(Object.keys(access).map(method=>[method,(...args)=>queue(()=>access[method](...args))])),
      transaction(fn){return queue(async()=>{raw.exec('BEGIN IMMEDIATE');try{const v=await fn(access);raw.exec('COMMIT');return v;}catch(e){raw.exec('ROLLBACK');throw e;}});},
      close(){return queue(()=>raw.close());},
    },
    media:{
      put:(key,bytes)=>writeFile(join(mediaDir,key),bytes,{flag:'wx',mode:0o600}),
      get:(key)=>readFile(join(mediaDir,key)),
      remove:(key)=>unlink(join(mediaDir,key)),
    }
  };
}

export async function supabasePersistence({databaseUrl,projectUrl,secretKey,bucket,ca,maxConnections=4}){
  const [{default:pg},{createClient}]=await Promise.all([import('pg'),import('@supabase/supabase-js')]);
  const url=new URL(databaseUrl);
  if(!['postgres:','postgresql:'].includes(url.protocol))throw new Error('HOUSE_DATABASE_URL must be a PostgreSQL URI.');
  // node-postgres connection URI SSL parameters can override the explicit SSL
  // configuration, so ignore them and always require a verified TLS connection.
  for(const key of [...url.searchParams.keys()])if(/^ssl/i.test(key)||key==='uselibpqcompat')url.searchParams.delete(key);
  const pool=new pg.Pool({connectionString:url.toString(),ssl:{rejectUnauthorized:true,...(ca?{ca}:{})},connectionTimeoutMillis:5000,idleTimeoutMillis:10000,max:maxConnections,query_timeout:12000});
  pool.on('error',()=>console.error('House PostgreSQL idle connection failed.'));
  const storage=createClient(projectUrl,secretKey,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}}).storage.from(bucket);
  const access=(client,inTransaction=false)=>{
    // Queries below are static app-owned SQL; parameters are always bound.
    const query=(sql,args)=>{
      let n=0;
      sql=sql.replace(/\?/g,()=>'$'+(++n)).replace(/\b(FROM|JOIN|INTO|UPDATE) (campaigns|assets|posts|audit)\b/gi,'$1 house.$2');
      return client.query(sql,args);
    };
    return {
      async get(sql,...args){return (await query(sql,args)).rows[0];},
      async all(sql,...args){return (await query(sql,args)).rows;},
      async run(sql,...args){return (await query(sql,args)).rowCount;},
      // Under READ COMMITTED, a waiting SELECT FOR UPDATE rereads the most
      // recent row before the application validates the transition state.
      async lockPost(postId){if(!inTransaction)throw new Error('Post locks require a transaction.');return (await query('SELECT * FROM posts WHERE id=? FOR UPDATE',[postId])).rows[0];},
    };
  };
  return {
    db:{
      ...access(pool),
      async transaction(fn){
        const client=await pool.connect();
        let discard=false;
        try{await client.query('BEGIN');const v=await fn(access(client,true));await client.query('COMMIT');return v;}
        catch(e){try{await client.query('ROLLBACK');}catch{discard=true;}throw e;}
        finally{client.release(discard);}
      },
      close:()=>pool.end(),
    },
    media:{
      async put(key,bytes,ext){const {error}=await storage.upload(key,bytes,{contentType:MEDIA_TYPES[ext],upsert:false});if(error)throw new Error('Private media upload failed.');},
      async get(key){const {data,error}=await storage.download(key);if(error)throw new Error('Private media download failed.');return Buffer.from(await data.arrayBuffer());},
      async remove(key){const {error}=await storage.remove([key]);if(error)throw new Error('Private media cleanup failed.');},
    },
  };
}
