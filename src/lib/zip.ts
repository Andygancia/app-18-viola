// Minimal ZIP writer (method "stored", no compression): photos are already JPEG-compressed,
// so storing them as-is is fast and keeps the archive the same size. Runs in the browser.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export type ZipFile = { name: string; data: Uint8Array };

export function buildZip(files: ZipFile[]): Uint8Array {
  const enc = new TextEncoder();
  const UTF8 = 0x0800;
  const entries = files.map((f) => ({ name: enc.encode(f.name), data: f.data, crc: crc32(f.data) }));
  const localSize = entries.reduce((s, e) => s + 30 + e.name.length + e.data.length, 0);
  const centralSize = entries.reduce((s, e) => s + 46 + e.name.length, 0);
  const out = new Uint8Array(localSize + centralSize + 22);
  const v = new DataView(out.buffer);
  let p = 0;
  const offsets: number[] = [];

  for (const e of entries) {
    offsets.push(p);
    v.setUint32(p, 0x04034b50, true);
    v.setUint16(p + 4, 20, true); // version needed
    v.setUint16(p + 6, UTF8, true);
    v.setUint16(p + 8, 0, true); // stored
    v.setUint32(p + 10, 0, true); // time/date
    v.setUint32(p + 14, e.crc, true);
    v.setUint32(p + 18, e.data.length, true);
    v.setUint32(p + 22, e.data.length, true);
    v.setUint16(p + 26, e.name.length, true);
    v.setUint16(p + 28, 0, true);
    out.set(e.name, p + 30);
    out.set(e.data, p + 30 + e.name.length);
    p += 30 + e.name.length + e.data.length;
  }

  const cdStart = p;
  entries.forEach((e, i) => {
    v.setUint32(p, 0x02014b50, true);
    v.setUint16(p + 4, 20, true); // version made by
    v.setUint16(p + 6, 20, true); // version needed
    v.setUint16(p + 8, UTF8, true);
    v.setUint16(p + 10, 0, true);
    v.setUint32(p + 12, 0, true);
    v.setUint32(p + 16, e.crc, true);
    v.setUint32(p + 20, e.data.length, true);
    v.setUint32(p + 24, e.data.length, true);
    v.setUint16(p + 28, e.name.length, true);
    // extra, comment, disk, internal attrs = 0; external attrs = 0
    v.setUint32(p + 42, offsets[i], true);
    out.set(e.name, p + 46);
    p += 46 + e.name.length;
  });

  v.setUint32(p, 0x06054b50, true);
  v.setUint16(p + 8, entries.length, true);
  v.setUint16(p + 10, entries.length, true);
  v.setUint32(p + 12, p - cdStart, true);
  v.setUint32(p + 16, cdStart, true);
  return out;
}

/** "Missione - Nome.jpg", without characters that file systems reject, unique within the list. */
export function photoFileNames(items: { mission: string; who: string }[]): string[] {
  // Control characters go too (control whitespace such as a newline becomes a space).
  const clean = (s: string) =>
    s
      .replace(/\p{Cc}/gu, (c) => (/\s/.test(c) ? " " : ""))
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/\.+$/g, "")
      .replace(/\s+/g, " ")
      .trim() || "foto";
  const seen = new Map<string, number>();
  return items.map(({ mission, who }) => {
    const base = `${clean(mission)} - ${clean(who)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? `${base}.jpg` : `${base} (${n}).jpg`;
  });
}
