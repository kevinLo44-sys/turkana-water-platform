import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { setSupabaseClient } from '../sync/session';
import { createSupabaseSyncAdapter } from '../sync/supabaseAdapter';
import { createSupabaseClient, createSupabaseRemote } from '../sync/supabaseRemote';
import { getAdapter, localOnlyAdapter, setSyncAdapter } from '../sync/adapter';
import type { SupabaseConfig } from '../sync/config';

export function AuthGate({ config, children }: { config: SupabaseConfig; children: ReactNode }) {
  const [client] = useState(() => createSupabaseClient(config.url, config.anonKey));
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    void client.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session);
    });
    const { data } = client.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [client]);

  if (session) {
    if (getAdapter().mode !== 'remote') {
      setSupabaseClient(client);
      setSyncAdapter(createSupabaseSyncAdapter({ remote: createSupabaseRemote(client) }));
    }
    return children;
  }

  if (getAdapter().mode === 'remote') {
    setSupabaseClient(null);
    setSyncAdapter(localOnlyAdapter);
  }
  if (session === undefined) return <p className="boot">Checking the sign-in…</p>;
  return <SignIn client={client} />;
}

function SignIn({ client }: { client: ReturnType<typeof createSupabaseClient> }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function signIn(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    const { error: signError } = await client.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (signError) setError(signError.message);
  }

  async function sendLink() {
    setBusy(true);
    setError('');
    setMessage('');
    const { error: linkError } = await client.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}${window.location.pathname}` },
    });
    setBusy(false);
    if (linkError) setError(linkError.message);
    else setMessage('If that sample account exists, a sign-in link is on its way. Open it on this device.');
  }

  return (
    <main className="sign-in" data-testid="sign-in">
      <form className="card" onSubmit={(event) => void signIn(event)}>
        <h1>Sign in</h1>
        <p className="banner">Sample data for Lodwar — not live TUWASCO records.</p>
        <p>This server holds the labelled Lodwar sample only. Do not enter real TUWASCO records or personal data.</p>
        <label>
          Email
          <input type="email" autoComplete="username" value={email} required onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label>
          Password
          <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
        <div className="row">
          <button type="submit" className="btn btn-primary" disabled={busy}>Sign in</button>
          <button type="button" className="btn btn-ghost" disabled={busy || !email.trim()} onClick={() => void sendLink()}>
            Email me a sign-in link
          </button>
        </div>
        {error ? <p className="error" role="alert">{error}</p> : null}
        {message ? <p className="hint" role="status">{message}</p> : null}
      </form>
    </main>
  );
}
