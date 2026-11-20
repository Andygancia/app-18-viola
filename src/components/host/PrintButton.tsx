"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="hv-btn print:hidden"
    >
      Stampa
    </button>
  );
}
