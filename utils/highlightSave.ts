// utils/highlightSave.ts — tải đoạn highlight về máy rồi lưu vào thư viện ảnh (hoặc mở bảng chia sẻ).
import { Alert } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";

// Lưu thẳng album cần module native expo-media-library; bản app cũ chưa có → dùng bảng chia sẻ (có "Lưu video").
let MediaLibrary: any = null;
try {
  MediaLibrary = require("expo-media-library");
} catch {
  /* bản chưa build native */
}

async function download(url: string, name: string, onPct?: (p: number) => void) {
  const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!dir) throw new Error("Không có bộ nhớ tạm để tải video.");
  const safe = (name || "highlight.mp4").replace(/[^\w.\-]+/g, "_");
  const task = FileSystem.createDownloadResumable(url, `${dir}${safe}`, {}, (p) => {
    if (p.totalBytesExpectedToWrite > 0) onPct?.(Math.min(100, Math.round((p.totalBytesWritten / p.totalBytesExpectedToWrite) * 100)));
  });
  const dl = await task.downloadAsync();
  if (!dl || dl.status < 200 || dl.status >= 300) throw new Error("Không tải được video (có thể đã hết hạn 24 giờ).");
  return dl.uri;
}

/** mode "save": lưu vào thư viện ảnh (không được thì mở bảng chia sẻ); "share": mở bảng chia sẻ. */
export async function saveHighlight(url: string, name: string, mode: "save" | "share", onPct?: (p: number) => void) {
  try {
    const uri = await download(url, name, onPct);
    if (mode === "save" && MediaLibrary?.saveToLibraryAsync) {
      try {
        const perm = MediaLibrary.requestPermissionsAsync ? await MediaLibrary.requestPermissionsAsync(true) : { granted: true };
        if (!perm?.granted) {
          Alert.alert("Cần quyền", "Cho phép truy cập Ảnh để lưu video vào máy.");
          return;
        }
        await MediaLibrary.saveToLibraryAsync(uri);
        Alert.alert("Đã lưu", "Highlight đã lưu vào thư viện ảnh.");
        return;
      } catch {
        /* native không khả dụng → mở bảng chia sẻ */
      }
    }
    if (await Sharing.isAvailableAsync()) {
      // Không chờ shareAsync (iOS có thể không trả về sau khi lưu).
      Sharing.shareAsync(uri, { mimeType: "video/mp4", UTI: "public.mpeg-4", dialogTitle: "Lưu / chia sẻ highlight" }).catch(() => {});
    } else {
      Alert.alert("Đã tải", "Video đã tải về máy.");
    }
  } catch (e: any) {
    Alert.alert("Lỗi tải video", e?.message || "Không tải được video.");
  }
}
