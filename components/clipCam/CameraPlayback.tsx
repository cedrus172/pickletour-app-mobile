import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { VideoView, type VideoPlayer } from "expo-video";
import { setAudioModeAsync } from "expo-audio";
import { Text } from "@/components/ui/i18nText";
import type { ThemeTokens } from "@/hooks/useThemeTokens";
import { IS_V3, sk } from "@/hooks/uiVersion";
import { cameraCanSeekLocally, cameraFrameTime } from "@/utils/clipPlayback";

export type CameraPlaybackHandle = { currentTimeMs: () => number; seekToTime: (timeMs: number) => boolean; toggle: () => void };
// Player do màn cha tạo (useVideoPlayer) để trình phát toàn màn hình dùng chung, không phải tải lại luồng.
type Props = {
  player: VideoPlayer; mode: "live" | "playback"; originMs: number; C: ThemeTokens; onPlayingChange: (playing: boolean) => void;
  onFullscreen?: () => void; hideVideo?: boolean;
};

/** Mốc giờ camera của khung hình đang phát. */
export function playerFrameTime(player: VideoPlayer, mode: "live" | "playback", originMs: number) {
  return cameraFrameTime(mode, originMs, player.currentTime, player.currentLiveTimestamp, player.currentOffsetFromLive);
}

/** Tua tới mốc giờ camera nếu nằm trong đoạn đang tải (false = cần mở luồng mới). */
export function playerSeekTo(player: VideoPlayer, mode: "live" | "playback", originMs: number, timeMs: number) {
  if (!cameraCanSeekLocally(mode, player.isLive, originMs, timeMs, player.duration)) return false;
  player.currentTime = (timeMs - originMs) / 1000;
  return true;
}

const CameraPlayback = forwardRef<CameraPlaybackHandle, Props>(function CameraPlayback({ player, mode, originMs, C, onPlayingChange, onFullscreen, hideVideo }, ref) {
  const [time, setTime] = useState(originMs);
  const handlers = useRef({ onPlayingChange }); handlers.current = { onPlayingChange };
  useEffect(() => { void setAudioModeAsync({ playsInSilentMode: true }).catch(() => {}); }, []);
  useEffect(() => {
    handlers.current.onPlayingChange(player.playing);
    const playing = player.addListener("playingChange", ({ isPlaying }) => handlers.current.onPlayingChange(isPlaying));
    const progress = player.addListener("timeUpdate", (event) => {
      const next = cameraFrameTime(mode, originMs, event.currentTime, event.currentLiveTimestamp, event.currentOffsetFromLive);
      setTime(next);
    });
    return () => { playing.remove(); progress.remove(); };
  }, [player, mode, originMs]);
  useImperativeHandle(ref, () => ({
    currentTimeMs: () => playerFrameTime(player, mode, originMs),
    seekToTime(timeMs) {
      if (!playerSeekTo(player, mode, originMs, timeMs)) return false;
      setTime(timeMs); return true;
    },
    toggle() { if (player.playing) player.pause(); else player.play(); },
  }));
  const date = new Date(time), pad = (n: number) => String(n).padStart(2, "0");
  return (
    <View testID="camera-playback-video" style={styles.frame}>
      {/* Đang mở toàn màn hình: VideoView nằm trong trình phát riêng (một player chỉ gắn một view). */}
      {!hideVideo && <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls={false} contentFit="contain" allowsPictureInPicture />}
      <View pointerEvents="none" style={[styles.pill, { left: 10, top: 10 }]}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: sk(C.primary, "#6FB1FF") }} /><Text style={{ color: sk(C.primary, "#6FB1FF"), fontSize: 12, fontWeight: "700" }}>{mode === "playback" ? "Đang xem lại" : "Trực tiếp"}</Text></View>
      <View pointerEvents="none" style={[styles.pill, { left: 10, bottom: 10 }]}><Text style={{ color: "#F0F6FF", fontSize: 12, fontWeight: "600" }}>{`${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())} · ${pad(date.getDate())}/${pad(date.getMonth() + 1)}`}</Text></View>
      {!!onFullscreen && <Pressable accessibilityRole="button" accessibilityLabel="Xem toàn màn hình" onPress={onFullscreen} style={[styles.pill, { right: 8, bottom: 8, width: 44, height: 44, justifyContent: "center" }]}><Ionicons name="scan-outline" size={23} color="#F0F6FF" /></Pressable>}
    </View>
  );
});
export default CameraPlayback;
const styles = StyleSheet.create({ frame: { width: "100%", aspectRatio: 16 / 9, borderRadius: 12, overflow: "hidden", backgroundColor: "#000" }, pill: { position: "absolute", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: "rgba(2,14,29,0.78)", flexDirection: "row", alignItems: "center", gap: 6 } });
