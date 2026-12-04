import {useEffect,useState} from 'react';
import {createClient} from '@supabase/supabase-js';

/** The operator's web session is intentionally separate from the MCP credential. */
export function useHouseSession(){
  const [config,setConfig]=useState(null);
  const [client,setClient]=useState(null);
  const [token,setToken]=useState('');
  const [error,setError]=useState('');
  const [ready,setReady]=useState(false);

  useEffect(()=>{
    const controller=new AbortController();
    let subscription;
    async function init(){
      const response=await fetch('/api/session-config',{signal:controller.signal});
      if(!response.ok)throw new Error('House could not load its sign-in settings.');
      const next=await response.json();
      if(!['local','supabase'].includes(next.mode))throw new Error('House sign-in is not configured.');
      if(controller.signal.aborted)return;
      setConfig(next);
      if(next.mode==='supabase'){
        if(!next.url||!next.publishableKey)throw new Error('House sign-in is not configured.');
        const sdk=createClient(next.url,next.publishableKey,{auth:{storage:window.sessionStorage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
        setClient(sdk);
        subscription=sdk.auth.onAuthStateChange((_event,session)=>{
          if(!controller.signal.aborted){setToken(session?.access_token??'');setReady(true)}
        }).data.subscription;
      } else {setReady(true);}
    }
    init().catch(e=>{if(!controller.signal.aborted){setError(e.message);setReady(true)}});
    return ()=>{controller.abort();subscription?.unsubscribe()};
  },[]);

  async function credentials({accessKey,email,password}){
    if(config?.mode==='local')return accessKey?.trim()??'';
    if(!client)throw new Error('House sign-in is not ready.');
    const {data,error:failure}=await client.auth.signInWithPassword({email:email.trim(),password});
    if(failure||!data.session)throw new Error('Could not sign in with those details.');
    return data.session.access_token;
  }
  async function emailLink(email){
    if(!client)throw new Error('House sign-in is not ready.');
    const {error:failure}=await client.auth.signInWithOtp({
      email:email.trim(),options:{shouldCreateUser:false,emailRedirectTo:window.location.origin+'/'}
    });
    if(failure)throw new Error('Could not send a sign-in link. Use the authorised House email and try again in a minute.');
  }
  async function signOut(){
    if(client)await client.auth.signOut({scope:'local'});
    setToken('');
  }
  return {mode:config?.mode,token,error,ready,credentials,emailLink,signOut,acceptLocalToken(value){if(config?.mode==='local')setToken(value)}};
}
