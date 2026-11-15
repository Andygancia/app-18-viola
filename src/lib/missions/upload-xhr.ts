export type UploadXhrResult = { error: null } | { error: { status: number; message: string } };

/**
 * Uploads a proof photo to Storage (`proofs/<path>`) with XMLHttpRequest, so the upload
 * progress is observable. Never upserts; an object already there (HTTP 409, or a
 * "Duplicate"/"already exists" body) was left by an earlier attempt of the same submission
 * and counts as uploaded. Network failures come back as `status: 0`; it never throws.
 */
export function uploadProofXhr(
  path: string,
  blob: Blob,
  accessToken: string,
  onProgress: (pct: number) => void,
): Promise<UploadXhrResult> {
  return new Promise((resolve) => {
    const fail = (status: number, message: string) => resolve({ error: { status, message } });
    let xhr: XMLHttpRequest;
    try {
      xhr = new XMLHttpRequest();
      const encoded = path.split("/").map(encodeURIComponent).join("/");
      xhr.open("POST", `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/proofs/${encoded}`);
      xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);
      xhr.setRequestHeader("apikey", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "");
      xhr.setRequestHeader("Content-Type", "image/jpeg");
      xhr.setRequestHeader("x-upsert", "false");
    } catch (e) {
      fail(0, e instanceof Error ? e.message : "upload_failed");
      return;
    }
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) {
        onProgress(Math.min(100, Math.round((e.loaded / e.total) * 100)));
      }
    };
    xhr.onload = () => {
      const body = xhr.responseText ?? "";
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve({ error: null });
        return;
      }
      if (xhr.status === 409 || /duplicate|already exists/i.test(body)) {
        onProgress(100);
        resolve({ error: null });
        return;
      }
      fail(xhr.status, readMessage(body) ?? `HTTP ${xhr.status}`);
    };
    xhr.onerror = () => fail(0, "network_error");
    xhr.onabort = () => fail(0, "aborted");
    xhr.ontimeout = () => fail(0, "timeout");
    try {
      xhr.send(blob);
    } catch (e) {
      fail(0, e instanceof Error ? e.message : "upload_failed");
    }
  });
}

function readMessage(body: string): string | null {
  try {
    const json = JSON.parse(body) as { message?: unknown; error?: unknown };
    if (typeof json.message === "string") return json.message;
    if (typeof json.error === "string") return json.error;
  } catch {
    // not JSON
  }
  return body.trim() || null;
}
