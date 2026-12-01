// app/tournament/[id]/videos.tsx — Video giải đấu: các trận đã live / có video (YouTube, Facebook, Drive…).
// Dữ liệu lấy từ danh sách trận công khai (view=schedule): mỗi trận có `streams` đã chuẩn hoá hoặc link `video`.
// Mở từ thẻ gộp nhiều nội dung thì nhận thêm `ids` (các id giải cùng sự kiện) → có hàng chip chọn nội dung.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { Image as ExpoImage } from "expo-image";
import { Ionicons } from "@expo/vector-icons";

import { Text } from "@/components/ui/i18nText";
import PtInput from "@/components/ui/PtInput";
import ResponsiveMatchViewer from "@/components/match/ResponsiveMatchViewer";
import { useThemeTokens } from "@/hooks/useThemeTokens";
import { useListPublicMatchesByTournamentQuery } from "@/slices/tournamentsApiSlice";

const HEX24 = /^[0-9a-f]{24}$/i;
const MAX_IDS = 8;

type Loaded = { list: any[]; loading: boolean; error: boolean };
type VideoItem = {
  key: string;
  matchId: string;
  tid: string;
  tournamentName: string;
  code: string;
  court: string;
  at: number;
  nameA: string;
  nameB: string;
  winner: string;
  score: string;
  provider: string;
  kind: string;
  thumb: string;
  search: string;
};

const pad2 = (n: number) => String(n).padStart(2, "0");
const fmtDateTime = (ms: number) => {
  if (!ms) return "";
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())} · ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
};
const ms = (v: any) => {
  const n = v ? new Date(v).getTime() : 0;
  return Number.isFinite(n) ? n : 0;
};
// Bỏ dấu để tìm "nguyen" ra "Nguyễn".
const fold = (s: string) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();

const youtubeIdOf = (url: string) => {
  const s = String(url || "");
  const m = s.match(/(?:youtube(?:-nocookie)?\.com\/(?:embed\/|live\/|shorts\/|watch\?(?:.*&)?v=)|youtu\.be\/)([\w-]{11})/i);
  return m ? m[1] : "";
};
const kindOfUrl = (url: string) => {
  const s = String(url || "").toLowerCase();
  if (/youtu\.?be/.test(s)) return "yt";
  if (/facebook\.com|fb\.watch/.test(s)) return "fb";
  if (/drive\.google|googleusercontent/.test(s)) return "drive";
  if (/tiktok\.com/.test(s)) return "tiktok";
  return "other";
};
const PROVIDER_LABEL: Record<string, string> = { yt: "YouTube", fb: "Facebook", drive: "Google Drive", tiktok: "TikTok", other: "Video" };
const PROVIDER_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  yt: "logo-youtube",
  fb: "logo-facebook",
  drive: "cloud-outline",
  tiktok: "logo-tiktok",
  other: "videocam-outline",
};
const PROVIDER_COLOR: Record<string, string> = { yt: "#FF0033", fb: "#1877F2", drive: "#1FA463", tiktok: "#111111", other: "#475569" };

const pairName = (p: any) => String(p?.displayName || p?.name || p?.teamName || "").trim();

/** Trận → video (null nếu trận chưa có video xem được). */
function toVideo(m: any, tid: string): VideoItem | null {
  const streams: any[] = Array.isArray(m?.streams) ? m.streams : [];
  const ready = streams.find((s) => (s?.ready === true || s?.status === "ready") && (s?.playUrl || s?.openUrl || s?.embedUrl));
  const link = String(ready?.openUrl || ready?.playUrl || ready?.embedUrl || (typeof m?.video === "string" ? m.video : "") || "").trim();
  if (!link) return null;
  const rawKind = String(ready?.kind || "").toLowerCase();
  const kind = rawKind && PROVIDER_LABEL[rawKind] ? rawKind : kindOfUrl(link);
  const ytId = youtubeIdOf(String(ready?.embedUrl || "")) || youtubeIdOf(link);
  const nameA = pairName(m?.pairA) || String(m?.teamFactionAName || "").trim() || "Đội A";
  const nameB = pairName(m?.pairB) || String(m?.teamFactionBName || "").trim() || "Đội B";
  const score = (Array.isArray(m?.gameScores) ? m.gameScores : [])
    .filter((g: any) => Number.isFinite(Number(g?.a)) && Number.isFinite(Number(g?.b)) && (Number(g.a) > 0 || Number(g.b) > 0))
    .map((g: any) => `${g.a}–${g.b}`)
    .join(", ");
  const code = String(m?.code || m?.displayCode || m?.globalCode || "").trim();
  const court = String(m?.courtStationLabel || m?.courtLabel || m?.courtName || "").trim();
  const tournamentName = String(m?.tournament?.name || "");
  return {
    key: `${tid}-${m?._id}`,
    matchId: String(m?._id || ""),
    tid,
    tournamentName,
    code,
    court,
    at: ms(m?.startedAt) || ms(m?.scheduledAt) || ms(m?.finishedAt),
    nameA,
    nameB,
    winner: String(m?.winner || ""),
    score,
    provider: String(ready?.providerLabel || PROVIDER_LABEL[kind] || "Video"),
    kind,
    thumb: ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : "",
    search: fold(`${nameA} ${nameB} ${code} san ${court} ${court}`),
  };
}

