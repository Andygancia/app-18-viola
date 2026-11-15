"use client";

import { SubmitProof } from "@/components/guest/SubmitProof";

export type ProofActionProps = {
  assignmentId: number;
  requiresPhoto: boolean;
  title: string;
  expiresAt: string | null;
  serverNow: string;
  points: number;
};

/**
 * Action area of an active mission detail.
 * Placeholder: wraps the existing SubmitProof until the VV18 proof flow (preview, upload
 * progress, success animation) replaces it, so the detail page can already send proofs.
 */
export function ProofAction({ assignmentId, requiresPhoto }: ProofActionProps) {
  return <SubmitProof assignmentId={assignmentId} requiresPhoto={requiresPhoto} />;
}
