"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Logo, Problem, useQuery, useWork } from "./parts";
import { api } from "./source";

interface Me {
  user: { id: string; email: string; name: string } | null;
  workspaces: { id: string; name: string; role: string }[];
  invite: { workspace: string; role: string } | null;
  signup: boolean;
  google: boolean;
  hasPassword: boolean;
}

function useMe(invite: string | null) {
  const [me, setMe] = useState<Me | null>(null);
  const { problem, run } = useWork();
  useEffect(() => {
    void run(async () => setMe(await api<Me>("GET", `/api/me${invite ? `?invite=${encodeURIComponent(invite)}` : ""}`)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invite]);
  return { me, problem };
}

const Shell = ({ children }: { children: React.ReactNode }) => (
  <main className="narrow">
    <p><Link href="/" className="home" aria-label="AdIntel, start page"><Logo /></Link></p>
    {children}
  </main>
);

export function Login() {
  const invite = useQuery().get("invite");
  const { me, problem: failed } = useMe(invite);
  const [wantsNew, setNew] = useState<boolean | null>(null);
  const { problem, busy, run } = useWork();
  if (!me) return <Shell>{failed ? <Problem>{failed}</Problem> : <p>One moment…</p>}</Shell>;
  const isNew = wantsNew ?? me.signup;
  const next = async () => window.location.assign("/start");
  if (me.user && me.invite)
    return (
      <Shell>
        <h1>Join {me.invite.workspace}</h1>
        <p>You are logged in as {me.user.email}, and you would join as {me.invite.role}.</p>
        <Problem>{problem}</Problem>
        <p className="buttons"><button className="main" disabled={busy} onClick={() => void run(async () => { const { workspace } = await api<{ workspace: string }>("POST", "/api/invites/accept", { invite }); window.location.assign(`/w/${workspace}`); })}>Join</button></p>
      </Shell>
    );
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    void run(async () => {
      await api("POST", isNew ? "/api/signup" : "/api/login", isNew ? { ...data, invite } : data);
      await next();
    });
  };
  return (
    <Shell>
      <h1>{me.invite ? `Join ${me.invite.workspace}` : isNew ? "Make an account" : "Log in"}</h1>
      {me.google && <p><a className="button" href={`/api/oauth/google/start${invite ? `?invite=${encodeURIComponent(invite)}` : ""}`}>Continue with Google</a></p>}
      <form className="stack" onSubmit={submit}>
        {isNew && <label>Name <input name="name" required maxLength={100} autoComplete="name" /></label>}
        <label>Email <input name="email" type="email" required autoComplete="email" /></label>
        <label>Password <input name="password" type="password" required minLength={isNew ? 10 : 1} autoComplete={isNew ? "new-password" : "current-password"} />{isNew && <span className="quiet">At least 10 characters</span>}</label>
        <Problem>{problem}</Problem>
        <p className="buttons"><button className="main" disabled={busy}>{busy ? "One moment…" : isNew ? "Make the account" : "Log in"}</button></p>
        {!isNew && <p className="quiet">Forgotten? Whoever runs this server can give you a new password.</p>}
      </form>
      {me.signup ? <p><button className="plain" onClick={() => setNew(!isNew)}>{isNew ? "I have an account already" : "I need an account"}</button></p> : <p className="quiet">New accounts need an invitation on this server. Without one, you can <Link href="/demo">use the demo with your own file</Link>.</p>}
    </Shell>
  );
}

const CURRENCIES = ["USD", "INR", "EUR", "GBP", "AUD", "CAD", "SGD", "AED", "JPY"];

export function Start() {
  const { me, problem: failed } = useMe(null);
  const [typed, setTyped] = useState("");
  const [changed, setChanged] = useState(false);
  const { problem, busy, run } = useWork();
  useEffect(() => {
    if (me && !me.user) window.location.replace("/login");
  }, [me]);
  if (!me?.user) return <Shell>{failed ? <Problem>{failed}</Problem> : <p>One moment…</p>}</Shell>;
  return (
    <Shell>
      <h1>Your workspaces</h1>
      <p>One for each shop or client. They know nothing of each other.</p>
      {me.workspaces.length > 0 && <ul className="spaces">{me.workspaces.map((w) => <li key={w.id}><Link href={`/w/${w.id}`}>{w.name}</Link> <span className="quiet">{w.role}</span></li>)}</ul>}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.currentTarget));
          void run(async () => window.location.assign(`/w/${(await api<{ workspace: string }>("POST", "/api/workspaces", data)).workspace}`));
        }}
      >
        <h2>{me.workspaces.length ? "Another one" : "Make the first one"}</h2>
        <label>Name <input name="name" required maxLength={80} placeholder="Name of the shop or client" /></label>
        <label>Currency of the ad accounts <select name="currency">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <Problem>{problem}</Problem>
        <p className="buttons"><button className="main" disabled={busy}>Make it</button></p>
      </form>
      <p className="buttons">
        <button disabled={busy} onClick={() => void run(async () => { await api("POST", "/api/logout"); window.location.assign("/"); })}>Log out</button>
        <button disabled={busy} onClick={() => void run(async () => { await api("POST", "/api/logout?everywhere=1"); window.location.assign("/"); })}>Log out on all devices</button>
      </p>
      <details>
        <summary>{me.hasPassword ? "Change my password" : "Set a password"}</summary>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            void run(() => api("POST", "/api/password", Object.fromEntries(new FormData(form)))).then((ok) => (setChanged(ok), ok && form.reset()));
          }}
        >
          <input type="hidden" autoComplete="username" value={me.user.email} readOnly />
          {me.hasPassword && <label>Old password <input name="old" type="password" required autoComplete="current-password" /></label>}
          <label>New password <input name="password" type="password" required minLength={10} autoComplete="new-password" /><span className="quiet">At least 10 characters. All other devices are logged out.</span></label>
          <p className="buttons"><button disabled={busy}>Save</button>{changed && <span role="status">Changed</span>}</p>
        </form>
      </details>
      <details>
        <summary>Delete my account</summary>
        <p>Workspaces in which you are the only person go with it.</p>
        <form className="stack" onSubmit={(e) => (e.preventDefault(), void run(async () => { await api("DELETE", "/api/me", { email: typed }); window.location.assign("/"); }))}>
          <label>Write your email <input type="email" value={typed} onChange={(e) => setTyped(e.target.value)} /></label>
          <p className="buttons"><button className="danger" disabled={busy || typed !== me.user.email}>Delete it</button></p>
        </form>
      </details>
    </Shell>
  );
}

export function ProblemPage() {
  const why = useQuery().get("why");
  return <Shell><h1>That did not work</h1><Problem>{(why ?? "Something went wrong.").slice(0, 300)}</Problem><p><Link href="/start">Your workspaces</Link></p></Shell>;
}
