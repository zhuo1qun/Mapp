export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('无法读取图片'));
    image.src = src;
  });
}

export async function measureImage(src: string) {
  const image = await loadImage(src).catch(() => null);
  if (!image) return null;
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  return width && height ? { width, height } : null;
}

export async function rotateImageLeft(source: string) {
  const image = await loadImage(source);
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  const canvas = document.createElement('canvas');
  canvas.width = sourceHeight;
  canvas.height = sourceWidth;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  context.translate(0, sourceWidth);
  context.rotate(-Math.PI / 2);
  context.drawImage(image, 0, 0, sourceWidth, sourceHeight);
  const dataUrl = canvas.toDataURL('image/png');
  return { dataUrl, width: canvas.width, height: canvas.height };
}

export async function readClipboardImage(): Promise<Blob> {
  if (!navigator.clipboard?.read) throw new Error('当前浏览器不支持直接读取图片剪贴板，请选择本地图片');
  for (const item of await navigator.clipboard.read()) {
    const type = item.types.find(value => value.startsWith('image/'));
    if (type) return item.getType(type);
  }
  throw new Error('剪贴板里没有图片，请复制图片后重试');
}

export async function fetchImageBlob(url: string, signal?: AbortSignal) {
  const response = await fetch(url, { mode: 'cors', credentials: 'omit', signal });
  if (!response.ok) throw new Error(`图片下载失败（${response.status}）`);
  const blob = await response.blob();
  if (!blob.type.startsWith('image/')) throw new Error('远程资源不是图片');
  return blob;
}
