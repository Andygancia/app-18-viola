/**
 * Whether the proof flow owns the screen, so the detail page keeps its active layout.
 * A final server error holds the screen only inside the photo preview, where "‹ Indietro"
 * dismisses it; without a preview the refreshed detail (pending/archive) takes over at once.
 */
export function proofFlowOpen(s: {
  previewOpen: boolean;
  sending: boolean;
  success: boolean;
  finalError: boolean;
}): boolean {
  return s.previewOpen || s.sending || s.success;
}
