"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Event that puts text into the home-page meal box and reads it. */
export const TRY_EVENT = "ft:try";

function focusBox() {
  const box = document.querySelector<HTMLTextAreaElement>("#try textarea");
  document.getElementById("try")?.scrollIntoView({ behavior: "smooth", block: "start" });
  box?.focus({ preventScroll: true });
}

/** A dish name that, when tapped, is tried in the meal box. */
export function TryText({ text, children, className }: { text: string; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        focusBox();
        window.dispatchEvent(new CustomEvent(TRY_EVENT, { detail: text }));
      }}
    >
      {children}
    </button>
  );
}

/** A link-styled button that scrolls to the meal box and focuses it. */
export function ToBox({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <a
      href="#try"
      className={className}
      onClick={(e) => {
        e.preventDefault();
        focusBox();
      }}
    >
      {children}
    </a>
  );
}

/**
 * Phone-only bar that brings the visitor back to the meal box. Shown only
 * while the box is out of view; hidden while typing (keyboard open).
 */
export function StickyTry() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const target = document.getElementById("try");
    if (!target) return;
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(target);
    return () => io.disconnect();
  }, []);
  if (!show) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
      <ToBox className="btn-primary flex h-12 w-full items-center justify-center rounded-[10px] text-base font-semibold">Count my meal</ToBox>
    </div>
  );
}
