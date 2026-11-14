export function fitWithin(
  width: number,
  height: number,
  maxSide: number,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width, height };
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** The largest centered square inside a width x height image. */
export function centerSquare(
  width: number,
  height: number,
): { sx: number; sy: number; side: number } {
  const side = Math.min(width, height);
  return {
    sx: Math.floor((width - side) / 2),
    sy: Math.floor((height - side) / 2),
    side,
  };
}

async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("unsupported_image");
  }
}

async function encode(
  width: number,
  height: number,
  quality: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("unsupported_image");
  draw(ctx);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", quality),
  );
  if (!blob) throw new Error("unsupported_image");
  return blob;
}

// Browser only: decodes the file, downsizes it and re-encodes as JPEG.
export async function compressImage(file: File, maxSide = 1600, quality = 0.8): Promise<Blob> {
  const bitmap = await decode(file);
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide);
    return await encode(width, height, quality, (ctx) => ctx.drawImage(bitmap, 0, 0, width, height));
  } finally {
    bitmap.close();
  }
}

// Browser only: center-crops a square, scales it to 512 x 512 and re-encodes as JPEG.
export async function compressAvatar(file: File, size = 512, quality = 0.85): Promise<Blob> {
  const bitmap = await decode(file);
  try {
    const { sx, sy, side } = centerSquare(bitmap.width, bitmap.height);
    return await encode(size, size, quality, (ctx) =>
      ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size),
    );
  } finally {
    bitmap.close();
  }
}
