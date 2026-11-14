import { crc32 as nodeCrc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildZip, crc32, photoFileNames } from "@/lib/zip";

const enc = new TextEncoder();

describe("crc32", () => {
  it("matches the standard check value", () => {
    expect(crc32(enc.encode("123456789"))).toBe(0xcbf43926);
  });
  it("matches node's implementation on random bytes", () => {
    const data = new Uint8Array(1000).map((_, i) => (i * 37 + 11) % 256);
    expect(crc32(data)).toBe(nodeCrc32(data));
  });
});

describe("buildZip", () => {
  it("writes local headers, central directory and end record for each file", () => {
    const files = [
      { name: "a.jpg", data: enc.encode("hello") },
      { name: "cartella è/b.jpg", data: enc.encode("world!!") },
    ];
    const zip = buildZip(files);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    // first local file header
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint16(8, true)).toBe(0); // stored, no compression
    expect(view.getUint32(14, true)).toBe(nodeCrc32(files[0].data));
    expect(view.getUint32(18, true)).toBe(5);
    // end of central directory: last 22 bytes
    const end = zip.byteLength - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2); // total entries
    const cdOffset = view.getUint32(end + 16, true);
    expect(view.getUint32(cdOffset, true)).toBe(0x02014b50);
    // utf-8 flag set and name stored as utf-8
    expect(view.getUint16(6, true) & 0x0800).toBe(0x0800);
    expect(new TextDecoder().decode(zip)).toContain("cartella è/b.jpg");
  });
  it("an empty archive is just the end record", () => {
    expect(buildZip([]).byteLength).toBe(22);
  });
});

describe("photoFileNames", () => {
  it("builds readable, safe and unique names", () => {
    expect(
      photoFileNames([
        { mission: "Selfie con il festeggiato", who: "Marco R." },
        { mission: "Selfie con il festeggiato", who: "Marco R." },
        { mission: "Foto/di gruppo: buffa?", who: "Squadra 1" },
      ]),
    ).toEqual([
      "Selfie con il festeggiato - Marco R.jpg",
      "Selfie con il festeggiato - Marco R (2).jpg",
      "Foto di gruppo buffa - Squadra 1.jpg",
    ]);
  });
  it("strips control characters", () => {
    expect(photoFileNames([{ mission: "Foto\u0000\u0007 buffa\ndi\tgruppo", who: "Ma\u001frco\u007f" }])).toEqual([
      "Foto buffa di gruppo - Marco.jpg",
    ]);
  });
});
