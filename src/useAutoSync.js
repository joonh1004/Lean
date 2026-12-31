import { useEffect, useState } from "react";
import {
  captureLocal,
  localGuard,
  importLocal,
  withUnchangedLocal,
  registry,
} from "./syncLocal.js";
import {
  createSyncRemote,
  decodeSnapshot,
  digest,
  encodeSnapshot,
  syncStatus,
} from "./syncProtocol.js";
import { loginStorage } from "./Login.jsx";
import {baseline, mergeSnapshots} from "./syncMerge.js";

export function useAutoSync({
  config,
  client,
  dialog,
  working,
  user,
  setUser,
  setComparison,
  problemSave,
  readBase,
  remember,
}) {
  const [state, status] = useState("");
  const owner = user?.id;
  const [opened, setOpened] = useState(null);

  useEffect(() => {
    if (!config) return;
    let closed = false,
      subscription;
    import("@supabase/supabase-js")
      .then(({ createClient }) => {
        if (closed) return;
        client.current ||= createClient(config.url, config.key, {
          auth: {
            storageKey: "sb-" + new URL(config.url).hostname.split(".")[0] + "-auth-token",
            persistSession: true,
            storage: loginStorage,
            detectSessionInUrl: false,
            autoRefreshToken: true,
          },
          db: { timeout: 30000 },
        });
        subscription = client.current.auth.onAuthStateChange(
          (event, session) => {
            if (closed) return;
            if (event !== "TOKEN_REFRESHED") setComparison(null);
            if (event === "SIGNED_OUT") {
              setUser(null);
              return;
            }
            // A sign-in broadcast from a different tab is not proof of a local session.
            if (session) {
              const stored = loginStorage.getItem("sb-" + new URL(config.url).hostname.split(".")[0] + "-auth-token");
              if (!stored || JSON.parse(stored).user?.id !== session.user.id) return;
            }
            setUser(session?.user ?? null);
          },
        ).data.subscription;
      })
      .catch(() => status("연결 오류"));
    return () => {
      closed = true;
      subscription?.unsubscribe();
    };
  }, [config, client, setUser, setComparison]);

  useEffect(() => {
    if (!owner) {
      setOpened(null);
      status("");
      return;
    }
    const supabase = client.current;
    const api = createSyncRemote(supabase);
    const cacheKey = config.url + "/" + owner;
    // Explicitly opened backups stay isolated until the user chooses a copy.
    if (registry().restored) {
      setOpened(owner);
      status("로컬 백업");
      return;
    }
    let stopped = false,
      running = false,
      timer,
      last = "",
      checking = 0,
      retry = 0;
    const paused = () =>
      stopped ||
      working.current ||
      dialog.current?.open ||
      document.hidden ||
      problemSave.isPending();
    function editing() {
      return (
        paused() ||
        problemSave.failedDraft.current ||
        document.querySelector(
          'dialog[open], [role="dialog"], .pb-edit, [contenteditable="true"]',
        ) ||
        [
          ...document.querySelectorAll('textarea, input:not([type="hidden"])'),
        ].some(
          (el) =>
            !el.closest(".sync-panel") &&
            (el.value ||
              (el === document.activeElement && el.id !== "quote-input")),
        )
      );
    }
    async function verify() {
      const { data, error } = await supabase.auth.getSession();
      if (error || data.session?.user.id !== owner || paused()) throw Error();
    }
    async function sync() {
      if (paused() || running || Date.now() < retry) return;
      running = true;
      try {
        const guard = await localGuard();
        const stamp = JSON.stringify(guard);
        const base = readBase(owner);
        if (stamp === last && base) {
          if (Date.now() < checking) return;
          const { data, error } = await supabase
            .from("lean_sync_workspace")
            .select("revision")
            .eq("owner_id", owner)
            .single();
          if (error) throw Error();
          if (data.revision === base.revision) {
            checking = Date.now() + 15000;
            status("동기화 완료");
            return;
          }
        }
        if (paused()) return;
        status("동기화 중");
        const payload = await encodeSnapshot(await captureLocal(guard));
        const hash = await digest(payload);
        const cloud = await api.read(owner);
        await verify();
        const remoteHash = await digest(cloud.payload);
        const mode = syncStatus(
          base,
          { revision: cloud.revision, payload: remoteHash },
          hash,
        );
        if (mode === "empty" && base) {
          // A previously populated server was reset. Open the verified device
          // copy, but do not silently republish data that may have been deleted.
          if (base.revision > 0 && /^[a-f0-9]{64}$/.test(base.payload)) setOpened(owner);
          retry = Date.now() + 60000;
          status("충돌 · 비교 필요");
          return;
        }
        if (mode === "cloud" || mode === "conflict") {
          if (editing()) {
            retry = Date.now() + 10000;
            status("편집 종료 후 반영");
            return;
          }
          let incoming = cloud.payload;
          let revision = cloud.revision;
          if (mode === "conflict" && base && base.revision < revision) {
            let common = await baseline(cacheKey).catch(() => null);
            if (!common || await digest(common) !== base.payload) {
              // Older clients only stored a hash. Try the server's previous revision.
              common = await api.previous(owner, revision).catch(() => null);
            }
            if (common && await digest(common) === base.payload) {
              incoming = mergeSnapshots(common, payload, cloud.payload);
            }
          }
          const incomingHash = await digest(incoming);
          await verify();
          if (editing()) return;
          await importLocal(decodeSnapshot(incoming), guard, {
            async verifyRemote() {
              const current = await api.read(owner);
              await verify();
              if (
                editing() ||
                current.revision !== cloud.revision ||
                current.payload !== cloud.payload
              )
                throw Error();
              // Stage and validate the new device copy before publishing a merge.
              if (incoming !== cloud.payload) {
                revision = await api.write(owner, cloud.revision, incoming);
                if (revision !== cloud.revision + 1) throw Error();
                const saved = await api.read(owner);
                await verify();
                if (editing() || saved.revision !== revision || saved.payload !== incoming) throw Error();
              }
            },
            afterActivate: (id) => remember(owner, id, revision, incomingHash),
          });
          await baseline(cacheKey, incoming).catch(() => {});
          location.reload();
          return;
        }
        await withUnchangedLocal(guard, async () => {
          await verify();
          let revision = cloud.revision;
          if (mode !== "same") {
            revision = await api.write(owner, cloud.revision, payload);
            if (revision !== cloud.revision + 1) throw Error();
            const saved = await api.read(owner);
            if (saved.revision !== revision || saved.payload !== payload)
              throw Error();
          }
          remember(owner, registry().id, revision, hash);
          if (readBase(owner)?.payload !== hash) throw Error();
        });
        if (stopped) return;
        setOpened(owner);
        void baseline(cacheKey, payload).catch(() => {});
        last = stamp;
        checking = Date.now() + 15000;
        status("동기화 완료");
      } catch {
        if (!stopped) {
          status("동기화 재시도");
          checking = 0;
          retry = Date.now() + 15000;
        }
      } finally {
        running = false;
      }
    }
    function resume() {
      retry = 0;
      checking = 0;
      void sync();
    }
    timer = setInterval(sync, 3000);
    const panel = dialog.current;
    panel?.addEventListener("close", resume);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    void sync();
    return () => {
      stopped = true;
      clearInterval(timer);
      panel?.removeEventListener("close", resume);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [owner, client, dialog, working, problemSave.failedDraft]);
  return {auto:state, ready:!!owner && opened === owner};
}
