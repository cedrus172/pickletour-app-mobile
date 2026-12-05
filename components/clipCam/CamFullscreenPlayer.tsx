// Trình phát toàn màn hình riêng cho Cắt Cam Sân: xoay ngang, chụm để phóng to góc sân, chạm đúp tua ±10 giây,
// ghi trong lúc xem, lưu pha vừa rồi, cắt bằng 2 tay cầm, đánh dấu pha hay, xem chậm / từng khung hình,
// chụp khung hình, chuyển sân, tỉ số trận và thu nhỏ vào góc (PiP).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { VideoView, type VideoPlayer } from "expo-video";
import * as ScreenOrientation from "expo-screen-orientation";
// Trong Modal xoay ngang, Pressable của react-native không nhận chạm → dùng bản của gesture-handler.
import { Gesture, GestureDetector, GestureHandlerRootView, Pressable, ScrollView } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppModal from "@/components/ui/AppModal";
import { Text } from "@/components/ui/i18nText";
import type { ThemeTokens } from "@/hooks/useThemeTokens";
import CamTimeline from "./CamTimeline";
import { playerFrameTime } from "./CameraPlayback";
import { cameraFrameTime } from "@/utils/clipPlayback";

const P = { cyan: "#12C8EC", volt: "#C5F433", red: "#FF4D67", amber: "#FFB020", text: "#F0F6FF", sub: "#A9C1D9", glass: "rgba(2,14,29,0.72)", line: "rgba(255,255,255,0.16)" };
const SPEEDS = [0.25, 0.5, 1, 2];
const pad2 = (n: number) => String(n).padStart(2, "0");
const hhmmss = (t: number) => { const d = new Date(t); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };
const clampN = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export type CamScore = {
  linked: boolean;
  court?: string;
  match: null | { teamA: string; teamB: string; games: { a: number; b: number }[]; currentGame: number; status: string; code?: string; tournament?: string };
};
export type CamCutResult = { clipId: string; name: string; size?: number };
export type CamCrop = { cx: number; cy: number; zoom: number };

type Props = {
  visible: boolean;
  onClose: () => void;
  C: ThemeTokens;
  player: VideoPlayer;
  hasStream: boolean;
  busy: boolean;
  mode: "live" | "playback";
  originMs: number;
  playing: boolean;
  title: string;
  subtitle: string;
  replayOnly: boolean;
  noRangeCut: boolean;
  nowCap: () => number;
  // dòng thời gian
  winStart: Date;
  winMs: number;
  scrubTime: Date;
  onScrub: (t: Date) => void;
  onCommit: (t: Date) => void;
  onZoom: (centerMs: number, newMs: number) => void;
  // điều khiển
  onTogglePlay: () => void;
  onJump: (seconds: number) => void;
  onGoLive: () => void;
  rec: { active: boolean; seconds: number; busy: boolean };
  onToggleRecord: () => void;
  onSaveLast: (seconds: number) => void;
  onCutRange: (start: number, end: number) => void;
  onPreviewRange: (start: number, end: number) => void;
  job: { busy: boolean; pct: number; text: string; results: CamCutResult[]; error: string };
  onResultSave: (r: CamCutResult) => void;
  onResultShare: (r: CamCutResult) => void;
  onResultLink?: (r: CamCutResult, layout: "wide" | "tall") => void;
  onResultVar?: (r: CamCutResult) => void;
  onDismissResult: () => void;
  marks: number[];
  onAddMark: (t: number) => void;
  onRemoveMark: (t: number) => void;
  onCutMark: (t: number) => void;
  onSnapshot: (t: number) => void;
  snapshotBusy: boolean;
  onPrevChannel?: () => void;
  onNextChannel?: () => void;
  onMultiView?: () => void;
  score?: CamScore | null;
  onCropChange: (crop: CamCrop) => void;
  toast?: string;
};

