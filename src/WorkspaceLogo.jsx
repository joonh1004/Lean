import React, { useRef, useState } from "react";
import { decodeArchiveImage } from "./decodeArchiveImage";

export function WorkspaceLogo({ image }) {
  if (image?.startsWith?.("data:image/png;base64,")) {
    return <img className="custom-logo" src={image} alt="" />;
  }
  return <img className="custom-logo" src={import.meta.env.BASE_URL + "lean-l.svg"} alt="" />;
}

async function resizeLogo(file) {
  const image = await decodeArchiveImage(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 144;
    const scale = 144 / Math.max(image.width, image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    canvas.getContext("2d").drawImage(image, (144 - width) / 2, (144 - height) / 2, width, height);
    return canvas.toDataURL("image/png");
  } finally {
    image.close();
  }
}

export function LogoSettings({ store, commit }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function update(file) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const next = { ...store };
      if (file) next.homeLogo = await resizeLogo(file);
      else delete next.homeLogo;
      await commit(next);
    } catch {
      setError("로고를 저장하지 못했어요. 사진과 연결 상태를 확인해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="logo-settings">
      <input hidden ref={input} type="file" accept="image/png,image/jpeg,image/webp"
        onChange={event => {
          const file = event.target.files[0];
          event.target.value = "";
          if (file) update(file);
        }} />
      <button disabled={busy} onClick={() => input.current.click()}>로고 변경</button>
      {store.homeLogo && <button disabled={busy} onClick={() => update(null)}>기본 로고</button>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
