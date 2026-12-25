"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { type Kind } from "@/engine";
import { Chain } from "./chain";

export function Logo() {
  return (
    <span className="logo">
      <Chain states={["fine", "broken"]} size={17} label="" />
      AdIntel
    </span>
  );
}

/** Runs something, shows that it runs, and shows what went wrong. */
export function useWork() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem("");
    try {
      await work();
      return true;
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Something went wrong.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, problem, run, setProblem };
}

export const Problem = ({ children }: { children: ReactNode }) => (children ? <p className="problem" role="alert">{children}</p> : null);

const subscribe = (change: () => void) => {
  window.addEventListener("popstate", change);
  return () => window.removeEventListener("popstate", change);
};
/** The part of the address after "?". So every screen has a link, and "back" works. */
export function useQuery(): URLSearchParams {
  return new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search, () => ""));
}
export function go(params: Record<string, string>, replace = false): void {
  const search = new URLSearchParams(params).toString();
  history[replace ? "replaceState" : "pushState"](null, "", `${window.location.pathname}${search && `?${search}`}`);
  window.dispatchEvent(new PopStateEvent("popstate"));
  if (!replace) window.scrollTo({ top: 0 });
}
export function Go({ to, children, className, current }: { to: Record<string, string>; children: ReactNode; className?: string; current?: boolean }) {
  return (
    <a
      className={className}
      aria-current={current ? "page" : undefined}
      href={`?${new URLSearchParams(to)}`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        go(to);
      }}
    >
      {children}
    </a>
  );
}

export function CopyButton({ text, children }: { text: string; children: ReactNode }) {
  const [done, setDone] = useState("");
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text).then(() => setDone("Copied"), () => setDone("Not possible here"));
        setTimeout(() => setDone(""), 1800);
      }}
    >
      {done || children}
    </button>
  );
}

export const KIND_NAMES: Record<Kind, string> = { fix: "Repair", stop: "Stop", more: "More", less: "Less", wait: "Wait", keep: "Keep" };
export const KindTag = ({ kind }: { kind: Kind }) => <span className={`kind ${kind}`}>{KIND_NAMES[kind]}</span>;

