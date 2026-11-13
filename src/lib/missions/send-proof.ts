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
  upload: (path: string) => Promise<{ error: unknown } | { error?: null }>;
  submit: (input: {
    id: string;
    assignmentId: number;
    photoPath: string;
  }) => Promise<SubmissionResult>;
}): Promise<SendProofOutcome> {
  const path = `${args.userId}/${args.submissionId}.jpg`;
  if (!args.alreadyUploaded) {
    try {
      const { error } = await args.upload(path);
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
