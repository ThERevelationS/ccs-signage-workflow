// Small picture helpers shared by uploads, downloads and the markup editor.
export const loadImage = (url) => new Promise((resolve, reject) => {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error("This picture could not be opened."));
  image.src = url;
});

export const sizeOf = (source) => [
  source.naturalWidth || source.videoWidth || source.width,
  source.naturalHeight || source.videoHeight || source.height,
];

export const toJpeg = (canvas, quality = 0.88) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => {
    if (blob) resolve({ blob, width: canvas.width, height: canvas.height, ext: "jpg" });
    else reject(new Error("This picture is too large for this device to process."));
  }, "image/jpeg", quality);
});

export function newCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  return { canvas, context };
}

export function shrink(source, longest, quality) {
  const [width, height] = sizeOf(source);
  const scale = Math.min(1, longest / Math.max(width, height));
  const { canvas, context } = newCanvas(width * scale, height * scale);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return toJpeg(canvas, quality);
}

export function saveToDevice(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}