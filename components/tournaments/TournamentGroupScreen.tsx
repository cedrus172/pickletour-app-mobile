// components/tournaments/TournamentGroupScreen.tsx — Trang nhóm giải theo mã nhóm (vd "thanhnamtour3").
// Mở từ /tournament/<mã>: poster chung, ngày/địa điểm, nút Video/Album/Zalo, thống kê tổng và từng nội dung
// (đăng ký, số trận, video, vô địch/á quân/hạng ba). Dữ liệu: GET /api/tournaments/event/<mã>.
import React, { useState } from "react";
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { Stack, router } from "expo-router";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";

import { Text } from "@/components/ui/i18nText";
import ImageView from "@/components/ui/ResponsiveImageViewer";
import { normalizeUrl } from "@/utils/normalizeUri";
import { useThemeTokens } from "@/hooks/useThemeTokens";
import { useGetTournamentEventBySlugQuery } from "@/slices/tournamentsApiSlice";

type GPlayer = { id: string | null; name: string; avatar?: string };
type Podium = { champion: GPlayer[]; runnerUp: GPlayer[]; third: GPlayer[][]; thirdShared?: boolean } | null;
type Content = {
  _id: string;
  name: string;
  label: string;
  status: string;
  startDate?: string | null;
  endDate?: string | null;
  maxPairs: number;
  registered: number;
  matches: number;
  finishedMatches: number;
  liveMatches: number;
  videos: number;
  podium: Podium;
};

const STATUS_LABEL: Record<string, string> = { upcoming: "Sắp diễn ra", ongoing: "Đang diễn ra", finished: "Đã kết thúc" };
const STATUS_COLOR: Record<string, string> = { upcoming: "#3B82F6", ongoing: "#22C55E", finished: "#94A3B8" };

