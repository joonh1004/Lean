// Both paths return a drawable with width, height and close().
export const maxArchivePhotoBytes = 15_000_000;

export async function decodeArchiveImage(file) {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      // The browser's image element may support additional photo encodings.
    }
  }
  const img = document.createElement("img");
  const url = URL.createObjectURL(file);
  try {
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    if (!img.naturalWidth || !img.naturalHeight) throw new Error();
    img.close = () => img.removeAttribute("src");
    return img;
  } catch {
    throw new Error("사진을 읽을 수 없어요. JPEG 또는 PNG로 변환해 다시 선택해 주세요.");
  } finally {
    img.onload = img.onerror = null;
    URL.revokeObjectURL(url);
  }
}
