import React, { useEffect, useRef, useState } from "react";

async function makeFile(prompt, number) {
  const { reviewImageFile } = await import("./exportArchiveImage.jsx");
  return reviewImageFile(prompt, number);
}

export default function ReviewImageButton({ prompt, number, notify }) {
  const [file, setFile] = useState(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState("");
  const dialog = useRef(null);
  const touch = navigator.maxTouchPoints > 0;

  // WebKit needs the file ready while the tap still grants user activation.
  useEffect(() => {
    if (!touch) return;
    let active = true;
    makeFile(prompt, number).then(
      image => { if (active) setFile(image); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [prompt, number, touch]);

  useEffect(() => {
    if (!preview) return;
    dialog.current.showModal();
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  async function save() {
    setSaving(true);
    notify("");
    try {
      const image = file || await makeFile(prompt, number);
      if (touch) {
        try {
          const data = { files: [image] };
          if (navigator.share && navigator.canShare?.(data)) {
            await navigator.share(data);
            return;
          }
        } catch (error) {
          if (error.name === "AbortError") return;
        }
        setPreview(URL.createObjectURL(image));
        return;
      }
      const link = document.createElement("a");
      link.download = image.name;
      link.href = URL.createObjectURL(image);
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (error) {
      notify(error.message || "문항 사진을 만들 수 없어요.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" className="review-save" disabled={saving || (touch && !file && !failed)}
        onClick={save}>저장</button>
      <dialog ref={dialog} className="review-image" onClose={() => setPreview("")}>
        <div className="review-heading">
          <p>사진을 길게 눌러 사진 앱에 저장하세요.</p>
          <button onClick={() => dialog.current.close()}>닫기</button>
        </div>
        {preview && <img src={preview} alt="복습 문항" />}
      </dialog>
    </>
  );
}
