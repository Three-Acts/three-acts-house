import React, {useState} from 'react';
import {Brand, Field} from './HouseUI.jsx';

export function SignIn({error, onSignIn, onEmailLink, mode, ready}) {
  const [pending, setPending] = useState(false);
  const [passwordMode,setPasswordMode]=useState(false);
  const [formNotice,setFormNotice]=useState('');
  async function submit(e) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const input = {accessKey: String(data.get('key') ?? ''), email: String(data.get('email') ?? ''), password: String(data.get('password') ?? '')};
    setPending(true);
    setFormNotice('');
    try {
      if(mode==='supabase'&&!passwordMode){
        await onEmailLink(input.email);
        setFormNotice('Check your email for the House sign-in link.');
      }else{await onSignIn(input);}
    }catch(error){setFormNotice(error.message);}
    finally { setPending(false); }
  }
  return (
    <main className="gate">
      <div className="entry">
        <Brand />
        <h1>Sign in to House</h1>
        <p>The private marketing workspace for Three Acts.</p>
        {ready && mode ? <form onSubmit={submit}>
           {mode==='supabase' ? <>
            <Field label="Email"><input name="email" type="email" required autoComplete="username" /></Field>
            {passwordMode && <Field label="Password"><input name="password" type="password" required autoComplete="current-password" /></Field>}
          </> : <Field label="Studio access key"><input name="key" type="password" required autoComplete="off" /></Field>}
          <button className="accent" disabled={pending}>{pending ? 'Working…' : mode==='supabase'&&!passwordMode ? 'Email me a sign-in link' : 'Sign in'}</button>
        </form> : !ready ? <p>Loading sign-in…</p> : null}
        {ready && mode==='supabase' && <button type="button" className="mt-3" disabled={pending} onClick={()=>{setPasswordMode(!passwordMode);setFormNotice('')}}>{passwordMode ? 'Use an email link' : 'Use a password'}</button>}
        {formNotice && <p className="mt-3" role="status">{formNotice}</p>}
        {error && <p className="error mt-3" role="status">{error}</p>}
      </div>
    </main>
  );
}
