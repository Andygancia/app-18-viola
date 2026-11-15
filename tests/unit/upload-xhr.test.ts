import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadProofXhr } from "@/lib/missions/upload-xhr";

type Outcome = { status: number; body?: string } | "network";

class FakeXhr {
  static last: FakeXhr | null = null;
  static outcome: Outcome = { status: 200, body: "{}" };
  method = "";
  url = "";
  headers: Record<string, string> = {};
  body: unknown = null;
  status = 0;
  responseText = "";
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = {
    onprogress: null,
  };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  constructor() {
    FakeXhr.last = this;
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(k: string, v: string) {
    this.headers[k] = v;
  }
  send(body: unknown) {
    this.body = body;
    queueMicrotask(() => {
      this.upload.onprogress?.({ lengthComputable: true, loaded: 25, total: 100 });
      this.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 });
      const o = FakeXhr.outcome;
      if (o === "network") {
        this.onerror?.();
        return;
      }
      this.status = o.status;
      this.responseText = o.body ?? "";
      this.onload?.();
    });
  }
}

const blob = new Blob(["x"], { type: "image/jpeg" });

describe("uploadProofXhr", () => {
  beforeEach(() => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://sb.test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    FakeXhr.outcome = { status: 200, body: "{}" };
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("POSTs to the proofs bucket with auth headers and reports progress", async () => {
    const onProgress = vi.fn();
    const res = await uploadProofXhr("u1/s1.jpg", blob, "tok", onProgress);
    expect(res).toEqual({ error: null });
    const x = FakeXhr.last!;
    expect(x.method).toBe("POST");
    expect(x.url).toBe("http://sb.test/storage/v1/object/proofs/u1/s1.jpg");
    expect(x.headers).toMatchObject({
      Authorization: "Bearer tok",
      apikey: "anon",
      "Content-Type": "image/jpeg",
      "x-upsert": "false",
    });
    expect(x.body).toBe(blob);
    const pcts = onProgress.mock.calls.map((c) => c[0]);
    expect(pcts[0]).toBe(25);
    expect(pcts.at(-1)).toBe(100);
  });

  it("treats 409 as already uploaded", async () => {
    FakeXhr.outcome = { status: 409, body: "" };
    expect(await uploadProofXhr("p.jpg", blob, "t", () => {})).toEqual({ error: null });
  });

  it("treats a Duplicate / already exists body as already uploaded", async () => {
    FakeXhr.outcome = { status: 400, body: '{"statusCode":"409","error":"Duplicate","message":"The resource already exists"}' };
    expect(await uploadProofXhr("p.jpg", blob, "t", () => {})).toEqual({ error: null });
  });

  it("returns other HTTP errors", async () => {
    FakeXhr.outcome = { status: 403, body: '{"message":"new row violates row-level security policy"}' };
    const res = await uploadProofXhr("p.jpg", blob, "t", () => {});
    expect(res).toEqual({ error: { status: 403, message: "new row violates row-level security policy" } });
  });

  it("returns a network error as status 0", async () => {
    FakeXhr.outcome = "network";
    const res = await uploadProofXhr("p.jpg", blob, "t", () => {});
    expect(res.error?.status).toBe(0);
  });
});
