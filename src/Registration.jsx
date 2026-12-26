import {readFigure} from "./QuestionPaper";
import { maxArchivePhotoBytes } from "./decodeArchiveImage";
import { createDraftStore } from "./scanDraftStore";
import React, { useEffect, useRef, useState } from "react";
import QuestionRegistration from "./QuestionRegistration";
import ScanFeedback from "./ScanFeedback";
import ScanQueueBar, { canSaveScan } from "./ScanQueueBar";
import { createScanQueue } from "./scanQueue";
import { photoHash, createScanHistory } from "./scanHistory";

const noLabels = {book_theme:null,book_step:null,problem_number:null};
function empty(subject = "수학", textbook = "") {
  return {
    id: crypto.randomUUID(),
    status: "manual",
    revision: 0,
    draft: {
      subject,
      textbook,
      ...noLabels,
      topic: "",
      purpose: "",
      prompt: "",
      answer: "",
      stars: null,
      photo: null,
    },
  };
}
const locked = (item) => ["waiting", "running", "paused"].includes(item.status);

export default function Registration({
  root,
  active,
  client,
  owner,
  questions,
  ai,
  run,
  busy,
  picture,
  save,
  finish,
  notify,
}) {
  const bookKey = "lean.lastTextbook.v1:" + owner;
  const lastBook = useRef("");
  const [items, render] = useState(() => {
    try { lastBook.current = localStorage.getItem(bookKey) || ""; } catch {}
    return [empty("수학",lastBook.current)];
  });
  const [selected, setSelected] = useState(items[0].id);
  const selectedRef = useRef(selected);
  const batchRef = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const [storageError, setStorageError] = useState("");
  const persist = useRef(null);
  const restore = useRef(null);
  function select(value) {
    selectedRef.current =
      typeof value === "function" ? value(selectedRef.current) : value;
    setSelected(selectedRef.current);
    persist.current?.();
  }
  function setBatch(value) {
    batchRef.current = value;
    showBatch(value);
    persist.current?.();
  }
  const rows = useRef(items);
  const pending = useRef(null);
  const history = useRef(null);
  const picker = useRef(null),
    addPicker = useRef(null);
  const current = items.find((x) => x.id === selected) || items[0];
  const [batch, showBatch] = useState(false);
  const find = (id) => rows.current.find((x) => x.id === id);
  function commit(next) {
    rows.current = next;
    render(next);
    persist.current?.();
  }
  function setBook(value) {
    lastBook.current = value;
    try { localStorage.setItem(bookKey,value.trim()); } catch {}
    const group=current.bookGroup ?? current.id;
    commit(rows.current.map(row=>(row.bookGroup ?? row.id)===group ?
      {...row,draft:{...row.draft,textbook:value}} : row));
  }
  function patch(id, changes) {
    commit(
      rows.current.map((row) => (row.id === id ? { ...row, ...changes } : row)),
    );
  }
  useEffect(() => {
    let live = true;
    const db = createDraftStore(owner);
    let writePending = null;
    let conflict = false;
    // Batch synchronous queue changes into one IndexedDB transaction.
    function checkpoint() {
      if (!live || conflict) return Promise.resolve(false);
      if (writePending) return writePending;
      writePending = Promise.resolve()
        .then(() => {
          writePending = null;
          if (!live) return false;
          const items = rows.current;
          const d = items[0]?.draft;
          const clear =
            items.length === 1 &&
            items[0].status === "manual" &&
            !items[0].job &&
            !d.photo &&
            !d.prompt &&
            !d.answer &&
            !d.stars &&
            !d.topic &&
            !d.purpose &&
            d.subject === "수학";
          return (
            clear
              ? db.clear()
              : db.write({
                  items,
                  selected: selectedRef.current,
                  batch: batchRef.current,
                })
          ).then(() => true);
        })
        .catch((error) => {
          if (!live) return false;
          conflict = error.code === "conflict";
          worker.pause();
          setStorageError(
            conflict
              ? "다른 탭에서 대기열이 변경됐어요. 새로고침해 주세요."
              : "임시 저장 실패. 브라우저 저장 공간을 확인해 주세요.",
          );
          return false;
        });
      return writePending;
    }
    const seen = createScanHistory(client, owner);
    history.current = seen;
    const worker = createScanQueue({
      async process(job, id) {
        const photo = job.file ? await picture(job.file) : job.photo;
        if (!live) return;
        const row = find(id);
        if (job.file)
          patch(id, {
            original: photo,
            draft: { ...row.draft, photo },
            revision: row.revision + 1,
          });
        const hash = await photoHash(photo);
        if (!live) return;
        const sameDraft = rows.current.some(
          (x) => x.id !== id && x.converted && x.draft.photo === photo,
        );
        if (!job.correction) {
          if (await seen.saved(hash))
            return { duplicate: true, archived: true, previous: job.previous };
          if (job.group.has(hash) || sameDraft)
            return { duplicate: true, previous: job.previous };
        }
        if (!live) return;
        if (!job.auto) return { status: "manual" };
        // A reload after dispatch must never bill a second time automatically.
        patch(id, { dispatched: true });
        if (!(await checkpoint()) || !live)
          throw Error("임시 저장 후 다시 시도해 주세요.");
        const result = await ai("scan", {
          subject: row.draft.subject,
          ...(job.correction && { correction: job.correction, previous_prompt: row.draft.prompt }),
        }, [
          photo,
        ]);
        if (!live) return;
        const extractionId = crypto.randomUUID();
        if (!result?.prompt?.trim()) {
          if (job.correction) throw Error("수정 결과를 읽을 수 없어요. 기존 추출본을 유지했어요.");
          return {
            status: "failed",
            extractionId,
            failedPhoto: photo,
            error: "문제를 읽지 못했어요. 영역을 다시 선택해 주세요.",
          };
        }
        const converted = {
          book_theme: result.book_theme || null,
          book_step: result.book_step || null,
          problem_number: result.problem_number || null,
          prompt: result.prompt.trim().split("\n").map(line =>
            line.trim().startsWith("@figure") && !readFigure(line) ? "[그림 확인]" : line
          ).join("\n"),
          topic: result.topic?.trim() || row.draft.topic,
          answer: result.answer || "",
          stars: [1,2,3,4,5].includes(result.stars) ? result.stars : row.draft.stars ?? null,
        };
        if (
          converted.prompt.length > 6000 ||
          converted.topic.length > 100 ||
          converted.answer.length > 1500
        ) {
          if (job.correction) throw Error("수정 결과가 너무 길어요. 기존 추출본을 유지했어요.");
          return {
            status: "failed",
            extractionId,
            error: "한 문항만 선택해 주세요.",
          };
        }
        job.group.add(hash);
        if (result.visual_review === "completed")
          notify("에이전트가 표·그림을 검토했어요.");
        if (result.visual_review === "fallback")
          notify("에이전트 검토를 완료하지 못해 기존 추출 결과를 표시해요.");
        return {
          status: "ready",
          converted,
          extractionId,
          draft: { ...find(id).draft, photo, ...converted },
          revision: find(id).revision + 1,
        };
      },
      update(id, status, value) {
        if (!live) return;
        if (status === "ready") {
          if (value.duplicate) {
            if (value.archived) notify("재추출 인식 · 보관함에 이미 저장된 문항이에요.");
            // Replacing a draft with a duplicate must not discard the original.
            if (value.previous) {
              commit(
                rows.current.map((row) =>
                  row.id === id ? value.previous : row,
                ),
              );
              if (selectedRef.current === id) select(value.previous.id);
            } else discard(id);
            return;
          }
          patch(id, { job: null, dispatched: false, error: "", ...value });
        } else if (status === "failed")
          patch(id, {
            status,
            job: null,
            dispatched: false,
            error: value?.message || "사진 변환 실패",
          });
        else patch(id, { status, error: "" });
      },
    });
    pending.current = worker;
    db.read()
      .then((snapshot) => {
        if (!live) return;
        const legacy = snapshot?.items?.some((row) => row.status === "skipped");
        if (snapshot?.items?.length) {
          const restored = snapshot.items
            .filter(
              (row) =>
                row.status !== "skipped" &&
                !questions.some((q) => q.id === row.id),
            )
            .map((row) => {
              if (row.dispatched)
                return {
                  ...row,
                  job: null,
                  dispatched: false,
                  status: "failed",
                  error:
                    "변환 도중 중단됐어요. 다시 변환하면 비용이 발생할 수 있어요.",
                };
              return row;
            });
          if (restored.length) {
            commit(restored);
            setBatch(snapshot.batch || restored.length > 1);
            select(
              restored.some((x) => x.id === snapshot.selected)
                ? snapshot.selected
                : restored[0].id,
            );
            restore.current = restored;
          }
        }
        persist.current = checkpoint;
        if (legacy) checkpoint();
        setLoaded(true);
      })
      .catch(() => {
        if (live)
          setStorageError(
            "대기열을 불러오지 못했어요. 브라우저 저장 설정을 확인해 주세요.",
          );
      });
    return () => {
      live = false;
      worker.dispose();
      persist.current = null;
      restore.current = null;
      db.close();
    };
  }, [client, owner]);

  useEffect(() => {
    if (!active || !loaded || !restore.current) return;
    const restored = restore.current;
    restore.current = null;
    if (restored.some((x) => x.status === "paused")) pending.current.pause();
    for (const row of restored)
      if (row.job) pending.current.add(row.id, row.job);
  }, [active, loaded]);

  function enqueue(id, job) {
    patch(id, { job });
    pending.current.add(id, job);
  }
  function correctExtraction(extractionId, types) {
    const row = rows.current.find((item) => item.extractionId === extractionId);
    if (!row?.draft.photo || locked(row)) return;
    enqueue(row.id, {
      photo: row.draft.photo,
      auto: true,
      group: new Set(),
      correction: [...types],
    });
  }
  function receive(files, replace = false) {
    if (!files.length || busy) return;
    notify("");
    const list = rows.current;
    const first = list[0];
    const single = list.length === 1;
    const pristine =
      single &&
      !first.draft.photo &&
      !first.draft.prompt &&
      !locked(first) &&
      first.status === "manual";
    const replacing = replace && files.length === 1 && !locked(current);
    const useFirst = pristine || replacing;
    const many = files.length > 1 || !useFirst;
    if (!list.some(locked)) history.current.refresh();
    const group = list.find((x) => x.job)?.job.group ?? new Set();
    if (many) {
      setBatch(true);
      // Promote the previous single paste even when its JPEG is still being prepared.
      if (single && !useFirst && !first.draft.prompt && !first.error) {
        if (first.job) first.job.auto = true;
        else if (first.status === "manual" && first.draft.photo)
          enqueue(first.id, { photo: first.draft.photo, auto: true, group });
      }
    }
    const bookGroup=useFirst ? (current.bookGroup ?? current.id) : crypto.randomUUID();
    const added = files.map((file, index) => {
      const row = empty(current.draft.subject, useFirst ? current.draft.textbook ?? lastBook.current : lastBook.current);
      if (!index && useFirst) {
        row.draft = { ...current.draft, ...noLabels, photo: null, stars: current.draft.photo ? null : current.draft.stars };
        if (current.converted)
          for (const k of ["topic", "prompt", "answer"])
            if (row.draft[k] === current.converted[k]) row.draft[k] = "";
      }
      return { ...row, bookGroup, name: file.name };
    });
    const next = useFirst
      ? rows.current.flatMap((x) => (x.id === current.id ? added : x))
      : [...rows.current, ...added];
    commit(next);
    if (useFirst) select(added[0].id);
    added.forEach((row, i) =>
      enqueue(row.id, {
        file: files[i],
        auto: many,
        group,
        previous:
          i === 0 &&
          useFirst &&
          (replacing ||
            current.draft.purpose ||
            current.draft.topic ||
            current.draft.answer ||
            current.draft.subject !== "수학")
            ? current
            : null,
      }),
    );
  }

  useEffect(() => {
    if (!active || busy || !loaded || storageError) return;
    const doc = root.ownerDocument;
    function paste(event) {
      if (
        event.defaultPrevented ||
        !doc.defaultView.frameElement?.getClientRects().length ||
        document.querySelector("dialog[open]")
      )
        return;
      if (
        event.currentTarget === document &&
        event.target.closest?.("input,textarea,[contenteditable]")
      )
        return;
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
    doc.addEventListener("paste", paste);
    document.addEventListener("paste", paste);
    return () => {
      doc.removeEventListener("paste", paste);
      document.removeEventListener("paste", paste);
    };
  });

  function remove(id) {
    if (find(id)?.status === "running") return;
    pending.current.remove(id);
    discard(id);
  }
  function discard(id) {
    const index = rows.current.findIndex((x) => x.id === id);
    if (index < 0) return;
    const left = rows.current.filter((x) => x.id !== id);
    if (
      rows.current[index].status === "paused" &&
      !left.some((x) => x.status === "paused")
    )
      pending.current.resume();
    if (!left.length) {
      setBatch(false);
      left.push(empty("수학",lastBook.current));
    }
    if (selectedRef.current === id) select((left[index] ?? left[0]).id);
    commit(left);
  }
  function setPhoto(photo, original = photo) {
    const draft = { ...current.draft, ...(photo ? noLabels : {}), photo, stars: photo ? null : current.draft.stars };
    if (photo && current.converted)
      for (const k of ["topic", "prompt", "answer"])
        if (draft[k] === current.converted[k]) draft[k] = "";
    patch(current.id, {
      draft,
      original,
      converted: null,
      extractionId: null,
      revision: current.revision + 1,
      status: "manual",
      error: "",
    });
  }
  function convert() {
    if (locked(current) || current.converted || !current.draft.photo) return;
    history.current.refresh();
    enqueue(current.id, {
      photo: current.draft.photo,
      auto: true,
      group: new Set(),
    });
  }
  function store(targets) {
    run(async () => {
      let last,
        pngFailures = 0;
      const saved = new Set();
      for (const item of targets) {
        try {
          const result = await save(item.draft, item.id);
          last = result.saved;
          if (result.pngFailed) pngFailures++;
          saved.add(item.id);
          history.current.refresh();
          const remaining = rows.current.filter((x) => x.id !== item.id);
          if (remaining.length) commit(remaining);
        } catch {
          patch(item.id, { error: "저장 실패. 다시 시도해 주세요." });
        }
      }
      const left = rows.current.filter((x) => !saved.has(x.id));
      if (left.length) {
        commit(left);
        select(left.some((x) => x.id === selected) ? selected : left[0].id);
      } else {
        const row = empty("수학",lastBook.current);
        commit([row]);
        select(row.id);
        setBatch(false);
        pending.current.resume();
        if (last) finish(last);
      }
      if (pngFailures)
        notify("보관함 저장 완료 · PNG 저장 실패 " + pngFailures + "건");
    });
  }
  const changed = (draft) =>
    patch(current.id, {
      draft,
      ...(draft.prompt !== current.draft.prompt
        ? { status: "ready", error: "" }
        : {}),
    });
  const input = (ref, replace) => (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      multiple
      aria-label={replace ? "문제 사진" : "사진 추가"}
      onChange={(e) => {
        const files = Array.from(e.target.files);
        e.target.value = "";
        receive(files, replace);
      }}
    />
  );
  if (!loaded)
    return active && storageError ? <p role="alert">{storageError}</p> : null;
  return (
    <section hidden={!active}>
      {storageError && <p role="alert">{storageError}</p>}
      <div hidden>
        {input(picker, true)}
        {input(addPicker, false)}
      </div>
      {batch && (
        <ScanQueueBar
          items={items}
          selected={current.id}
          onSelect={select}
          onRemove={remove}
          onAdd={() => addPicker.current.click()}
          busy={busy}
          onStop={() => pending.current.pause()}
          onResume={() => pending.current.resume()}
          onSaveAll={() => store(items.filter(canSaveScan))}
        />
      )}
      <label className="book-field">교재명
        <input maxLength={100} list="lean-textbooks" value={current.draft.textbook ?? ""}
          onChange={event=>setBook(event.target.value)}/>
      </label>
      <datalist id="lean-textbooks">
        {[...new Set(questions.map(q=>q.textbook).filter(Boolean))].map(book=><option key={book} value={book}/>)}
      </datalist>
      {current.error && <p role="status">{current.error}</p>}
      {locked(current) ? (
        <div className="card">
          <p aria-live="polite">
            {current.status === "running"
              ? "처리 중…"
              : current.status === "paused"
                ? "대기 중지"
                : "대기 중"}
          </p>
          {current.draft.photo && (
            <img alt="처리할 문제" src={current.draft.photo} />
          )}
        </div>
      ) : (
        <QuestionRegistration
          key={current.id + ":" + current.revision}
          questions={questions}
          input={picker}
          blocked={
            !!current.converted || current.draft.photo === current.failedPhoto
          }
          draft={current.draft}
          change={changed}
          original={current.original}
          setPhoto={setPhoto}
          convert={() => convert()}
          save={() => store([current])}
        />
      )}
      <ScanFeedback
        client={client}
        owner={owner}
        extractionId={locked(current) ? null : current.extractionId}
        onCorrection={correctExtraction}
        run={run}
      />
    </section>
  );
}
