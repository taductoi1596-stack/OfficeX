// Shared safe image helper: resizes local image files to compact base64 data URLs

export const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function isSafeImageDataUrl(url: string | undefined | null): boolean {
  if (!url || typeof url !== 'string') return false;
  return SAFE_IMAGE_DATA_URL_RE.test(url.trim());
}

export async function readAndResizeImageFile(file: File, maxWidth = 1024, quality = 0.82): Promise<string> {
  if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
    throw new Error('Chỉ hỗ trợ ảnh PNG, JPG, WebP hoặc GIF (không hỗ trợ SVG).');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Ảnh quá lớn (tối đa 12 MB).');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không đọc được tệp ảnh.'));
    reader.readAsDataURL(file);
  });

  // Keep small GIFs as-is to preserve potential animation
  if (file.type === 'image/gif' && file.size < 800 * 1024 && isSafeImageDataUrl(rawDataUrl)) {
    return rawDataUrl;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Tệp ảnh không hợp lệ.'));
    el.src = rawDataUrl;
  });

  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể xử lý ảnh trên thiết bị này.');
  ctx.drawImage(img, 0, 0, w, h);

  const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  const resized = canvas.toDataURL(outMime, quality);
  if (!isSafeImageDataUrl(resized)) {
    throw new Error('Định dạng ảnh đầu ra không hợp lệ.');
  }
  return resized;
}