/** Tải danh sách trận của MỘT giải rồi báo lên màn cha (số giải thay đổi nên không gọi hook trong vòng lặp). */
function TournamentVideosLoader({ tid, onData }: { tid: string; onData: (tid: string, data: Loaded) => void }) {
  const { data, isLoading, isFetching, isError } = useListPublicMatchesByTournamentQuery({ tid });
  useEffect(() => {
    const list = Array.isArray((data as any)?.list) ? (data as any).list : Array.isArray(data) ? (data as any) : [];
    onData(tid, { list, loading: isLoading || (isFetching && !data), error: isError });
  }, [tid, data, isLoading, isFetching, isError, onData]);
  return null;
}

function FilterChip({ label, count, active, onPress, C }: any) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      style={[styles.chip, { borderColor: active ? C.primary : C.border, backgroundColor: active ? C.primary : C.card }]}
    >
      <Text style={[styles.chipText, { color: active ? "#fff" : C.text }]} numberOfLines={1}>
        {label}
      </Text>
      {/* số video tách riêng để tên nội dung dài bị cắt vẫn thấy số */}
      <Text style={{ color: active ? "#fff" : C.sub, fontSize: 13, fontWeight: "800" }}>{count}</Text>
    </Pressable>
  );
}

function VideoCard({ item, width, C, showContent, onPress }: { item: VideoItem; width: number; C: any; showContent: boolean; onPress: (v: VideoItem) => void }) {
  const thumbH = Math.round((width * 9) / 16);
  // Video YouTube chưa có ảnh thu nhỏ (đang xử lý / riêng tư) → hiện khung tối + biểu tượng thay vì ô trống.
  const [thumbFailed, setThumbFailed] = useState(false);
  useEffect(() => setThumbFailed(false), [item.thumb]);
  const sub = showContent ? subLabel(item.tournamentName) : "";
  const meta = [item.court ? `Sân ${item.court}` : "", fmtDateTime(item.at)].filter(Boolean).join(" · ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Xem video ${item.nameA} gặp ${item.nameB}`}
      onPress={() => onPress(item)}
      style={({ pressed }) => [styles.card, { width, backgroundColor: C.card, borderColor: C.border, opacity: pressed ? 0.88 : 1 }]}
    >
      <View style={{ width, height: thumbH, backgroundColor: "#0B1220" }}>
        {item.thumb && !thumbFailed ? (
          <ExpoImage source={{ uri: item.thumb }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" recyclingKey={item.key} transition={120} onError={() => setThumbFailed(true)} />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.center, { gap: 8 }]}>
            <Ionicons name={PROVIDER_ICON[item.kind] || "videocam-outline"} size={44} color="rgba(255,255,255,0.5)" />
            <Text style={{ color: "rgba(255,255,255,0.6)", fontSize: 12, fontWeight: "700" }}>Chạm để xem video</Text>
          </View>
        )}
        {item.thumb && !thumbFailed ? (
          <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
            <View style={styles.playBadge}>
              <Ionicons name="play" size={22} color="#fff" style={{ marginLeft: 3 }} />
            </View>
          </View>
        ) : null}
        <View style={[styles.providerBadge, { backgroundColor: PROVIDER_COLOR[item.kind] || "#475569" }]}>
          <Ionicons name={PROVIDER_ICON[item.kind] || "videocam-outline"} size={12} color="#fff" />
          <Text style={styles.badgeText}>{item.provider}</Text>
        </View>
        {item.code ? (
          <View style={styles.codeBadge}>
            <Text style={styles.badgeText}>{item.code}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.cardBody}>
        {sub ? (
          <Text style={{ color: C.primary, fontSize: 12, fontWeight: "800" }} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
        <View style={styles.teamRow}>
          <Text style={[styles.team, { color: C.text, fontWeight: item.winner === "A" ? "900" : "600" }]} numberOfLines={1}>
            {item.nameA}
          </Text>
          {item.winner === "A" ? <Ionicons name="trophy" size={13} color="#F59E0B" /> : null}
        </View>
        <View style={styles.teamRow}>
          <Text style={[styles.team, { color: C.text, fontWeight: item.winner === "B" ? "900" : "600" }]} numberOfLines={1}>
            {item.nameB}
          </Text>
          {item.winner === "B" ? <Ionicons name="trophy" size={13} color="#F59E0B" /> : null}
        </View>
        <View style={styles.metaRow}>
          {item.score ? <Text style={{ color: C.text, fontWeight: "800", fontSize: 13 }}>{item.score}</Text> : null}
          {meta ? (
            <Text style={{ color: C.sub, fontSize: 12, flex: 1, textAlign: item.score ? "right" : "left" }} numberOfLines={1}>
              {meta}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const nameRoot = (name: string) => String(name || "").split(/\s+[•·]\s+/)[0].trim();
const subLabel = (name: string) => String(name || "").split(/\s+[•·]\s+/).slice(1).join(" · ").trim();

export default function TournamentVideosScreen() {
  const params = useLocalSearchParams<{ id: string; ids?: string }>();
  const id = String(params.id || "");
  const C = useThemeTokens();
  const { width } = useWindowDimensions();
  const cols = width >= 900 ? 3 : width >= 600 ? 2 : 1;
  const gap = 12;
  const cardW = Math.floor((width - 16 * 2 - gap * (cols - 1)) / cols);

  // Các giải cần gom video: id của route + `ids` (cùng sự kiện), lọc hợp lệ, bỏ trùng, tối đa 8.
  const tids = useMemo(() => {
    const extra = String(params.ids || "")
      .split(",")
      .map((s) => s.trim())
      .filter((s) => HEX24.test(s));
    return Array.from(new Set([id, ...extra].filter((s) => HEX24.test(s)))).slice(0, MAX_IDS);
  }, [id, params.ids]);

  const [loaded, setLoaded] = useState<Record<string, Loaded>>({});
  const onData = useCallback((tid: string, data: Loaded) => {
    setLoaded((prev) => {
      const cur = prev[tid];
      if (cur && cur.list === data.list && cur.loading === data.loading && cur.error === data.error) return prev;
      return { ...prev, [tid]: data };
    });
  }, []);

  const [active, setActive] = useState("all"); // "all" hoặc id giải
  const [keyword, setKeyword] = useState("");
  const [viewerId, setViewerId] = useState("");

  const perTournament = useMemo(
    () =>
      tids.map((tid) => {
        const d = loaded[tid];
        const videos = (d?.list || []).map((m) => toVideo(m, tid)).filter(Boolean) as VideoItem[];
        const name = String(d?.list?.[0]?.tournament?.name || "");
        return { tid, name, videos, loading: !d || d.loading, error: !!d?.error };
      }),
    [tids, loaded],
  );
  const loading = perTournament.some((t) => t.loading);
  const allFailed = perTournament.length > 0 && perTournament.every((t) => t.error);
  const title = nameRoot(perTournament.find((t) => t.name)?.name || "");
  const multi = tids.length > 1;

  const videos = useMemo(() => {
    const q = fold(keyword.trim());
    return perTournament
      .filter((t) => !multi || active === "all" || t.tid === active)
      .flatMap((t) => t.videos)
      .filter((v) => !q || v.search.includes(q))
      .sort((a, b) => b.at - a.at);
  }, [perTournament, active, keyword, multi]);
  const totalAll = perTournament.reduce((s, t) => s + t.videos.length, 0);

  const openVideo = useCallback((v: VideoItem) => setViewerId(v.matchId), []);
  const renderItem = useCallback(
    ({ item }: { item: VideoItem }) => <VideoCard item={item} width={cardW} C={C} showContent={multi && active === "all"} onPress={openVideo} />,
    [cardW, C, multi, active, openVideo],
  );

  return (
    <View style={[styles.root, { backgroundColor: C.bg }]}>
      <Stack.Screen options={{ headerShown: false }} />
      {tids.map((tid) => (
        <TournamentVideosLoader key={tid} tid={tid} onData={onData} />
      ))}

      <View style={[styles.header, { borderBottomColor: C.border }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Quay lại" onPress={() => router.back()} hitSlop={8} style={[styles.backBtn, { borderColor: C.border, backgroundColor: C.card }]}>
          <Ionicons name="chevron-back" size={22} color={C.text} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: C.text, fontSize: 19, fontWeight: "900" }} numberOfLines={1}>
            Video giải đấu
          </Text>
          {title ? (
            <Text style={{ color: C.sub, fontSize: 13 }} numberOfLines={1}>
              {title}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 10 }}>
        <View style={[styles.searchBox, { backgroundColor: C.field, borderColor: C.border }]}>
          <Ionicons name="search" size={17} color={C.sub} />
          <PtInput
            testID="tournament-videos-search"
            value={keyword}
            onChangeText={setKeyword}
            placeholder="Tìm theo tên VĐV, mã trận, sân"
            placeholderTextColor={C.sub}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            style={{ flex: 1, color: C.text, fontSize: 15, paddingVertical: 0 }}
          />
          {keyword ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Xoá từ khoá" onPress={() => setKeyword("")} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={C.sub} />
            </Pressable>
          ) : null}
        </View>
        {multi ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
            <FilterChip C={C} label="Tất cả" count={totalAll} active={active === "all"} onPress={() => setActive("all")} />
            {perTournament.map((t) => (
              <FilterChip key={t.tid} C={C} label={subLabel(t.name) || "Nội dung"} count={t.videos.length} active={active === t.tid} onPress={() => setActive(t.tid)} />
            ))}
          </ScrollView>
        ) : null}
        <Text style={{ color: C.sub, fontSize: 13 }}>{loading && !videos.length ? " " : `${videos.length.toLocaleString("vi-VN")} video`}</Text>
      </View>

      {loading && !videos.length ? (
        <ActivityIndicator color={C.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={videos}
          key={`videos-${cols}`}
          numColumns={cols}
          keyExtractor={(v) => v.key}
          renderItem={renderItem}
          columnWrapperStyle={cols > 1 ? { gap } : undefined}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 40, gap }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={6}
          maxToRenderPerBatch={8}
          windowSize={7}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="videocam-off-outline" size={46} color={C.sub} />
              <Text style={{ color: C.sub, marginTop: 10, textAlign: "center" }}>
                {allFailed ? "Không tải được danh sách video. Vui lòng thử lại." : keyword.trim() ? "Không có video nào khớp từ khoá." : "Giải này chưa có video nào."}
              </Text>
            </View>
          }
        />
      )}

      <ResponsiveMatchViewer open={!!viewerId} matchId={viewerId} onClose={() => setViewerId("")} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  searchBox: { flexDirection: "row", alignItems: "center", gap: 8, height: 42, borderRadius: 21, borderWidth: 1, paddingHorizontal: 14 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 13, height: 34, borderRadius: 17, borderWidth: 1 },
  chipText: { fontSize: 13, fontWeight: "700", maxWidth: 200 },
  card: { borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  cardBody: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12, gap: 3 },
  teamRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  team: { fontSize: 14.5, flexShrink: 1 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 5 },
  playBadge: { width: 50, height: 50, borderRadius: 25, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.85)" },
  providerBadge: { position: "absolute", left: 8, top: 8, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, height: 22, borderRadius: 11 },
  codeBadge: { position: "absolute", right: 8, top: 8, paddingHorizontal: 8, height: 22, borderRadius: 11, justifyContent: "center", backgroundColor: "rgba(0,0,0,0.62)" },
  badgeText: { color: "#fff", fontSize: 11.5, fontWeight: "800" },
  empty: { alignItems: "center", justifyContent: "center", paddingVertical: 60, paddingHorizontal: 24 },
});
