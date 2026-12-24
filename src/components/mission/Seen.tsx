"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Waits to draw something heavy until it is about to come into view. */
export function Seen({ children, className }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null), [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !box.current) return;
    const watcher = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setSeen(true); }, { rootMargin: "200px" });
    watcher.observe(box.current);
    return () => watcher.disconnect();
  }, [seen]);
  return <div ref={box} className={className}>{seen && children}</div>;
}
