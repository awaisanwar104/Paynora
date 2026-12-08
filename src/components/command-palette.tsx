"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export interface Command { label: string; href: string; group: string; keywords?: string }

export function CommandPalette({ commands }: { commands: Command[] }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === "Escape") setOpen(false);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pn:open-palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pn:open-palette", onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setQ("");
      setI(0);
      setTimeout(() => input.current?.focus(), 0);
    }
  }, [open]);

  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return commands;
    return commands.filter((c) => (c.label + " " + c.group + " " + (c.keywords ?? "")).toLowerCase().includes(t));
  }, [q, commands]);

  if (!open) return null;
  const go = (c: Command) => {
    setOpen(false);
    router.push(c.href);
  };
  return (
    <div className="fixed inset-0 z-50 grid place-items-start justify-center bg-black/40 pt-[12vh]" onMouseDown={() => setOpen(false)}>
      <div
        role="dialog"
        aria-label="Command palette"
        className="w-[560px] max-w-[92vw] overflow-hidden rounded-lg border border-line bg-raised shadow-[var(--shadow-pop)]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <input
          ref={input}
          value={q}
          onChange={(e) => { setQ(e.target.value); setI(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, results.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
            if (e.key === "Enter" && results[i]) go(results[i]);
          }}
          placeholder="Search pages and actions…"
          aria-label="Search pages and actions"
          className="h-12 w-full border-b border-line bg-transparent px-4 text-[15px] outline-none"
        />
        <ul className="max-h-[50vh] overflow-auto p-2" role="listbox">
          {results.length === 0 && <li className="p-3 text-muted">Nothing matches “{q}”.</li>}
          {results.map((c, idx) => (
            <li
              key={c.href + c.label}
              role="option"
              aria-selected={idx === i}
              onMouseEnter={() => setI(idx)}
              onClick={() => go(c)}
              className={`flex cursor-pointer items-center justify-between rounded-md px-3 py-2 ${idx === i ? "bg-brand-soft text-brand-text" : ""}`}
            >
              <span className="font-medium">{c.label}</span>
              <span className="text-[12px] text-muted">{c.group}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function PaletteButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event("pn:open-palette"))}
      className="flex h-9 w-full max-w-[360px] items-center justify-between rounded-md border border-line bg-raised px-3 text-muted hover:border-brand-text/40"
    >
      <span>Search or jump to…</span>
      <span className="pn-kbd">⌘K</span>
    </button>
  );
}
