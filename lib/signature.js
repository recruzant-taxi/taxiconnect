// Signature ki image ko chhota, saaf PNG (transparent background) banata hai.

function trimToInk(canvas, maxW = 420, maxH = 150) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null; // kuch bana hi nahi

  const pad = 4;
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const cw = Math.min(width - sx, maxX - minX + 1 + pad * 2);
  const ch = Math.min(height - sy, maxY - minY + 1 + pad * 2);
  const scale = Math.min(1, maxW / cw, maxH / ch);

  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(cw * scale));
  out.height = Math.max(1, Math.round(ch * scale));
  out.getContext('2d').drawImage(canvas, sx, sy, cw, ch, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

// Haath se bani signature (transparent canvas) ko PNG banao
export function drawnSignatureToPng(canvas) {
  return trimToInk(canvas);
}

// Kaagaz par kiye signature ki photo: safed background hata kar sirf siyahi rakho
export async function photoSignatureToPng(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, w, h);

  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;

  // Kaagaz ki roshni = beech wali (median) brightness
  const hist = new Array(256).fill(0);
  for (let i = 0; i < d.length; i += 4) {
    hist[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])] += 1;
  }
  const half = (w * h) / 2;
  let acc = 0;
  let paper = 255;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v];
    if (acc >= half) {
      paper = Math.max(v, 120);
      break;
    }
  }

  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const dark = (paper - lum) / paper; // 0 = kaagaz, 1 = bilkul kaala
    const alpha = Math.min(1, Math.max(0, (dark - 0.12) / 0.38));
    d[i] = 15;
    d[i + 1] = 23;
    d[i + 2] = 42;
    d[i + 3] = Math.round(alpha * 255);
  }
  ctx.putImageData(img, 0, 0);
  return trimToInk(canvas);
}
