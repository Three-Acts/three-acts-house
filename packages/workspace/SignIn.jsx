import React, {useState} from 'react';
import {Brand, Field} from './HouseUI.jsx';

export function SignIn({error, onSignIn, mode, ready}) {
  const [pending, setPending] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const input = {accessKey: String(data.get('key') ?? ''), email: String(data.get('email') ?? ''), password: String(data.get('password') ?? '')};
    setPending(true);
    try { await onSignIn(input); }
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
            <Field label="Password"><input name="password" type="password" required autoComplete="current-password" /></Field>
          </> : <Field label="Studio access key"><input name="key" type="password" required autoComplete="off" /></Field>}
          <button className="accent" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
        </form> : !ready ? <p>Loading sign-in…</p> : null}
        {error && <p className="error mt-3" role="status">{error}</p>}
      </div>
    </main>
  );
}
