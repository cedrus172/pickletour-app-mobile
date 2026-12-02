// utils/tournamentKey.ts — Link giải theo MÃ GIẢI.
// Web dùng pickletour.vn/tournament/<mã giải>/… thay cho id 24 ký tự (id vẫn chạy, làm dự phòng). Khi link đó mở
// bằng app thì tham số `id` của màn hình là MÃ → các màn /tournament/[id]/… được bọc bằng withTournamentKey
// (components/tournaments/withTournamentKey.tsx) để đổi mã thành id trước khi vào màn.
// Tệp này nhớ cặp id ↔ "khoá link" (mã giải nếu dùng được làm link, không thì id); máy chủ quyết định mã nào dùng được.
import { useEffect, useSyncExternalStore } from "react";
import { BASE_URL } from "@/slices/apiSlice";

const HEX_RE = /^[0-9a-f]{24}$/i;
const KEY_RE = /^[A-Za-z0-9._~-]{2,40}$/;
const API_BASE = String(BASE_URL || "").replace(/\/+$/, "");
const BULK_TTL_MS = 5 * 60 * 1000;
const WEB_ORIGIN = "https://pickletour.vn";

export type TournamentKeyEntry = { kind: "tournament" | "group" | "none"; id: string; key: string; soft?: boolean };

const entries = new Map<string, TournamentKeyEntry>();
const pending = new Map<string, Promise<TournamentKeyEntry>>();
const listeners = new Set<() => void>();
let version = 0;
let bulkAt = 0;
let bulkPromise: Promise<void> | null = null;

export const isTournamentId = (v: unknown) => HEX_RE.test(String(v || ""));
const norm = (k: unknown) => {
  const s = String(k || "").trim();
  return HEX_RE.test(s) ? s.toLowerCase() : s.toUpperCase();
};
const notify = () => {
  version += 1;
  listeners.forEach((fn) => fn());
};
const NONE: TournamentKeyEntry = { kind: "none", id: "", key: "" };

function put(id: string, key?: string) {
  const sid = String(id || "").toLowerCase();
  const k = String(key || "").trim() || sid;
  const cur = entries.get(sid);
  if (cur?.kind === "tournament" && cur.key === k) return false;
  const entry: TournamentKeyEntry = { kind: "tournament", id: sid, key: k };
  entries.set(sid, entry);
  if (!HEX_RE.test(k)) entries.set(norm(k), entry);
  return true;
}

/** Nạp bảng id → mã giải của mọi giải (một yêu cầu, dùng chung). Lỗi mạng thì bỏ qua, lần sau thử lại. */
export function loadTournamentKeys(): Promise<void> {
  if (Date.now() - bulkAt < BULK_TTL_MS) return Promise.resolve();
  if (bulkPromise) return bulkPromise;
  bulkPromise = fetch(`${API_BASE}/api/tournaments/url-keys`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((d: any) => {
      let changed = false;
      for (const [id, key] of Object.entries(d?.keys || {})) {
        if (HEX_RE.test(id) && put(id, String(key))) changed = true;
      }
      bulkAt = Date.now();
      if (changed) notify();
    })
    .catch(() => {})
    .finally(() => {
      bulkPromise = null;
    });
  return bulkPromise;
}

/** Tra một khoá trên link (id / mã giải / mã nhóm). Luôn trả về một entry, không ném lỗi. */
export async function resolveTournamentKey(k: unknown): Promise<TournamentKeyEntry> {
  const raw = String(k || "").trim();
  if (!KEY_RE.test(raw)) return NONE;
  const nk = norm(raw);
  if (entries.has(nk)) return entries.get(nk)!;
  await loadTournamentKeys();
  if (entries.has(nk)) return entries.get(nk)!;
  if (HEX_RE.test(raw) && bulkAt) {
    put(raw, raw);
    return entries.get(nk)!;
  }
  if (pending.has(nk)) return pending.get(nk)!;
  const run = fetch(`${API_BASE}/api/tournaments/url-key/${encodeURIComponent(raw)}`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((d: any) => {
      if (d?.kind === "tournament" && HEX_RE.test(d._id)) {
        put(d._id, d.key);
        // Mã trùng ở nhiều giải: mã vẫn mở được giải mới nhất nhưng link chuẩn của giải đó là id.
        if (!entries.has(nk)) entries.set(nk, entries.get(norm(d._id))!);
      } else {
        entries.set(nk, { ...NONE, kind: d?.kind === "group" ? "group" : "none" });
      }
      notify();
      return entries.get(nk)!;
    })
    .catch(() => {
      // Lỗi mạng / máy chủ cũ chưa có API: nhớ tạm 15 giây, coi như không phải mã giải (màn hình tự xử lý như trước).
      const entry: TournamentKeyEntry = HEX_RE.test(raw) ? { kind: "tournament", id: raw.toLowerCase(), key: raw, soft: true } : { ...NONE, soft: true };
      entries.set(nk, entry);
      setTimeout(() => entries.get(nk) === entry && entries.delete(nk), 15000);
      notify();
      return entry;
    })
    .finally(() => pending.delete(nk));
  pending.set(nk, run);
  return run;
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** Entry của một khoá (undefined khi đang tra; khoá rỗng → undefined và không tra). */
export function useTournamentKeyEntry(k: string): TournamentKeyEntry | undefined {
  const raw = String(k || "").trim();
  useSyncExternalStore(subscribe, () => version);
  const entry = raw ? entries.get(norm(raw)) : undefined;
  useEffect(() => {
    if (raw && !entry) resolveTournamentKey(raw);
  }, [raw, entry]);
  return entry;
}

/** Khoá link của giải theo id (đồng bộ): mã giải nếu đã biết, không thì id. */
export function tournamentUrlKey(id: unknown): string {
  const sid = String(id ?? "");
  const e = entries.get(norm(sid));
  return e?.kind === "tournament" && e.key ? e.key : sid;
}

/** Link web của giải để chia sẻ: tournamentWebUrl(id, "/bracket") → https://pickletour.vn/tournament/MGLV1/bracket */
export function tournamentWebUrl(id: unknown, sub = ""): string {
  return `${WEB_ORIGIN}/tournament/${encodeURIComponent(tournamentUrlKey(id))}${sub}`;
}
