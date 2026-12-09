"use client";

import { useEffect } from "react";

/** Opens the print dialog once the ticket has rendered. */
export function AutoPrint() {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 150);
    return () => clearTimeout(t);
  }, []);
  return null;
}