function ScoreChip({ score }: { score: CamScore }) {
  const m = score.match;
  if (!m) return null;
  const won = m.games.reduce((acc, g, i) => (i < m.games.length - 1 || m.status === "finished" ? (g.a > g.b ? [acc[0] + 1, acc[1]] : g.b > g.a ? [acc[0], acc[1] + 1] : acc) : acc), [0, 0]);
  const cur = m.games[m.games.length - 1] || { a: 0, b: 0 };
  return (
    <View style={[s.glass, { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12 }]}>
      <View style={{ maxWidth: 150 }}>
        <Text numberOfLines={1} style={{ color: P.text, fontSize: 12, fontWeight: "700" }}>{m.teamA}</Text>
        <Text numberOfLines={1} style={{ color: P.text, fontSize: 12, fontWeight: "700" }}>{m.teamB}</Text>
      </View>
      <View style={{ alignItems: "center" }}>
        <Text style={{ color: P.sub, fontSize: 11, fontWeight: "700" }}>{won[0]}</Text>
        <Text style={{ color: P.sub, fontSize: 11, fontWeight: "700" }}>{won[1]}</Text>
      </View>
      <View style={{ alignItems: "center", backgroundColor: P.volt, borderRadius: 6, paddingHorizontal: 6 }}>
        <Text style={{ color: "#0B1B3A", fontSize: 13, fontWeight: "900" }}>{cur.a}</Text>
        <Text style={{ color: "#0B1B3A", fontSize: 13, fontWeight: "900" }}>{cur.b}</Text>
      </View>
    </View>
  );
}

function Btn({ icon, label, onPress, color = P.text, bg, disabled, active, onLongPress, size = 19 }: {
  icon: any; label?: string; onPress: () => void; color?: string; bg?: string; disabled?: boolean; active?: boolean; onLongPress?: () => void; size?: number;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      hitSlop={6}
      style={[s.btn, { backgroundColor: bg || (active ? "rgba(18,200,236,0.25)" : P.glass), borderColor: active ? P.cyan : P.line, opacity: disabled ? 0.45 : 1 }]}
    >
      <Ionicons name={icon} size={size} color={color} />
      {!!label && <Text numberOfLines={1} style={{ color, fontSize: 10, fontWeight: "700", marginTop: 1 }}>{label}</Text>}
    </Pressable>
  );
}

