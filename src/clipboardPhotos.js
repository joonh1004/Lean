import { maxArchivePhotoBytes } from "./decodeArchiveImage";

export function pastePhotos(event, receive, notify) {
  const data = event.clipboardData;
  const files = Array.from(data?.files || []).filter((f) =>
    f.type.startsWith("image/"),
  );
  const entries = Array.from(data?.items || [])
    .filter((i) => i.kind === "file" && i.type.startsWith("image/"))
    .map((i) => i.getAsFile())
    .filter(Boolean);
  if (entries.length > files.length)
    files.splice(0, files.length, ...entries);
  if (files.length) {
    event.preventDefault();
    receive(files);
    return;
  }

  const pasted = data?.getData("text/plain").trim();
  const image = pasted?.match(/^data:image\/(jpeg|png|webp|gif|bmp|avif|heic|heif|tiff);base64,/i);
  if (!image) return;
  event.preventDefault();

  const base64 = pasted.slice(image[0].length).replace(/[\r\n]/g, "");
  if (base64.length > (maxArchivePhotoBytes / 3) * 4) {
    notify("15MB 이하의 사진을 선택해 주세요.");
    return;
  }

  let decoded;
  try {
    decoded = atob(base64);
    if (!decoded.length) throw new Error("Empty image");
  } catch {
    notify("복사된 사진을 읽을 수 없어요. 원본 사진을 다시 복사하거나 첨부해 주세요.");
    return;
  }
  const format = image[1].toLowerCase();
  const bytes = Uint8Array.from(decoded, (char) => char.charCodeAt(0));
  receive([new File([bytes], `붙여넣은 사진.${format === "jpeg" ? "jpg" : format}`, {
    type: `image/${format}`,
  })]);
}
