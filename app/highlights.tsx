// app/highlights.tsx — "Highlight của tôi": các đoạn đã cắt từ video trận — xem / chép link (storage.pickletour.vn) / lưu / chia sẻ / xoá.
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, TouchableOpacity, View } from "react-native";
import { Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { useVideoPlayer, VideoView } from "expo-video";
import { Text } from "@/components/ui/i18nText";
import { useThemeTokens, type ThemeTokens } from "@/hooks/useThemeTokens";
import { highlightFileUrl, useDeleteHighlightClipMutation, useListMyHighlightClipsQuery } from "@/slices/highlightApiSlice";
import { saveHighlight } from "@/utils/highlightSave";

const fmt = (sec: number) => {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const when = (d?: string) =>
  d ? new Date(d).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "";

function Player({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.play();
  });
  return <VideoView player={player} style={{ width: "100%", aspectRatio: 16 / 9, backgroundColor: "#000", borderRadius: 10 }} nativeControls />;
}

export default function HighlightsScreen() {
  const C = useThemeTokens();
  const st = useMemo(() => mkStyles(C), [C]);
  const [poll, setPoll] = useState(false);
  const { data, isLoading, isFetching, refetch, error } = useListMyHighlightClipsQuery(undefined, {
    pollingInterval: poll ? 4000 : 0,
    refetchOnMountOrArgChange: true,
  });
  const items: any[] = (data as any)?.items || [];
  const anyBusy = items.some((i) => i.status === "queued" || i.status === "processing");
  useEffect(() => setPoll(anyBusy), [anyBusy]);
  const [remove] = useDeleteHighlightClipMutation();
  const [playing, setPlaying] = useState("");
  const [busy, setBusy] = useState("");
  const [pct, setPct] = useState(0);

  const doSave = async (it: any, mode: "save" | "share") => {
    if (busy) return;
    setBusy(`${it._id}:${mode}`);
    setPct(0);
    await saveHighlight(highlightFileUrl(it.downloadUrl), it.fileName, mode, setPct);
    setBusy("");
    setPct(0);
  };
  const doRemove = (it: any) => {
    Alert.alert(it.status === "done" ? "Xoá highlight?" : "Huỷ yêu cầu cắt?", "", [
      { text: "Không", style: "cancel" },
      {
        text: "Xoá",
        style: "destructive",
        onPress: async () => {
          try {
            await remove(it._id).unwrap();
            refetch();
          } catch (e: any) {
            Alert.alert("Lỗi", e?.data?.message || "Không xoá được");
          }
        },
      },
    ]);
  };

  const label = (s: string) =>
    s === "done" ? ["Xong", C.greenText, C.greenSoft] : s === "failed" ? ["Lỗi", C.redText, C.redSoft] : s === "processing" ? ["Đang cắt", C.primary, C.primarySoft] : ["Đang chờ", C.sub, C.field];

  return (
    <View style={st.root}>
      <Stack.Screen options={{ title: "Highlight của tôi" }} />
      <FlatList
        data={items}
        keyExtractor={(it) => it._id}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={isFetching && !isLoading} onRefresh={refetch} tintColor={C.primary} />}
        ListHeaderComponent={
          <Text style={st.intro}>
            Mở video một trận đấu, bấm biểu tượng ✂ trên trình phát để chọn đoạn và cắt. Mỗi đoạn có link chia sẻ trên storage.pickletour.vn — sao chép gửi bạn bè hoặc lưu về máy.
          </Text>
        }
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator color={C.primary} style={{ marginTop: 30 }} />
          ) : (
            <Text style={st.empty}>{error ? "Không tải được danh sách." : "Bạn chưa cắt đoạn highlight nào."}</Text>
          )
        }
        renderItem={({ item: it }) => {
          const [lb, fg, bg] = label(it.status);
          const fileUri = highlightFileUrl(it.downloadUrl, true);
          return (
            <View style={st.card}>
              <View style={st.rowTop}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.title} numberOfLines={1}>
                    {it.title || "Highlight"}
                  </Text>
                  <Text style={st.meta}>
                    Dài {fmt(it.durationSec)} · {when(it.createdAt)}
                    {it.status === "queued" && it.queuePosition ? ` · thứ ${it.queuePosition} trong hàng đợi` : ""}
                  </Text>
                </View>
                <View style={[st.chip, { backgroundColor: bg as string }]}>
                  {it.status === "processing" ? <ActivityIndicator size="small" color={fg as string} /> : null}
                  <Text style={[st.chipText, { color: fg as string }]}>{lb}</Text>
                </View>
              </View>
              {it.status === "failed" && it.error ? <Text style={st.err}>{it.error}</Text> : null}
              {playing === it._id && fileUri ? <Player uri={fileUri} /> : null}
              {busy.startsWith(`${it._id}:`) ? <Text style={st.meta}>Đang tải về… {pct ? `${pct}%` : ""}</Text> : null}
              <View style={st.actions}>
                {it.status === "done" ? (
                  <>
                    <TouchableOpacity style={st.act} onPress={() => setPlaying(playing === it._id ? "" : it._id)}>
                      <Ionicons name={playing === it._id ? "stop-circle-outline" : "play-circle-outline"} size={18} color={C.text} />
                      <Text style={st.actText}>{playing === it._id ? "Đóng" : "Xem"}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={st.act} onPress={() => doSave(it, "save")} disabled={!!busy}>
                      <Ionicons name="download-outline" size={18} color={C.text} />
                      <Text style={st.actText}>Lưu</Text>
                    </TouchableOpacity>
                    {it.shareUrl ? (
                      <TouchableOpacity
                        style={st.act}
                        onPress={async () => {
                          await Clipboard.setStringAsync(String(it.shareUrl));
                          Alert.alert("Đã chép link chia sẻ", String(it.shareUrl));
                        }}
                      >
                        <Ionicons name="link-outline" size={18} color={C.text} />
                        <Text style={st.actText}>Link</Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity style={st.act} onPress={() => doSave(it, "share")} disabled={!!busy}>
                      <Ionicons name="share-outline" size={18} color={C.text} />
                      <Text style={st.actText}>Chia sẻ</Text>
                    </TouchableOpacity>
                  </>
                ) : null}
                <View style={{ flex: 1 }} />
                {it.status !== "processing" ? (
                  <TouchableOpacity style={st.act} onPress={() => doRemove(it)}>
                    <Ionicons name="trash-outline" size={18} color={C.redText} />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

const mkStyles = (C: ThemeTokens) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: C.bg },
    intro: { color: C.sub, fontSize: 13, marginBottom: 4 },
    empty: { color: C.sub, textAlign: "center", marginTop: 30 },
    card: { backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border, padding: 12, gap: 8 },
    rowTop: { flexDirection: "row", alignItems: "center", gap: 10 },
    title: { color: C.text, fontWeight: "700", fontSize: 15 },
    meta: { color: C.sub, fontSize: 12.5, marginTop: 2 },
    err: { color: C.redText, fontSize: 12.5 },
    chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
    chipText: { fontSize: 12, fontWeight: "700" },
    actions: { flexDirection: "row", alignItems: "center", gap: 8 },
    act: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, height: 34, borderRadius: 10, backgroundColor: C.field },
    actText: { color: C.text, fontSize: 13, fontWeight: "600" },
  });
