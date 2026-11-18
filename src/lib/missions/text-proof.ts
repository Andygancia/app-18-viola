export const TEXT_PROOF_MAX = 500;

/** Trimmed text if it is 1..TEXT_PROOF_MAX characters long, otherwise null. */
export function normalizeTextProof(raw: string | null | undefined): string | null {
  const text = raw?.trim() ?? "";
  return text.length >= 1 && text.length <= TEXT_PROOF_MAX ? text : null;
}
