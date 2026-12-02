// components/highlight/HighlightCutModal.tsx
// Cắt highlight: trình phát "chỉ trận này" (pickletour.vn/yt-player.html, nhúng trong WebView) gửi đoạn đã chọn
// { type: "pt-yt-cut", videoId, startSec, endSec, relStart, relEnd } → gửi lên máy chủ, theo dõi hàng đợi,
// xong thì lưu vào máy / chia sẻ. Danh sách đầy đủ ở màn /highlights.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, DeviceEventEmitter, Modal, Pressable, StyleSheet, TouchableOpacity, View } from "react-native";
import { useSelector } from "react-redux";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { Text } from "@/components/ui/i18nText";
import { useThemeTokens, type ThemeTokens } from "@/hooks/useThemeTokens";
import {
  highlightFileUrl,
  useCreateHighlightClipMutation,
  useGetHighlightClipQuery,
} from "@/slices/highlightApiSlice";
import { saveHighlight } from "@/utils/highlightSave";

export type HighlightCutRequest = {
  videoId: string;
  startSec: number;
  endSec: number;
  relStart: number;
  relEnd: number;
  at: number;
};

/** Đọc tin nhắn WebView; trả về yêu cầu cắt nếu đúng loại. */
export function parseHighlightCutMessage(raw: unknown): HighlightCutRequest | null {
  try {
    const d = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!d || d.type !== "pt-yt-cut" || !d.videoId) return null;
    return {
      videoId: String(d.videoId),
      startSec: Number(d.startSec),
      endSec: Number(d.endSec),
      relStart: Number(d.relStart),
      relEnd: Number(d.relEnd),
      at: Date.now(),
    };
  } catch {
    return null;
  }
}

/** Đoạn script chèn vào trang HTML bọc iframe: chuyển yêu cầu cắt từ iframe trình phát ra app. */
export const HIGHLIGHT_RELAY_SCRIPT =
  "<script>window.addEventListener('message',function(e){var d=e&&e.data;if(d&&d.type==='pt-yt-cut'&&window.ReactNativeWebView){window.ReactNativeWebView.postMessage(JSON.stringify(d));}});</script>";

