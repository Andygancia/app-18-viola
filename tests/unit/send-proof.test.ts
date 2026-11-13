import { describe, expect, it, vi } from "vitest";
import { sendProof } from "@/lib/missions/send-proof";

const base = { userId: "u1", submissionId: "s1", assignmentId: 7 };

describe("sendProof", () => {
  it("uploads then submits", async () => {
    const upload = vi.fn().mockResolvedValue({ error: null });
    const submit = vi.fn().mockResolvedValue({ ok: true });
    const out = await sendProof({ ...base, alreadyUploaded: false, upload, submit });
    expect(upload).toHaveBeenCalledWith("u1/s1.jpg");
    expect(submit).toHaveBeenCalledWith({ id: "s1", assignmentId: 7, photoPath: "u1/s1.jpg" });
    expect(out).toEqual({ kind: "done", uploaded: true, result: { ok: true } });
  });

  it("does not submit when upload fails", async () => {
    const submit = vi.fn();
    const out = await sendProof({
      ...base,
      alreadyUploaded: false,
      upload: vi.fn().mockResolvedValue({ error: new Error("offline") }),
      submit,
    });
    expect(out).toEqual({ kind: "upload_failed", uploaded: false });
    expect(submit).not.toHaveBeenCalled();
  });

  it("retry after upload ok + submit failure calls only submit", async () => {
    const upload = vi.fn().mockResolvedValue({ error: null });
    const submit = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: "unknown" })
      .mockResolvedValueOnce({ ok: true });
    const first = await sendProof({ ...base, alreadyUploaded: false, upload, submit });
    expect(first.uploaded).toBe(true);
    const second = await sendProof({ ...base, alreadyUploaded: first.uploaded, upload, submit });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledTimes(2);
    expect(second).toEqual({ kind: "done", uploaded: true, result: { ok: true } });
  });

  it("a thrown submit becomes unknown and keeps uploaded", async () => {
    const out = await sendProof({
      ...base,
      alreadyUploaded: false,
      upload: vi.fn().mockResolvedValue({ error: null }),
      submit: vi.fn().mockRejectedValue(new Error("network")),
    });
    expect(out).toEqual({ kind: "done", uploaded: true, result: { ok: false, error: "unknown" } });
  });

  it("a thrown upload is an upload failure", async () => {
    const out = await sendProof({
      ...base,
      alreadyUploaded: false,
      upload: vi.fn().mockRejectedValue(new Error("network")),
      submit: vi.fn(),
    });
    expect(out.kind).toBe("upload_failed");
  });
});
