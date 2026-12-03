// app/clip-cam/multi.tsx — xem trực tiếp nhiều sân cùng lúc (lưới 2×2), chạm một ô để mở sân đó.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { VideoView, useVideoPlayer } from "expo-video";
import { Text } from "@/components/ui/i18nText";
import { useThemeTokens } from "@/hooks/useThemeTokens";
import { fetchChannels, startStream, stopStream, streamManifestUrl, type Channel } from "@/utils/pickclip";

const PAGE = 4;

function Tile({ base, ch, venueName, size }: { base: string; ch: Channel; venueName: string; size: { w: number; h: number } }) {
  const [uri, setUri] = useState("");
  const [err, setErr] = useState("");
  const player = useVideoPlayer(null, (pl) => { pl.muted = true; pl.loop = false; });
  useEffect(() => {
    let alive = true;
    let sid = "";
    startStream(base, ch.id, "live")
      .then((s) => {
        sid = s.session_id;
        if (!alive) { void stopStream(base, sid); return; }
        setUri(streamManifestUrl(base, s));
      })
      .catch(() => alive && setErr("Không xem được"));
    return () => {
      alive = false;
      if (sid) void stopStream(base, sid);
    };
  }, [base, ch.id]);
  useEffect(() => {
    if (!uri) return;
    void player.replaceAsync({ uri, contentType: "hls" }).then(() => player.play()).catch(() => setErr("Không xem được"));
  }, [uri, player]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Mở ${ch.name}`}
      onPress={() => router.push({ pathname: "/clip-cam/cut", params: { base, venueName, chId: String(ch.id), chName: ch.name } } as any)}
      style={{ width: size.w, height: size.h, backgroundColor: "#000", borderRadius: 10, overflow: "hidden" }}
    >
      <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls={false} contentFit="contain" />
      {!uri && !err && <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}><ActivityIndicator color="#fff" /></View>}
      {!!err && <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}><Text style={{ color: "#fff", fontSize: 12 }}>{err}</Text></View>}
      <View style={styles.label}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: "#FF4D67" }} /><Text numberOfLines={1} style={{ color: "#F0F6FF", fontSize: 12, fontWeight: "700" }}>{ch.name}</Text></View>
    </Pressable>
  );
}

export default function ClipCamMultiScreen() {
  const C = useThemeTokens();
  const { width, height } = useWindowDimensions();
  const { base, venueName, cams } = useLocalSearchParams<{ base: string; venueName: string; cams?: string }>();
  const baseUrl = String(base || "");
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const allowed = useMemo(() => String(cams || "").split(",").map((x) => x.trim()).filter((x) => x !== "").map(Number).filter(Number.isInteger), [cams]);
  const loadedFor = useRef("");
  useEffect(() => {
    if (!baseUrl || loadedFor.current === baseUrl) return;
    loadedFor.current = baseUrl;
    fetchChannels(baseUrl)
      .then((list) => setChannels(allowed.length ? list.filter((c) => allowed.includes(c.id)) : list))
      .catch(() => setChannels([]))
      .finally(() => setLoading(false));
  }, [baseUrl, allowed]);
  const pages = Math.max(1, Math.ceil(channels.length / PAGE));
  const shown = channels.slice(page * PAGE, page * PAGE + PAGE);
  const landscape = width > height;
  const gap = 8;
  const cols = 2;
  const availW = width - 24;
  const tileW = (availW - gap) / cols;
  let tileH = (tileW * 9) / 16;
  if (landscape) tileH = Math.min(tileH, (height - 140) / 2);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["bottom", "left", "right"]}>
      <Stack.Screen options={{ title: `Nhiều sân · ${String(venueName || "")}`, headerShown: true, headerStyle: { backgroundColor: C.card }, headerTintColor: C.text, headerShadowVisible: false }} />
      <View style={{ padding: 12, flex: 1 }}>
        {loading ? (
          <ActivityIndicator color={C.primary} style={{ marginTop: 40 }} />
        ) : !channels.length ? (
          <Text style={{ color: C.sub, textAlign: "center", marginTop: 40 }}>Chưa có camera nào.</Text>
        ) : (
          <>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>
              {shown.map((ch) => <Tile key={`${page}-${ch.id}`} base={baseUrl} ch={ch} venueName={String(venueName || "")} size={{ w: tileW, h: tileH }} />)}
            </View>
            <Text style={{ color: C.muted, fontSize: 12, textAlign: "center", marginTop: 12 }}>Chạm vào một sân để xem lớn, tua và cắt clip.</Text>
            {pages > 1 && (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 14, marginTop: 12 }}>
                <Pressable accessibilityRole="button" accessibilityLabel="Trang trước" disabled={page === 0} onPress={() => setPage((x) => x - 1)} style={[styles.pg, { borderColor: C.border, opacity: page === 0 ? 0.4 : 1 }]}><Ionicons name="chevron-back" size={20} color={C.text} /></Pressable>
                <Text style={{ color: C.text, fontWeight: "700" }}>{`${page + 1}/${pages}`}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Trang sau" disabled={page >= pages - 1} onPress={() => setPage((x) => x + 1)} style={[styles.pg, { borderColor: C.border, opacity: page >= pages - 1 ? 0.4 : 1 }]}><Ionicons name="chevron-forward" size={20} color={C.text} /></Pressable>
              </View>
            )}
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  label: { position: "absolute", left: 6, bottom: 6, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "rgba(2,14,29,0.78)", borderRadius: 8, paddingHorizontal: 7, paddingVertical: 4, maxWidth: "90%" },
  pg: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
