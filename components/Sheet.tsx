"use client";
import { useEffect, useRef } from "react";
import { Icon } from "./Icon";

export function Sheet({ title, onClose, children, color }: { title: string; onClose: () => void; children: React.ReactNode; color?: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
      <div className="sc" onClick={onClose} />
      <div className="sbox">
        <div className="shd" style={color ? { borderTopColor: color } : undefined}>
          <h2>{title}</h2>
          <button ref={ref} className="ico" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