const pad2 = (n: number) => String(n).padStart(2, "0");
/** "28–29/11/2026", "30/11 – 01/12/2026", "28/11/2026" */
function fmtRange(a?: string | null, b?: string | null) {
  const s = a ? new Date(a) : null;
  const e = b ? new Date(b) : null;
  if (!s || Number.isNaN(s.getTime())) return "";
  const full = (d: Date) => `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
  if (!e || Number.isNaN(e.getTime()) || full(s) === full(e)) return full(s);
  if (s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth()) return `${pad2(s.getDate())}–${full(e)}`;
  if (s.getFullYear() === e.getFullYear()) return `${pad2(s.getDate())}/${pad2(s.getMonth() + 1)} – ${full(e)}`;
  return `${full(s)} – ${full(e)}`;
}
const fmtNum = (n: number) => Number(n || 0).toLocaleString("vi-VN");

function StatusPill({ status }: { status: string }) {
  const color = STATUS_COLOR[status] || STATUS_COLOR.upcoming;
  return (
    <View style={[styles.pill, { borderColor: color, backgroundColor: `${color}22` }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.pillText, { color }]}>{STATUS_LABEL[status] || STATUS_LABEL.upcoming}</Text>
    </View>
  );
}

/** Một cặp: avatar tròn chồng nhau + tên; chạm tên/ảnh → hồ sơ VĐV. */
function PairRow({ players, C, strong }: { players: GPlayer[]; C: any; strong?: boolean }) {
  const open = (p: GPlayer) => (p.id ? router.push(`/profile/${p.id}` as any) : undefined);
  return (
    <View style={styles.pairRow}>
      <View style={{ flexDirection: "row" }}>
        {players.map((p, i) => {
          const uri = normalizeUrl(p.avatar || "");
          return (
            <Pressable key={`${p.id}-${i}`} accessibilityRole="button" accessibilityLabel={`Hồ sơ ${p.name}`} onPress={() => open(p)} hitSlop={4} style={{ marginLeft: i ? -9 : 0 }}>
              {uri ? (
                <ExpoImage source={{ uri }} style={[styles.avatar, { borderColor: strong ? "#F5B70A" : C.card }]} contentFit="cover" cachePolicy="memory-disk" />
              ) : (
                <View style={[styles.avatar, { borderColor: strong ? "#F5B70A" : C.card, backgroundColor: C.field || C.border, alignItems: "center", justifyContent: "center" }]}>
                  <Text style={{ color: C.sub, fontSize: 11, fontWeight: "800" }}>{(p.name || "?").charAt(0).toUpperCase()}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
      <Text style={{ flex: 1, color: C.text, fontSize: 14, fontWeight: strong ? "800" : "600" }} numberOfLines={1}>
        {players.map((p, i) => (
          <Text key={`${p.id}-${i}`} style={{ color: C.text, fontWeight: strong ? "800" : "600" }}>
            {i ? " / " : ""}
            <Text onPress={() => open(p)} style={{ color: C.text, fontWeight: strong ? "800" : "600" }}>
              {p.name}
            </Text>
          </Text>
        ))}
      </Text>
    </View>
  );
}

function PodiumBlock({ podium, C }: { podium: NonNullable<Podium>; C: any }) {
  const rows: { key: string; medal: string; color: string; label: string; pair: GPlayer[]; strong?: boolean }[] = [];
  if (podium.champion?.length) rows.push({ key: "1", medal: "1", color: "#F5B70A", label: "Vô địch", pair: podium.champion, strong: true });
  if (podium.runnerUp?.length) rows.push({ key: "2", medal: "2", color: "#94A3B8", label: "Á quân", pair: podium.runnerUp });
  (podium.third || []).forEach((pair, i) => {
    if (pair?.length) rows.push({ key: `3-${i}`, medal: "3", color: "#C9793F", label: podium.thirdShared ? "Đồng hạng Ba" : "Hạng Ba", pair });
  });
  if (!rows.length) return null;
  return (
    <View style={[styles.podium, { borderColor: C.border }]}>
      {rows.map((r) => (
        <View key={r.key} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={[styles.medal, { backgroundColor: r.color }]}>
              <Text style={styles.medalText}>{r.medal}</Text>
            </View>
            <Text style={{ color: r.color, fontSize: 12, fontWeight: "900", letterSpacing: 0.6 }}>{r.label.toUpperCase()}</Text>
          </View>
          <PairRow players={r.pair} C={C} strong={r.strong} />
        </View>
      ))}
    </View>
  );
}

function ActionChip({ icon, label, onPress, color, C }: { icon: any; label: string; onPress: () => void; color?: string; C: any }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.chip, { borderColor: color || C.border, backgroundColor: color ? `${color}1F` : C.field || C.card }, pressed && { opacity: 0.75 }]}>
      <Ionicons name={icon} size={15} color={color || C.text} />
      <Text style={{ color: color || C.text, fontWeight: "800", fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

function ContentCard({ c, slug, C }: { c: Content; slug: string; C: any }) {
  const pct = c.maxPairs > 0 ? Math.min(1, c.registered / c.maxPairs) : 0;
  const when = fmtRange(c.startDate, c.endDate);
  return (
    <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <Text style={{ flex: 1, color: C.text, fontSize: 17, fontWeight: "900", lineHeight: 22 }} numberOfLines={2}>
          {c.label}
        </Text>
        <StatusPill status={c.status} />
      </View>
      {when ? (
        <View style={styles.metaRow}>
          <Ionicons name="calendar-outline" size={14} color={C.sub} />
          <Text style={{ color: C.sub, fontSize: 13 }}>{when}</Text>
        </View>
      ) : null}
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ color: C.sub, fontSize: 13 }}>Đăng ký</Text>
          <Text style={{ color: C.text, fontSize: 13, fontWeight: "800" }}>
            {fmtNum(c.registered)}
            {c.maxPairs ? `/${fmtNum(c.maxPairs)}` : ""} đội
          </Text>
        </View>
        {c.maxPairs ? (
          <View style={[styles.bar, { backgroundColor: C.field || C.border }]}>
            <View style={[styles.barFill, { width: `${Math.round(pct * 100)}%`, backgroundColor: C.primary }]} />
          </View>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", gap: 16, flexWrap: "wrap" }}>
        <View style={styles.metaRow}>
          <Ionicons name="tennisball-outline" size={14} color={C.sub} />
          <Text style={{ color: C.sub, fontSize: 13 }}>
            <Text style={{ color: C.text, fontWeight: "800", fontSize: 13 }}>{fmtNum(c.finishedMatches)}</Text>/{fmtNum(c.matches)} trận
          </Text>
        </View>
        <View style={styles.metaRow}>
          <Ionicons name="videocam-outline" size={14} color={C.sub} />
          <Text style={{ color: C.sub, fontSize: 13 }}>
            <Text style={{ color: C.text, fontWeight: "800", fontSize: 13 }}>{fmtNum(c.videos)}</Text> video
          </Text>
        </View>
        {c.liveMatches ? (
          <View style={styles.metaRow}>
            <View style={[styles.dot, { backgroundColor: "#EF4444" }]} />
            <Text style={{ color: "#EF4444", fontSize: 13, fontWeight: "800" }}>{c.liveMatches} trận đang live</Text>
          </View>
        ) : null}
      </View>
      {c.podium ? <PodiumBlock podium={c.podium} C={C} /> : null}
      <View style={styles.chipRow}>
        <ActionChip C={C} icon="information-circle-outline" label="Chi tiết" onPress={() => router.push(`/tournament/${c._id}` as any)} />
        <ActionChip C={C} icon="git-network-outline" label="Sơ đồ" onPress={() => router.push(`/tournament/${c._id}/bracket` as any)} />
        {c.status === "finished" ? null : <ActionChip C={C} icon="calendar-outline" label="Lịch đấu" onPress={() => router.push(`/tournament/${c._id}/schedule` as any)} />}
        {c.videos ? <ActionChip C={C} icon="videocam-outline" label="Video" onPress={() => router.push(`/tournament/${slug}/videos` as any)} /> : null}
      </View>
    </View>
  );
}

export default function TournamentGroupScreen({ slug }: { slug: string }) {
  const C = useThemeTokens();
  const { width, height } = useWindowDimensions();
  const { data, isLoading, isError, refetch, isFetching } = useGetTournamentEventBySlugQuery(slug);
  const [posterOpen, setPosterOpen] = useState(false);
  const g: any = data || null;
  const isDark = C.statusBar === "light";

  if (isLoading || (!g && isFetching)) {
    return (
      <View style={[styles.root, styles.center, { backgroundColor: C.bg }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator color={C.primary} />
      </View>
    );
  }
  if (isError || !g) {
    return (
      <View style={[styles.root, styles.center, { backgroundColor: C.bg, padding: 24, gap: 14 }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <Ionicons name="trophy-outline" size={44} color={C.sub} />
        <Text style={{ color: C.sub, textAlign: "center" }}>Không tìm thấy giải với đường dẫn này.</Text>
        <Pressable accessibilityRole="button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/tournaments" as any))} style={[styles.chip, { borderColor: C.border }]}>
          <Text style={{ color: C.text, fontWeight: "800" }}>Quay lại</Text>
        </Pressable>
      </View>
    );
  }

  const heroImg = normalizeUrl(g.banner || g.cardCover || g.poster || "");
  const posterImg = normalizeUrl(g.poster || g.cardCover || g.banner || "");
  const heroH = Math.min(Math.round(height * 0.52), Math.round(width * 1.05), 520);
  const t = g.totals || {};
  const contents: Content[] = Array.isArray(g.contents) ? g.contents : [];
  const stats = [
    { icon: "albums-outline", value: fmtNum(t.contents), label: "Nội dung" },
    { icon: "people-outline", value: fmtNum(t.teams), label: "Đội" },
    { icon: "person-outline", value: fmtNum(t.players), label: "VĐV" },
    { icon: "tennisball-outline", value: `${fmtNum(t.finishedMatches)}/${fmtNum(t.matches)}`, label: "Trận" },
    { icon: "videocam-outline", value: fmtNum(t.videos), label: "Video" },
  ];

  return (
    <View style={[styles.root, { backgroundColor: C.bg }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={isFetching} onRefresh={refetch} tintColor={C.primary} />}>
        {/* Ảnh bìa chung + tên giải, trạng thái, ngày, địa điểm */}
        <View style={{ height: heroH, backgroundColor: "#020b1c", overflow: "hidden" }}>
          <Pressable accessibilityRole="imagebutton" accessibilityLabel="Xem poster giải" onPress={() => posterImg && setPosterOpen(true)} style={StyleSheet.absoluteFill}>
            {heroImg ? <ExpoImage source={{ uri: heroImg }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} cachePolicy="memory-disk" /> : null}
          </Pressable>
          <LinearGradient
            pointerEvents="none"
            colors={["rgba(2,11,28,0.55)", "rgba(2,11,28,0)", "rgba(2,11,28,0.15)", "rgba(2,11,28,0.88)", isDark ? C.bg : "rgba(2,11,28,0.95)"]}
            locations={[0, 0.22, 0.42, 0.8, 1]}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.heroTop}>
            <Pressable accessibilityRole="button" accessibilityLabel="Quay lại" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/tournaments" as any))} style={styles.glassCircle}>
              <Ionicons name="chevron-back" size={22} color="#fff" />
            </Pressable>
            {posterImg ? (
              <Pressable accessibilityRole="button" onPress={() => setPosterOpen(true)} style={styles.glassPill}>
                <Ionicons name="image-outline" size={15} color="#fff" />
                <Text style={{ color: "#fff", fontWeight: "700", fontSize: 13 }}>Poster</Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.heroBottom} pointerEvents="box-none">
            <StatusPill status={g.status} />
            <Text style={styles.heroTitle} numberOfLines={3}>
              {g.name}
            </Text>
            {fmtRange(g.startDate, g.endDate) ? (
              <View style={styles.heroMeta}>
                <Ionicons name="calendar-outline" size={14} color="rgba(255,255,255,0.85)" />
                <Text style={styles.heroMetaText}>{fmtRange(g.startDate, g.endDate)}</Text>
              </View>
            ) : null}
            {g.location ? (
              <View style={styles.heroMeta}>
                <Ionicons name="location-outline" size={14} color="rgba(255,255,255,0.85)" />
                <Text style={styles.heroMetaText} numberOfLines={2}>
                  {g.location}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, gap: 14, marginTop: 12 }}>
          {/* Hàng nút: Video / Album / Zalo */}
          <View style={styles.chipRow}>
            {t.videos ? <ActionChip C={C} icon="videocam" label="Video giải đấu" color="#E11D48" onPress={() => router.push(`/tournament/${slug}/videos` as any)} /> : null}
            {g.hasAlbum ? <ActionChip C={C} icon="images" label="Album ảnh" color="#0E9F8E" onPress={() => router.push(`/tournament/${slug}/album` as any)} /> : null}
            {g.zaloGroupUrl ? <ActionChip C={C} icon="chatbubble-ellipses" label="Nhóm Zalo" color="#0068FF" onPress={() => Linking.openURL(g.zaloGroupUrl)} /> : null}
          </View>

          {/* Thống kê tổng */}
          <View style={styles.statGrid}>
            {stats.map((s) => (
              <View key={s.label} style={[styles.stat, { backgroundColor: C.card, borderColor: C.border }]}>
                <Ionicons name={s.icon as any} size={16} color={C.primary} />
                <Text style={{ color: C.text, fontSize: 18, fontWeight: "900" }} numberOfLines={1}>
                  {s.value}
                </Text>
                <Text style={{ color: C.sub, fontSize: 12 }}>{s.label}</Text>
              </View>
            ))}
          </View>

          <Text style={{ color: C.text, fontSize: 18, fontWeight: "900", marginTop: 4 }}>Nội dung thi đấu</Text>
          {contents.map((c) => (
            <ContentCard key={c._id} c={c} slug={slug} C={C} />
          ))}
        </View>
      </ScrollView>

      <ImageView images={[{ uri: posterImg }]} imageIndex={0} visible={posterOpen} onRequestClose={() => setPosterOpen(false)} swipeToCloseEnabled backgroundColor={isDark ? "#0b0b0c" : "#ffffff"} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  heroTop: { position: "absolute", top: 12, left: 14, right: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  glassCircle: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(10,16,30,0.5)", borderWidth: 1, borderColor: "rgba(255,255,255,0.25)" },
  glassPill: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, height: 36, borderRadius: 18, backgroundColor: "rgba(10,16,30,0.5)", borderWidth: 1, borderColor: "rgba(255,255,255,0.25)" },
  heroBottom: { position: "absolute", left: 16, right: 16, bottom: 16, gap: 6, alignItems: "flex-start" },
  heroTitle: { color: "#fff", fontSize: 26, lineHeight: 30, fontWeight: "900", textTransform: "uppercase", textShadowColor: "rgba(0,0,0,0.45)", textShadowRadius: 12 },
  heroMeta: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "stretch" },
  heroMetaText: { color: "rgba(255,255,255,0.85)", fontSize: 13, flex: 1 },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1 },
  pillText: { fontSize: 12, fontWeight: "800" },
  dot: { width: 7, height: 7, borderRadius: 4 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, height: 36, borderRadius: 18, borderWidth: 1 },
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  stat: { flexGrow: 1, flexBasis: "30%", minWidth: 96, borderWidth: 1, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, gap: 2 },
  card: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 10 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  bar: { height: 6, borderRadius: 3, overflow: "hidden" },
  barFill: { height: 6, borderRadius: 3 },
  podium: { borderTopWidth: 1, paddingTop: 10, gap: 10 },
  medal: { width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  medalText: { color: "#fff", fontSize: 11, fontWeight: "900" },
  pairRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  avatar: { width: 28, height: 28, borderRadius: 14, borderWidth: 2 },
});
