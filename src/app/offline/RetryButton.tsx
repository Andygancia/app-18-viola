"use client";

export function RetryButton() {
  return (
    <button type="button" className="vv-btn" onClick={() => location.reload()}>
      RIPROVA
    </button>
  );
}
