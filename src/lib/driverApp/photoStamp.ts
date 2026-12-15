// Burns the time and the phone's position into a photo, so the evidence travels with the picture itself.

/** Returns the photo with the text on a dark band in its bottom-left corner; the original if the phone can't draw it. */
export async function stampPhoto(blob: Blob, text: string): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width; canvas.height = bmp.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return blob;
    ctx.drawImage(bmp, 0, 0);
    const size = Math.max(14, Math.round(bmp.width * 0.032));
    const pad = Math.round(size * 0.6);
    ctx.font = `600 ${size}px sans-serif`;
    let line = text;
    while (line.length > 8 && ctx.measureText(line).width > bmp.width - pad * 4) line = line.slice(0, -2);
    const w = ctx.measureText(line).width + pad * 2, h = size + pad * 2;
    ctx.fillStyle = "rgba(0,0,0,0.72)";
    ctx.fillRect(pad, bmp.height - h - pad, w, h);
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.fillText(line, pad * 2, bmp.height - pad - h / 2);
    const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return out ?? blob;
  } catch {
    return blob;
  }
}
