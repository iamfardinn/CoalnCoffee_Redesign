"use client";

import { useRef } from "react";

/**
 * Pulls its child a little toward the mouse pointer while the pointer is over it,
 * and lets it spring back when the pointer leaves. Mouse only: touch screens and
 * guests who ask for less motion get a still button.
 */
export function Magnetic({
  children,
  strength = 0.3,
  className = "",
}: {
  children: React.ReactNode;
  /** How far it follows the pointer, as a share of the distance from its centre */
  strength?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  const enabled = () =>
    window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const onMove = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse" || !enabled()) return;
    const box = el.getBoundingClientRect();
    const x = (e.clientX - (box.left + box.width / 2)) * strength;
    const y = (e.clientY - (box.top + box.height / 2)) * strength;
    el.style.transition = "transform 0.15s ease-out";
    el.style.transform = `translate(${x}px, ${y}px)`;
  };

  const onLeave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.transition = "transform 0.5s cubic-bezier(0.34, 1.56, 0.64, 1)";
    el.style.transform = "";
  };

  return (
    <span ref={ref} onPointerMove={onMove} onPointerLeave={onLeave} className={`inline-block ${className}`}>
      {children}
    </span>
  );
}