export default function CamFullscreenPlayer(props: Props) {
  const { visible, onClose } = props;
  // Khoá xoay ngang khi mở, trả về dọc khi đóng.
  useEffect(() => {
    if (!visible) return;
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, [visible]);
  return (
    <AppModal visible={visible} animationType="fade" onRequestClose={onClose} supportedOrientations={["landscape-left", "landscape-right", "portrait"]} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#000" }}>
        {visible && <PlayerBody {...props} />}
      </GestureHandlerRootView>
    </AppModal>
  );
}

function PlayerBody(p: Props) {
  const { width: W, height: H } = useWindowDimensions();
  // Vị trí tuyệt đối không tự né tai thỏ/Dynamic Island khi xoay ngang → cộng vùng an toàn bằng tay.
  const ins = useSafeAreaInsets();
  const L = ins.left + 8;
  const R = ins.right + 8;
  const T = Math.max(ins.top, 6);
  const B = Math.max(ins.bottom, 4);
  const videoRef = useRef<VideoView>(null);
  const [controls, setControls] = useState(true);
  const [time, setTime] = useState(() => playerFrameTime(p.player, p.mode, p.originMs));
  const [speed, setSpeed] = useState(p.player.playbackRate || 1);
  const [cutMode, setCutMode] = useState(false);
  const [cut, setCut] = useState<{ start: number; end: number } | null>(null);
  const [panel, setPanel] = useState<null | "replay" | "marks" | "link">(null);
  const [linkFor, setLinkFor] = useState<CamCutResult | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Mốc giờ đang xem (liên tục).
  useEffect(() => {
    setTime(playerFrameTime(p.player, p.mode, p.originMs));
    const sub = p.player.addListener("timeUpdate", (e) => {
      setTime(cameraFrameTime(p.mode, p.originMs, e.currentTime, e.currentLiveTimestamp, e.currentOffsetFromLive));
    });
    return () => sub.remove();
  }, [p.player, p.mode, p.originMs]);
  // Kéo dòng thời gian: con trỏ theo ngón tay (state cục bộ, không bắt màn phía sau vẽ lại từng bước).
  // Thả tay → mở luồng mới tại mốc đó; giữ con trỏ ở mốc mới tới khi video phát tới đó (tối đa 8 giây).
  const [dragT, setDragT] = useState<number | null>(null);
  const [hold, setHold] = useState<{ t: number; until: number } | null>(null);
  useEffect(() => {
    if (hold && (Math.abs(time - hold.t) < 3000 || Date.now() > hold.until)) setHold(null);
  }, [time, hold]);
  const shownT = dragT ?? hold?.t ?? time;
  const commitAt = useCallback((t: Date) => {
    setDragT(null);
    setHold({ t: +t, until: Date.now() + 8000 });
    p.onCommit(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.onCommit]);

  // Dòng thời gian trượt theo giờ đang xem (khung đang xem luôn nằm trong cửa sổ).
  const winS = p.winStart.getTime();
  useEffect(() => {
    if (cutMode || dragT !== null || hold) return;
    if (time < winS || time > winS + p.winMs * 0.95) p.onZoom(time, p.winMs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Math.floor(time / 2000), winS, p.winMs, cutMode, dragT, hold]);
  // Luồng mới (trực tiếp) không chạy nhanh được → về 1×.
  useEffect(() => {
    if (p.mode === "live" && speed > 1) { setSpeed(1); p.player.playbackRate = 1; }
  }, [p.mode, speed, p.player]);

  // Tự ẩn điều khiển sau 4 giây khi đang phát.
  const bump = useCallback(() => {
    setControls(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControls(false), 4500);
  }, []);
  useEffect(() => {
    if (!p.playing || cutMode || panel || p.job.busy || p.job.results.length) { if (hideTimer.current) clearTimeout(hideTimer.current); setControls(true); return; }
    bump();
    return () => { if (hideTimer.current) clearTimeout(hideTimer.current); };
  }, [p.playing, cutMode, panel, p.job.busy, p.job.results.length, bump]);

  // ── Phóng to / kéo khung hình ──
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);
  const vw = Math.min(W, (H * 16) / 9);
  const vh = (vw * 9) / 16;
  const reportCrop = useCallback((sc: number, x: number, y: number) => {
    setZoomed(sc > 1.02);
    p.onCropChange({ zoom: sc, cx: clampN(0.5 - x / (sc * vw), 0, 1), cy: clampN(0.5 - y / (sc * vh), 0, 1) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vw, vh, p.onCropChange]);
  const clampT = (v: number, sc: number, dim: number) => {
    "worklet";
    const lim = ((sc - 1) * dim) / 2;
    return Math.max(-lim, Math.min(lim, v));
  };
  const jumpSide = (x: number) => { p.onJump(x < W / 2 ? -10 : 10); bump(); };
  const toggleControls = () => setControls((v) => { if (!v) bump(); return !v; });
  const swipe = (dir: "prev" | "next") => { if (dir === "prev") p.onPrevChannel?.(); else p.onNextChannel?.(); };
  // Cử chỉ tạo MỘT lần theo kích thước màn (tạo lại mỗi lần vẽ — 2 lần/giây theo giờ video — làm giật).
  const fns = useRef({ jumpSide, toggleControls, swipe, reportCrop });
  fns.current = { jumpSide, toggleControls, swipe, reportCrop };
  const gesture = useMemo(() => {
    const onJumpSide = (x: number) => fns.current.jumpSide(x);
    const onToggle = () => fns.current.toggleControls();
    const onSwipe = (d: "prev" | "next") => fns.current.swipe(d);
    const onCrop = (sc: number, x: number, y: number) => fns.current.reportCrop(sc, x, y);
    const pinch = Gesture.Pinch()
      .onUpdate((e) => {
        const sc = Math.max(1, Math.min(6, savedScale.value * e.scale));
        scale.value = sc;
        tx.value = clampT(tx.value, sc, W);
        ty.value = clampT(ty.value, sc, H);
      })
      .onEnd(() => {
        savedScale.value = scale.value;
        savedTx.value = tx.value;
        savedTy.value = ty.value;
        runOnJS(onCrop)(scale.value, tx.value, ty.value);
      });
    const pan = Gesture.Pan()
      .minPointers(1)
      .averageTouches(true)
      .onUpdate((e) => {
        if (scale.value <= 1.01) return;
        tx.value = clampT(savedTx.value + e.translationX, scale.value, W);
        ty.value = clampT(savedTy.value + e.translationY, scale.value, H);
      })
      .onEnd((e) => {
        // Không phóng to: vuốt NHANH và đủ xa theo chiều ngang mới đổi sân (kéo chậm / kéo nhầm không đổi).
        if (scale.value <= 1.01 && Math.abs(e.velocityX) > 1500 && Math.abs(e.translationX) > 90 && Math.abs(e.translationY) < 70) {
          runOnJS(onSwipe)(e.translationX < 0 ? "next" : "prev");
        }
        savedTx.value = tx.value;
        savedTy.value = ty.value;
        if (scale.value > 1.01) runOnJS(onCrop)(scale.value, tx.value, ty.value);
      });
    const doubleTap = Gesture.Tap().numberOfTaps(2).maxDelay(260).onEnd((e) => runOnJS(onJumpSide)(e.x));
    const singleTap = Gesture.Tap().onEnd(() => runOnJS(onToggle)());
    return Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(doubleTap, singleTap));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [W, H]);
  const vidStyle = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }] }));
  const resetZoom = () => {
    scale.value = withTiming(1); tx.value = withTiming(0); ty.value = withTiming(0);
    savedScale.value = 1; savedTx.value = 0; savedTy.value = 0;
    reportCrop(1, 0, 0);
  };

  // Sang sân khác → bỏ phóng to của sân cũ.
  useEffect(() => {
    scale.value = 1; tx.value = 0; ty.value = 0; savedScale.value = 1; savedTx.value = 0; savedTy.value = 0;
    reportCrop(1, 0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.title]);

  // ── Tốc độ / từng khung hình ──
  const cycleSpeed = () => {
    const opts = p.mode === "live" ? SPEEDS.filter((x) => x <= 1) : SPEEDS;
    const next = opts[(opts.indexOf(speed) + 1) % opts.length] ?? 1;
    p.player.preservesPitch = true;
    p.player.playbackRate = next;
    setSpeed(next);
  };
  const stepFrame = (dir: 1 | -1) => {
    if (p.player.playing) p.player.pause();
    p.player.seekBy(dir * 0.04);
  };

  // ── Cắt bằng tay cầm ──
  const openCut = () => {
    if (p.noRangeCut) return;
    const end = Math.min(time + 10_000, p.nowCap());
    setCut({ start: end - 25_000, end });
    setCutMode(true);
    // Phóng dòng thời gian còn 5 phút để kéo tay cầm chính xác tới từng giây.
    p.onZoom(end - 10_000, 5 * 60_000);
    setPanel(null);
  };
  const cutLen = cut ? Math.round((cut.end - cut.start) / 1000) : 0;

  const startPip = async () => {
    try {
      await videoRef.current?.startPictureInPicture();
    } catch {
      Alert.alert("Thu nhỏ video", "Tính năng xem thu nhỏ ở góc màn hình cần cập nhật app bản mới trên App Store / CH Play.");
    }
  };

  const res = p.job.results;
  const showCtl = controls || cutMode || !!panel;

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill}>
          <Animated.View style={[StyleSheet.absoluteFill, vidStyle]}>
            <VideoView ref={videoRef} player={p.player} style={StyleSheet.absoluteFill} nativeControls={false} contentFit="contain" allowsPictureInPicture />
          </Animated.View>
          {(!p.hasStream || p.busy) && (
            <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]} pointerEvents="none">
              <ActivityIndicator color="#fff" size="large" />
            </View>
          )}
        </View>
      </GestureDetector>

      {/* Chạm vào nút/bảng nào cũng giữ điều khiển hiện (không tự ẩn giữa chừng). */}
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none" onTouchStart={bump}>
        {/* Thanh trên */}
        {showCtl && (
          <View style={[s.topBar, { top: T, left: L, right: R }]} pointerEvents="box-none">
            <Btn icon="close" label="Đóng" onPress={p.onClose} />
            {!!p.onPrevChannel && <Btn icon="chevron-back" label="Sân trước" onPress={p.onPrevChannel} />}
            <View style={{ flexShrink: 1, marginHorizontal: 6 }}>
              <Text numberOfLines={1} style={{ color: P.text, fontWeight: "800", fontSize: 15 }}>{p.title}</Text>
              <Text numberOfLines={1} style={{ color: P.sub, fontSize: 11.5 }}>{p.subtitle}</Text>
            </View>
            {!!p.onNextChannel && <Btn icon="chevron-forward" label="Sân sau" onPress={p.onNextChannel} />}
            <View style={{ flex: 1 }} />
            {p.score?.match ? <ScoreChip score={p.score} /> : null}
            <Pressable onPress={p.mode === "playback" && !p.replayOnly ? p.onGoLive : undefined} style={[s.glass, s.badge]}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.mode === "live" ? P.red : P.cyan }} />
              <Text style={{ color: P.text, fontSize: 12, fontWeight: "800" }}>{p.mode === "live" ? "TRỰC TIẾP" : "XEM LẠI · về trực tiếp"}</Text>
            </Pressable>
            <View style={[s.glass, s.badge]}><Text style={{ color: P.text, fontSize: 13, fontWeight: "800" }}>{hhmmss(shownT)}</Text></View>
            {!!p.onMultiView && <Btn icon="grid-outline" label="Nhiều sân" onPress={p.onMultiView} />}
            <Btn icon="albums-outline" label="Thu nhỏ" onPress={startPip} />
          </View>
        )}

        {/* Đang ghi */}
        {p.rec.active && (
          <View style={[s.glass, s.recPill]}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: P.red }} />
            <Text style={{ color: P.text, fontWeight: "800" }}>{`Đang ghi ${pad2(Math.floor(p.rec.seconds / 60))}:${pad2(p.rec.seconds % 60)}`}</Text>
          </View>
        )}

        {/* Nút giữa */}
        {showCtl && !cutMode && !panel && (
          <View style={s.center} pointerEvents="box-none">
            <Pressable accessibilityLabel="Lùi 10 giây" onPress={() => { p.onJump(-10); bump(); }} style={s.roundSm}><Ionicons name="play-back" size={24} color={P.text} /><Text style={s.roundTxt}>10</Text></Pressable>
            <Pressable accessibilityLabel={p.playing ? "Tạm dừng" : "Phát"} onPress={() => { p.onTogglePlay(); bump(); }} style={s.roundLg}>
              {p.busy ? <ActivityIndicator color="#fff" /> : <Ionicons name={p.playing ? "pause" : "play"} size={38} color={P.text} />}
            </Pressable>
            <Pressable accessibilityLabel="Tiến 10 giây" onPress={() => { p.onJump(10); bump(); }} style={s.roundSm}><Ionicons name="play-forward" size={24} color={P.text} /><Text style={s.roundTxt}>10</Text></Pressable>
          </View>
        )}

        {/* Cột phải: công cụ */}
        {showCtl && !cutMode && (
          <View style={[s.rightCol, { right: R, top: T + 58, bottom: B + 64 }]} pointerEvents="box-none">
            {!p.replayOnly && <Btn icon={p.rec.active ? "stop" : "radio-button-on"} label={p.rec.active ? "Dừng ghi" : "Ghi"} color={p.rec.active ? "#fff" : P.red} bg={p.rec.active ? P.red : undefined} disabled={p.rec.busy} onPress={p.onToggleRecord} />}
            {!p.noRangeCut && <Btn icon="flash" label="Lưu pha" color={P.volt} active={panel === "replay"} onPress={() => setPanel(panel === "replay" ? null : "replay")} />}
            {!p.noRangeCut && <Btn icon="cut" label="Cắt" onPress={openCut} />}
            <Btn icon="bookmark" label="Đánh dấu" color={P.amber} onPress={() => p.onAddMark(time)} onLongPress={() => setPanel("marks")} />
            {!p.noRangeCut && <Btn icon="camera" label="Chụp" disabled={p.snapshotBusy} onPress={() => p.onSnapshot(time)} />}
          </View>
        )}

        {/* Cột trái: tốc độ + từng khung hình + phóng to */}
        {showCtl && !cutMode && !panel && (
          <View style={[s.leftCol, { left: L, top: T + 58, bottom: B + 64 }]} pointerEvents="box-none">
            <Btn icon="speedometer-outline" label={`${speed}×`} active={speed !== 1} onPress={cycleSpeed} />
            <Btn icon="play-skip-back-outline" label="−1 khung" onPress={() => stepFrame(-1)} />
            <Btn icon="play-skip-forward-outline" label="+1 khung" onPress={() => stepFrame(1)} />
            <Btn icon="list" label={`Mốc (${p.marks.length})`} onPress={() => setPanel("marks")} />
            {zoomed && <Btn icon="contract-outline" label="Bỏ phóng" onPress={resetZoom} />}
          </View>
        )}

        {/* Bảng: lưu pha vừa rồi */}
        {panel === "replay" && (
          <View style={[s.glass, s.panel, { right: R + 70, top: T + 58 }]}>
            <Text style={s.panelTitle}>⚡ Lưu pha vừa rồi</Text>
            <Text style={s.panelSub}>{`Lấy đoạn ngay trước ${hhmmss(time)}`}</Text>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
              {[30, 60, 120].map((sec) => (
                <Pressable key={sec} disabled={p.job.busy} onPress={() => { setPanel(null); p.onSaveLast(sec); }} style={[s.chip, { opacity: p.job.busy ? 0.5 : 1 }]}>
                  <Text style={{ color: "#0B1B3A", fontWeight: "900" }}>{sec < 60 ? `${sec} giây` : `${sec / 60} phút`}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {/* Bảng: mốc đã đánh dấu */}
        {panel === "marks" && (
          <View style={[s.glass, s.panel, { maxHeight: H - T - B - 130, width: 330, left: L + 70, right: undefined, top: T + 58 }]}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={[s.panelTitle, { flex: 1 }]}>🔖 Pha đã đánh dấu</Text>
              <Pressable onPress={() => setPanel(null)} hitSlop={10}><Ionicons name="close" size={20} color={P.text} /></Pressable>
            </View>
            {!p.marks.length ? (
              <Text style={[s.panelSub, { marginTop: 8 }]}>Bấm “Đánh dấu” khi thấy pha hay — mốc hiện lên dòng thời gian.</Text>
            ) : (
              <ScrollView style={{ marginTop: 8 }}>
                {[...p.marks].reverse().map((m) => (
                  <View key={m} style={s.markRow}>
                    <Text style={{ color: P.text, fontWeight: "800", flex: 1 }}>{hhmmss(m)}</Text>
                    <Pressable onPress={() => { setPanel(null); commitAt(new Date(m - 5000)); }} style={s.markBtn}><Ionicons name="play" size={15} color={P.text} /></Pressable>
                    {!p.noRangeCut && <Pressable disabled={p.job.busy} onPress={() => { setPanel(null); p.onCutMark(m); }} style={[s.markBtn, { backgroundColor: P.volt }]}><Ionicons name="cut" size={15} color="#0B1B3A" /></Pressable>}
                    <Pressable onPress={() => p.onRemoveMark(m)} style={s.markBtn}><Ionicons name="trash-outline" size={15} color={P.red} /></Pressable>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        )}

        {/* Tiến trình cắt / kết quả */}
        {(p.job.busy || !!p.job.error) && (
          <View style={[s.glass, s.jobPill]}>
            {p.job.busy ? <ActivityIndicator color={P.cyan} size="small" /> : <Ionicons name="alert-circle" size={18} color={P.red} />}
            <Text numberOfLines={1} style={{ color: P.text, fontWeight: "700", flexShrink: 1 }}>{p.job.busy ? `${p.job.text || "Đang cắt…"}${p.job.pct > 0 ? ` · ${p.job.pct}%` : ""}` : p.job.error}</Text>
            {!p.job.busy && <Pressable onPress={p.onDismissResult} hitSlop={10}><Ionicons name="close" size={18} color={P.text} /></Pressable>}
          </View>
        )}
        {!p.job.busy && res.length > 0 && !panel && (
          <View style={[s.glass, s.resultCard]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="checkmark-circle" size={20} color={P.volt} />
              <Text numberOfLines={1} style={{ color: P.text, fontWeight: "800", flex: 1 }}>{res.length > 1 ? `Đã cắt ${res.length} file` : "Đã cắt xong clip"}</Text>
              <Pressable onPress={p.onDismissResult} hitSlop={10}><Ionicons name="close" size={20} color={P.text} /></Pressable>
            </View>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
              <Pressable onPress={() => p.onResultSave(res[0])} style={s.resBtn}><Ionicons name="download-outline" size={16} color="#0B1B3A" /><Text style={s.resTxt}>Lưu vào Ảnh</Text></Pressable>
              <Pressable onPress={() => p.onResultShare(res[0])} style={s.resBtn}><Ionicons name="share-social" size={16} color="#0B1B3A" /><Text style={s.resTxt}>Chia sẻ</Text></Pressable>
              {!!p.onResultLink && <Pressable onPress={() => { setLinkFor(res[0]); setPanel("link"); }} style={s.resBtn}><Ionicons name="link" size={16} color="#0B1B3A" /><Text style={s.resTxt}>Link + màn kết</Text></Pressable>}
              {!!p.onResultVar && <Pressable onPress={() => p.onResultVar?.(res[0])} style={[s.resBtn, { backgroundColor: P.volt }]}><Ionicons name="sparkles" size={16} color="#0B1B3A" /><Text style={s.resTxt}>Gửi VAR</Text></Pressable>}
            </View>
          </View>
        )}
        {panel === "link" && linkFor && (
          <View style={[s.glass, s.panel, { width: 360, right: R + 70, top: T + 58 }]}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={[s.panelTitle, { flex: 1 }]}>🎬 Clip kèm màn kết + link chia sẻ</Text>
              <Pressable onPress={() => setPanel(null)} hitSlop={10}><Ionicons name="close" size={20} color={P.text} /></Pressable>
            </View>
            <Text style={s.panelSub}>Lưu lên storage.pickletour.vn, link dùng lâu dài. Khổ dọc cắt quanh vùng bạn đang phóng to.</Text>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
              <Pressable onPress={() => { setPanel(null); p.onResultLink?.(linkFor, "wide"); }} style={[s.resBtn, { flex: 1, justifyContent: "center" }]}><Ionicons name="tablet-landscape-outline" size={16} color="#0B1B3A" /><Text style={s.resTxt}>Khổ ngang</Text></Pressable>
              <Pressable onPress={() => { setPanel(null); p.onResultLink?.(linkFor, "tall"); }} style={[s.resBtn, { flex: 1, justifyContent: "center", backgroundColor: P.volt }]}><Ionicons name="phone-portrait-outline" size={16} color="#0B1B3A" /><Text style={s.resTxt}>Khổ dọc 9:16</Text></Pressable>
            </View>
          </View>
        )}

        {!!p.toast && (
          <View style={[s.glass, s.toast]} pointerEvents="none"><Text style={{ color: P.text, fontWeight: "700" }}>{p.toast}</Text></View>
        )}

        {/* Thanh dưới: dòng thời gian (+ chế độ cắt) */}
        {showCtl && (
          <View style={[s.bottom, { left: L, right: R, bottom: B }]} pointerEvents="box-none">
            {cutMode && cut && (
              <View style={[s.glass, s.cutBar]}>
                <Text style={{ color: P.text, fontWeight: "800" }}>{`${hhmmss(cut.start)} → ${hhmmss(cut.end)}`}<Text style={{ color: P.sub, fontWeight: "500" }}>{`  (${cutLen} giây)`}</Text></Text>
                <View style={{ flex: 1 }} />
                <Pressable onPress={() => setCut({ start: Math.min(time, cut.end - 1000), end: cut.end })} style={s.cutChip}><Text style={s.cutChipTxt}>Đầu = đang xem</Text></Pressable>
                <Pressable onPress={() => setCut({ start: cut.start, end: Math.max(Math.min(time, p.nowCap()), cut.start + 1000) })} style={s.cutChip}><Text style={s.cutChipTxt}>Cuối = đang xem</Text></Pressable>
                <Pressable onPress={() => p.onPreviewRange(cut.start, cut.end)} style={s.cutChip}><Ionicons name="eye-outline" size={15} color={P.text} /></Pressable>
                <Pressable disabled={p.job.busy || cutLen <= 0} onPress={() => { setCutMode(false); p.onCutRange(cut.start, cut.end); }} style={[s.cutChip, { backgroundColor: P.volt, borderColor: P.volt }]}><Text style={[s.cutChipTxt, { color: "#0B1B3A" }]}>✂ Cắt</Text></Pressable>
                <Pressable onPress={() => setCutMode(false)} style={s.cutChip}><Text style={s.cutChipTxt}>Huỷ</Text></Pressable>
              </View>
            )}
            <CamTimeline
              C={{ ...p.C, field: "rgba(2,14,29,0.78)", border: P.line, primary: P.cyan, primarySoft: "rgba(18,200,236,0.18)", line: P.line, muted: P.sub }}
              height={52}
              winStart={p.winStart}
              winMs={p.winMs}
              scrubTime={new Date(shownT)}
              rangeEnd={new Date(shownT)}
              onScrub={(t) => setDragT(Math.min(+t, p.nowCap()))}
              onCommit={(t) => { commitAt(new Date(Math.min(+t, p.nowCap()))); bump(); }}
              onZoom={p.onZoom}
              markers={p.marks}
              onMarkerPress={(m) => commitAt(new Date(m - 5000))}
              cutRange={cutMode ? cut : null}
              onCutRange={(a, b) => setCut({ start: a, end: Math.min(b, p.nowCap()) })}
            />
          </View>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  glass: { backgroundColor: P.glass, borderWidth: 1, borderColor: P.line },
  btn: { minWidth: 56, height: 44, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  topBar: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 8 },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 12, paddingHorizontal: 10, height: 36 },
  center: { position: "absolute", left: 0, right: 0, top: "38%", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 46 },
  roundSm: { width: 64, height: 64, borderRadius: 32, backgroundColor: P.glass, borderWidth: 1, borderColor: P.line, alignItems: "center", justifyContent: "center" },
  roundLg: { width: 84, height: 84, borderRadius: 42, backgroundColor: "rgba(2,14,29,0.6)", borderWidth: 1, borderColor: P.line, alignItems: "center", justifyContent: "center" },
  roundTxt: { color: P.text, fontSize: 10, fontWeight: "800", marginTop: 1 },
  rightCol: { position: "absolute", justifyContent: "center", gap: 6 },
  leftCol: { position: "absolute", justifyContent: "center", gap: 6 },
  bottom: { position: "absolute", gap: 6 },
  panel: { position: "absolute", right: 80, top: 70, borderRadius: 16, padding: 14, width: 300 },
  panelTitle: { color: P.text, fontWeight: "900", fontSize: 15 },
  panelSub: { color: P.sub, fontSize: 12, marginTop: 4 },
  chip: { flex: 1, alignItems: "center", paddingVertical: 11, borderRadius: 12, backgroundColor: P.volt },
  markRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: P.line },
  markBtn: { width: 34, height: 30, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.1)" },
  recPill: { position: "absolute", top: 66, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  jobPill: { position: "absolute", bottom: 84, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, maxWidth: "70%" },
  resultCard: { position: "absolute", bottom: 84, alignSelf: "center", borderRadius: 16, padding: 12, maxWidth: 520 },
  resBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: P.cyan, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  resTxt: { color: "#0B1B3A", fontWeight: "800", fontSize: 13 },
  toast: { position: "absolute", top: 70, alignSelf: "center", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  cutBar: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7 },
  cutChip: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: P.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  cutChipTxt: { color: P.text, fontWeight: "800", fontSize: 12.5 },
});
