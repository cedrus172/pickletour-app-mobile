// Dòng thời gian kéo-tua + chụm-để-zoom (như DMSS) dùng chung cho màn cắt và trình phát toàn màn hình.
// Tuỳ chọn: mốc đánh dấu pha hay (markers) và 2 tay cầm chọn đoạn cắt (cutRange).
import React, { useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { Text } from "@/components/ui/i18nText";
import type { ThemeTokens } from "@/hooks/useThemeTokens";

const pad2 = (n: number) => String(n).padStart(2, "0");
const hhmm = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
const clampN = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const VOLT = "#C5F433";
const HANDLE_HIT = 22;

type Props = {
  C: ThemeTokens;
  winStart: Date;
  winMs: number;
  scrubTime: Date;
  rangeEnd: Date;
  onScrub: (t: Date) => void;
  onCommit: (t: Date) => void;
  onZoom: (centerMs: number, newMs: number) => void;
  height?: number;
  markers?: number[];
  onMarkerPress?: (t: number) => void;
  cutRange?: { start: number; end: number } | null;
  onCutRange?: (start: number, end: number) => void;
};

export default function CamTimeline({
  C, winStart, winMs, scrubTime, rangeEnd, onScrub, onCommit, onZoom, height = 78, markers, onMarkerPress, cutRange, onCutRange,
}: Props) {
  const [w, setW] = useState(0);
  const wRef = useRef(0);
  const winRef = useRef({ s: winStart.getTime(), ms: winMs });
  winRef.current = { s: winStart.getTime(), ms: winMs };
  const cb = useRef({ onScrub, onCommit, onZoom, onCutRange, onMarkerPress, cutRange, markers });
  cb.current = { onScrub, onCommit, onZoom, onCutRange, onMarkerPress, cutRange, markers };
  const baseRef = useRef({ ms: winMs, center: winStart.getTime() + winMs / 2 });
  // Kéo bắt đầu gần tay cầm nào thì kéo tay cầm đó, còn lại là tua.
  const dragRef = useRef<"scrub" | "start" | "end">("scrub");

  const xToTimeMs = (x: number) => {
    const ww = Math.max(1, wRef.current);
    return winRef.current.s + (clampN(x, 0, ww) / ww) * winRef.current.ms;
  };
  const msToX = (ms: number) => (wRef.current > 0 ? ((ms - winRef.current.s) / winRef.current.ms) * wRef.current : 0);
  const timeToX = (t: Date | number) => {
    if (w <= 0) return 0;
    return clampN(((+t - winStart.getTime()) / winMs) * w, 0, w);
  };

  // Hàm xử lý chỉ đọc ref → gói trong ref để cử chỉ tạo MỘT lần (tạo lại mỗi lần vẽ làm kéo bị giật).
  const fns = useRef({ panBegin: (_x: number) => {}, panMove: (_x: number, _c: boolean) => {}, tapAt: (_x: number) => {}, pinchBegin: () => {}, pinchUpdate: (_s: number) => {} });
  const panBegin = (x: number) => {
    const r = cb.current.cutRange;
    dragRef.current = "scrub";
    if (r && cb.current.onCutRange) {
      const ds = Math.abs(msToX(r.start) - x);
      const de = Math.abs(msToX(r.end) - x);
      if (Math.min(ds, de) <= HANDLE_HIT) dragRef.current = ds <= de ? "start" : "end";
    }
  };
  const panMove = (x: number, commit: boolean) => {
    const t = xToTimeMs(x);
    const r = cb.current.cutRange;
    if (dragRef.current !== "scrub" && r && cb.current.onCutRange) {
      if (dragRef.current === "start") cb.current.onCutRange(Math.min(t, r.end - 1000), r.end);
      else cb.current.onCutRange(r.start, Math.max(t, r.start + 1000));
      return;
    }
    cb.current.onScrub(new Date(t));
    if (commit) cb.current.onCommit(new Date(t));
  };
  const tapAt = (x: number) => {
    const ms = cb.current.markers || [];
    if (cb.current.onMarkerPress && ms.length) {
      const hit = ms.find((m) => Math.abs(msToX(m) - x) <= 14);
      if (hit !== undefined) { cb.current.onMarkerPress(hit); return; }
    }
    const t = new Date(xToTimeMs(x));
    cb.current.onScrub(t);
    cb.current.onCommit(t);
  };
  const pinchBegin = () => { baseRef.current = { ms: winRef.current.ms, center: winRef.current.s + winRef.current.ms / 2 }; };
  const pinchUpdate = (scale: number) => { cb.current.onZoom(baseRef.current.center, baseRef.current.ms / (scale || 1)); };

  fns.current = { panBegin, panMove, tapAt, pinchBegin, pinchUpdate };
  const gesture = useMemo(() => {
    const onBegin = (x: number) => fns.current.panBegin(x);
    const onMove = (x: number, c: boolean) => fns.current.panMove(x, c);
    const onTap = (x: number) => fns.current.tapAt(x);
    const onPinchBegin = () => fns.current.pinchBegin();
    const onPinch = (sc: number) => fns.current.pinchUpdate(sc);
    const panG = Gesture.Pan()
      .activeOffsetX([-8, 8])
      .onBegin((e) => runOnJS(onBegin)(e.x))
      .onUpdate((e) => runOnJS(onMove)(e.x, false))
      .onEnd((e) => runOnJS(onMove)(e.x, true));
    const tapG = Gesture.Tap().maxDuration(400).onEnd((e) => runOnJS(onTap)(e.x));
    const pinchG = Gesture.Pinch()
      .onBegin(() => runOnJS(onPinchBegin)())
      .onUpdate((e) => runOnJS(onPinch)(e.scale));
    return Gesture.Simultaneous(pinchG, Gesture.Race(panG, tapG));
  }, []);

  // Vạch thời gian: theo giờ nếu cửa sổ rộng, theo 10 phút nếu zoom sâu.
  const stepMs = winMs <= 30 * 60000 ? 5 * 60000 : winMs <= 90 * 60000 ? 10 * 60000 : 3600000;
  const ticks: Date[] = [];
  const first = Math.ceil(winStart.getTime() / stepMs) * stepMs;
  for (let t = first; t <= winStart.getTime() + winMs; t += stepMs) ticks.push(new Date(t));

  const cutX0 = cutRange ? timeToX(cutRange.start) : 0;
  const cutX1 = cutRange ? timeToX(cutRange.end) : 0;

  return (
    <GestureDetector gesture={gesture}>
      <View
        onLayout={(e) => { const width = e.nativeEvent.layout.width; wRef.current = width; setW(width); }}
        style={{ height, borderRadius: 12, borderWidth: 1, overflow: "hidden", backgroundColor: C.field, borderColor: C.border }}
      >
        {!cutRange && <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: timeToX(scrubTime), backgroundColor: C.primarySoft }} />}
        {!cutRange && <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: timeToX(scrubTime), width: Math.max(0, timeToX(rangeEnd) - timeToX(scrubTime)), backgroundColor: C.primarySoft, borderLeftWidth: 1, borderLeftColor: C.primary }} />}
        {ticks.map((tk) => {
          const x = timeToX(tk);
          return (
            <View key={+tk} style={{ position: "absolute", top: 0, bottom: 0, left: x, width: 1, alignItems: "center" }} pointerEvents="none">
              <View style={{ position: "absolute", top: 0, width: 1, height: 10, backgroundColor: C.line }} />
              <Text style={{ position: "absolute", bottom: 6, fontSize: 10, width: 44, textAlign: "center", marginLeft: -22, color: C.muted }}>{hhmm(tk)}</Text>
            </View>
          );
        })}
        {cutRange && (
          <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: cutX0, width: Math.max(2, cutX1 - cutX0), backgroundColor: "rgba(197,244,51,0.22)", borderColor: VOLT, borderTopWidth: 2, borderBottomWidth: 2 }} />
        )}
        {cutRange && [cutX0, cutX1].map((x, i) => (
          <View key={i} pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: x - 7, width: 14, borderRadius: 4, backgroundColor: VOLT, alignItems: "center", justifyContent: "center" }}>
            <View style={{ width: 2, height: 16, borderRadius: 1, backgroundColor: "#0B1B3A" }} />
          </View>
        ))}
        {(markers || []).map((m) => {
          if (m < winStart.getTime() || m > winStart.getTime() + winMs) return null;
          return (
            <View key={m} pointerEvents="none" style={{ position: "absolute", top: 3, left: timeToX(m) - 6, width: 12, height: 12, borderRadius: 6, backgroundColor: "#FFB020", borderWidth: 2, borderColor: "#fff" }} />
          );
        })}
        <View style={{ position: "absolute", top: 0, bottom: 0, left: timeToX(scrubTime), width: 2.5, marginLeft: -1.25, backgroundColor: C.primary }} pointerEvents="none" />
      </View>
    </GestureDetector>
  );
}
