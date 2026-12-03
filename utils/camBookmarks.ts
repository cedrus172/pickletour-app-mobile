// Mốc "pha hay" người xem cắm khi xem cam sân — lưu trên máy theo từng camera (base + channel).
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "camclip_marks_v1";
const KEEP_MS = 7 * 24 * 3600 * 1000;
const MAX_PER_CAMERA = 100;

type Store = Record<string, number[]>;
const camKey = (base: string, channelId: number) => `${String(base).replace(/\/+$/, "")}|${channelId}`;

async function readAll(): Promise<Store> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const j = raw ? JSON.parse(raw) : {};
    return j && typeof j === "object" ? j : {};
  } catch {
    return {};
  }
}

async function writeAll(store: Store) {
  const cutoff = Date.now() - KEEP_MS;
  const clean: Store = {};
  for (const [k, v] of Object.entries(store)) {
    const list = (Array.isArray(v) ? v : []).filter((t) => Number.isFinite(t) && t > cutoff);
    if (list.length) clean[k] = list.sort((a, b) => a - b).slice(-MAX_PER_CAMERA);
  }
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(clean));
  } catch {
    /* bộ nhớ đầy — bỏ qua */
  }
}

export async function getMarks(base: string, channelId: number): Promise<number[]> {
  const all = await readAll();
  const cutoff = Date.now() - KEEP_MS;
  return (all[camKey(base, channelId)] || []).filter((t) => t > cutoff).sort((a, b) => a - b);
}

export async function addMark(base: string, channelId: number, timeMs: number): Promise<number[]> {
  const all = await readAll();
  const k = camKey(base, channelId);
  const list = (all[k] || []).filter((t) => Math.abs(t - timeMs) > 2000); // bấm trùng trong 2 giây = 1 mốc
  all[k] = [...list, Math.round(timeMs)];
  await writeAll(all);
  return getMarks(base, channelId);
}

export async function removeMark(base: string, channelId: number, timeMs: number): Promise<number[]> {
  const all = await readAll();
  const k = camKey(base, channelId);
  all[k] = (all[k] || []).filter((t) => t !== timeMs);
  await writeAll(all);
  return getMarks(base, channelId);
}
