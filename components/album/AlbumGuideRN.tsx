// Hướng dẫn nhanh màn album ảnh (giống trang ảnh DALI): làm tối nền, khoét sáng phần đang nói tới,
// thẻ chỉ dẫn có thanh tiến độ + Quay lại / Bỏ qua / Tiếp. Màn cha tự cuộn + đo vị trí phần cần chỉ (measure).
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Text } from "@/components/ui/i18nText";

const SEEN_KEY = "pt_album_guide_seen_v1";
const PAD = 6;
const DIM = "rgba(2,6,16,0.66)";

export type GuideStep = { key: string; target?: string; title: string; body: string };
export type GuideRect = { x: number; y: number; w: number; h: number };

export async function albumGuideSeen(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(SEEN_KEY)) === "1";
  } catch {
    return true;
  }
}

export default function AlbumGuideRN({
  open,
  steps,
  measure,
  onClose,
}: {
  open: boolean;
  steps: GuideStep[];
  measure: (target?: string) => Promise<GuideRect | null>;
  onClose: () => void;
}) {
  const { width: W, height: H } = useWindowDimensions();
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<GuideRect | null>(null);
  const [areaH, setAreaH] = useState(H);
  const step = steps[i];
  const last = i === steps.length - 1;

  useEffect(() => {
    if (open) setI(0);
  }, [open]);

  useEffect(() => {
    if (!open || !step) return undefined;
    let alive = true;
    setRect(null);
    measure(step.target).then((r) => alive && setRect(r));
    return () => {
      alive = false;
    };
  }, [open, step, measure]);

  const close = useCallback(() => {
    AsyncStorage.setItem(SEEN_KEY, "1").catch(() => {});
    onClose();
  }, [onClose]);

  if (!open || !step) return null;

  const hx = rect ? Math.max(0, rect.x - PAD) : 0;
  const hy = rect ? Math.max(0, rect.y - PAD) : 0;
  const hw = rect ? Math.min(W - hx, rect.w + PAD * 2) : 0;
  const hh = rect ? rect.h + PAD * 2 : 0;
  // Phần được chỉ nằm nửa dưới → thẻ lên trên, ngược lại thẻ xuống đáy.
  const cardTop = !!rect && rect.y + rect.h / 2 > areaH * 0.55;

  return (
    <View style={StyleSheet.absoluteFill} onLayout={(e) => setAreaH(e.nativeEvent.layout.height)}>
      {/* Lớp tối 4 mảnh quanh phần được làm sáng; chạm vào nền không làm gì */}
      {rect ? (
        <>
          <Pressable style={[styles.dim, { left: 0, right: 0, top: 0, height: hy }]} />
          <Pressable style={[styles.dim, { left: 0, right: 0, top: hy + hh, bottom: 0 }]} />
          <Pressable style={[styles.dim, { left: 0, width: hx, top: hy, height: hh }]} />
          <Pressable style={[styles.dim, { left: hx + hw, right: 0, top: hy, height: hh }]} />
          <View pointerEvents="none" style={[styles.ring, { left: hx, top: hy, width: hw, height: hh }]} />
        </>
      ) : (
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: DIM }]} />
      )}

      <View style={[styles.card, cardTop ? { top: 12 } : { bottom: 16 }]}>
        <View style={styles.headRow}>
          <Text style={styles.label}>{i === 0 ? "HƯỚNG DẪN NHANH" : `BƯỚC ${i + 1}`}</Text>
          <Text style={styles.label}>
            {i + 1}/{steps.length}
          </Text>
        </View>
        <Text style={styles.title}>{step.title}</Text>
        <Text style={styles.body}>{step.body}</Text>
        <View style={styles.footer}>
          <View style={styles.progress}>
            {steps.map((s, n) => (
              <View key={s.key} style={[styles.seg, { backgroundColor: n <= i ? "#fff" : "rgba(255,255,255,0.2)" }]} />
            ))}
          </View>
          {i > 0 ? (
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setI((n) => Math.max(0, n - 1))} style={styles.textBtn}>
              <Text style={styles.textBtnLabel}>Quay lại</Text>
            </Pressable>
          ) : null}
          {!last ? (
            <Pressable accessibilityRole="button" hitSlop={8} onPress={close} style={styles.textBtn}>
              <Text style={styles.textBtnLabel}>Bỏ qua</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" onPress={() => (last ? close() : setI((n) => n + 1))} style={styles.nextBtn}>
            <Text style={styles.nextLabel}>{last ? "Vào xem ảnh" : "Tiếp"}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dim: { position: "absolute", backgroundColor: DIM },
  ring: { position: "absolute", borderRadius: 14, borderWidth: 2, borderColor: "rgba(255,255,255,0.9)" },
  card: {
    position: "absolute",
    left: 14,
    right: 14,
    padding: 16,
    borderRadius: 16,
    backgroundColor: "#0d1a30",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    shadowColor: "#000",
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  headRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  label: { color: "rgba(255,255,255,0.6)", fontSize: 11, fontWeight: "800", letterSpacing: 1.2 },
  title: { color: "#fff", fontSize: 17, fontWeight: "800", lineHeight: 22, marginBottom: 6 },
  body: { color: "rgba(255,255,255,0.78)", fontSize: 14, lineHeight: 21 },
  footer: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 14 },
  progress: { flex: 1, flexDirection: "row", gap: 4, marginRight: 4 },
  seg: { flex: 1, height: 3, borderRadius: 2 },
  textBtn: { paddingHorizontal: 6, paddingVertical: 6 },
  textBtnLabel: { color: "rgba(255,255,255,0.82)", fontWeight: "700", fontSize: 14 },
  nextBtn: { backgroundColor: "#fff", borderRadius: 999, paddingHorizontal: 18, paddingVertical: 8 },
  nextLabel: { color: "#0d1a30", fontWeight: "800", fontSize: 14 },
});