const fmt = (sec: number) => {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

export default function HighlightCutModal({ request, onClose }: { request: HighlightCutRequest | null; onClose: () => void }) {
  const C = useThemeTokens();
  const st = useMemo(() => mkStyles(C), [C]);
  const userInfo = useSelector((s: any) => s.auth?.userInfo || null);
  const [create, { isLoading: creating }] = useCreateHighlightClipMutation();
  const [jobId, setJobId] = useState("");
  const [error, setError] = useState("");
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState<"" | "save" | "share">("");
  const [pct, setPct] = useState(0);
  const [copied, setCopied] = useState(false);
  const sentKey = useRef("");

  const { data } = useGetHighlightClipQuery(jobId, { skip: !jobId, pollingInterval: finished ? 0 : 3000, refetchOnMountOrArgChange: true });
  const item: any = (data as any)?.item || null;
  const done = item?.status === "done";
  const failed = item?.status === "failed";
  useEffect(() => setFinished(done || failed), [done, failed]);

  useEffect(() => {
    if (!request || !userInfo) return;
    const key = `${request.videoId}:${request.startSec}:${request.endSec}:${request.at}`;
    if (sentKey.current === key) return;
    sentKey.current = key;
    setJobId("");
    setError("");
    create({ videoId: request.videoId, startSec: request.startSec, endSec: request.endSec })
      .unwrap()
      .then((r: any) => setJobId(r?.item?._id || ""))
      .catch((e: any) => setError(e?.data?.message || e?.error || "Không gửi được yêu cầu cắt"));
  }, [request, userInfo, create]);

  const close = () => {
    sentKey.current = "";
    setJobId("");
    setError("");
    onClose();
  };
  const doSave = async (mode: "save" | "share") => {
    if (!item?.downloadUrl || busy) return;
    setBusy(mode);
    setPct(0);
    await saveHighlight(highlightFileUrl(item.downloadUrl), item.fileName, mode, setPct);
    setBusy("");
    setPct(0);
  };

  const copyLink = async () => {
    if (!item?.shareUrl) return;
    await Clipboard.setStringAsync(String(item.shareUrl));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const len = request ? request.endSec - request.startSec : 0;
  return (
    <Modal visible={!!request} transparent animationType="fade" onRequestClose={close} supportedOrientations={["portrait", "landscape", "landscape-left", "landscape-right"]}>
      <Pressable style={st.backdrop} onPress={close}>
        <Pressable style={st.card} onPress={() => {}}>
          <View style={st.head}>
            <Ionicons name="cut-outline" size={20} color={C.primary} />
            <Text style={st.title}>Cắt highlight</Text>
            <TouchableOpacity onPress={close} hitSlop={10}>
              <Ionicons name="close" size={22} color={C.sub} />
            </TouchableOpacity>
          </View>
          {request ? (
            <Text style={st.sub}>
              Đoạn {fmt(request.relStart)} → {fmt(request.relEnd)} của trận (dài {fmt(len)}).
            </Text>
          ) : null}

          {!userInfo ? (
            <View style={st.box}>
              <Text style={st.body}>Đăng nhập để cắt và tải highlight.</Text>
              <TouchableOpacity
                style={[st.btn, st.btnMain]}
                onPress={() => {
                  close();
                  DeviceEventEmitter.emit("pt:match-viewer:dismiss"); // bảng trận nằm trên mọi màn → đóng trước
                  router.push("/login" as any);
                }}
              >
                <Text style={st.btnMainText}>Đăng nhập</Text>
              </TouchableOpacity>
            </View>
          ) : error ? (
            <View style={[st.box, st.errBox]}>
              <Text style={st.errText}>{error}</Text>
            </View>
          ) : !item || creating ? (
            <View style={st.center}>
              <ActivityIndicator color={C.primary} />
              <Text style={st.sub}>Đang gửi yêu cầu…</Text>
            </View>
          ) : done ? (
            <View style={{ gap: 10 }}>
              <Text style={st.body}>{item.shareUrl ? "Đã cắt xong · có link chia sẻ dùng lâu dài." : "Đã cắt xong · file được giữ 24 giờ."}</Text>
              {item.shareUrl ? (
                <TouchableOpacity style={st.linkBox} onPress={copyLink} activeOpacity={0.8}>
                  <Ionicons name={copied ? "checkmark-circle" : "link-outline"} size={18} color={C.primary} />
                  <Text style={st.linkUrl} numberOfLines={1}>
                    {String(item.shareUrl).replace(/^https?:\/\//, "")}
                  </Text>
                  <Text style={st.linkCopy}>{copied ? "Đã chép" : "Sao chép link"}</Text>
                </TouchableOpacity>
              ) : null}
              {busy ? <Text style={st.sub}>Đang tải về… {pct ? `${pct}%` : ""}</Text> : null}
              <View style={st.row}>
                <TouchableOpacity style={[st.btn, st.btnMain, { flex: 1 }]} onPress={() => doSave("save")} disabled={!!busy}>
                  {busy === "save" ? <ActivityIndicator color={C.onPrimary} /> : <Text style={st.btnMainText}>Lưu vào máy</Text>}
                </TouchableOpacity>
                <TouchableOpacity style={[st.btn, { flex: 1 }]} onPress={() => doSave("share")} disabled={!!busy}>
                  {busy === "share" ? <ActivityIndicator color={C.text} /> : <Text style={st.btnText}>Chia sẻ</Text>}
                </TouchableOpacity>
              </View>
            </View>
          ) : failed ? (
            <View style={[st.box, st.errBox]}>
              <Text style={st.errText}>{item.error || "Không cắt được đoạn này, thử lại sau."}</Text>
            </View>
          ) : (
            <View style={st.center}>
              <ActivityIndicator color={C.primary} />
              <Text style={st.body}>
                {item.status === "processing"
                  ? "Đang cắt, ghép logo và lưu lên kho… thường mất khoảng bằng độ dài đoạn cắt."
                  : item.queuePosition > 1
                    ? `Đang chờ cắt (thứ ${item.queuePosition} trong hàng đợi)…`
                    : "Sắp tới lượt cắt…"}
              </Text>
              <Text style={st.hint}>Bạn có thể đóng; khi xong sẽ có thông báo và file nằm ở “Highlight của tôi”.</Text>
            </View>
          )}

          {userInfo ? (
            <TouchableOpacity
              onPress={() => {
                close();
                DeviceEventEmitter.emit("pt:match-viewer:dismiss"); // bảng trận nằm trên mọi màn → đóng trước
                router.push("/highlights" as any);
              }}
              style={st.link}
            >
              <Text style={st.linkText}>Highlight của tôi ›</Text>
            </TouchableOpacity>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const mkStyles = (C: ThemeTokens) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: C.overlay, alignItems: "center", justifyContent: "center", padding: 20 },
    card: { width: "100%", maxWidth: 420, backgroundColor: C.card, borderRadius: 18, borderWidth: 1, borderColor: C.border, padding: 16, gap: 10 },
    head: { flexDirection: "row", alignItems: "center", gap: 8 },
    title: { flex: 1, fontSize: 17, fontWeight: "800", color: C.text },
    sub: { fontSize: 13, color: C.sub },
    body: { fontSize: 14, color: C.text, textAlign: "center" },
    hint: { fontSize: 12, color: C.muted, textAlign: "center" },
    center: { alignItems: "center", gap: 8, paddingVertical: 8 },
    box: { gap: 10, padding: 12, borderRadius: 12, backgroundColor: C.field },
    errBox: { backgroundColor: C.redSoft },
    errText: { color: C.redText, fontSize: 14, fontWeight: "600" },
    row: { flexDirection: "row", gap: 10 },
    btn: { height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: C.border, backgroundColor: C.field, paddingHorizontal: 14 },
    btnMain: { backgroundColor: C.primary, borderColor: C.primary },
    btnText: { color: C.text, fontWeight: "700", fontSize: 14 },
    btnMainText: { color: C.onPrimary, fontWeight: "800", fontSize: 14 },
    link: { alignSelf: "center", paddingVertical: 4 },
    linkBox: { flexDirection: "row", alignItems: "center", gap: 8, height: 44, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.field, paddingHorizontal: 12 },
    linkUrl: { flex: 1, color: C.sub, fontSize: 13 },
    linkCopy: { color: C.primary, fontWeight: "800", fontSize: 13 },
    linkText: { color: C.primary, fontWeight: "700", fontSize: 13 },
  });
