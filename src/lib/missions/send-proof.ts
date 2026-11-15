import type { SubmissionResult } from "./submit";

export type SendProofOutcome =
  | { kind: "upload_failed"; uploaded: false }
  | { kind: "done"; uploaded: true; result: SubmissionResult };

// Uploads (once) then records the submission. `alreadyUploaded` lets a retry skip the upload.
// Never throws: a rejected submit becomes { ok: false, error: "unknown" }.
export async function sendProof(args: {
  userId: string;
  submissionId: string;
  assignmentId: number;
  alreadyUploaded: boolean;
  upload: (
    path: string,
    onProgress: (pct: number) => void,
  ) => Promise<{ error: unknown } | { error?: null }>;
  submit: (input: {
    id: string;
    assignmentId: number;
    photoPath: string;
  }) => Promise<SubmissionResult>;
  /** Upload progress, 0-100. A retry that skips the upload reports 100 straight away. */
  onProgress?: (pct: number) => void;
}): Promise<SendProofOutcome> {
  const path = `${args.userId}/${args.submissionId}.jpg`;
  const onProgress = args.onProgress ?? (() => {});
  if (args.alreadyUploaded) {
    onProgress(100);
  } else {
    try {
      const { error } = await args.upload(path, onProgress);
      if (error) return { kind: "upload_failed", uploaded: false };
    } catch {
      return { kind: "upload_failed", uploaded: false };
    }
  }
  try {
    const result = await args.submit({
      id: args.submissionId,
      assignmentId: args.assignmentId,
      photoPath: path,
    });
    return { kind: "done", uploaded: true, result };
  } catch {
    return { kind: "done", uploaded: true, result: { ok: false, error: "unknown" } };
  }
}
