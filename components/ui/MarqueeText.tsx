// Chữ chạy (marquee) dùng chung: CHỈ chạy khi chữ dài hơn chỗ hiển thị, còn vừa
// thì đứng yên như Text thường (1 dòng). Dừng ~1.5 giây ở đầu mỗi vòng để đọc phần
// đầu. Máy bật "Giảm chuyển động" → không chạy, chữ xuống dòng cho đủ.
// Bố cục (flex, margin, width…) truyền qua `containerStyle`; `style` chỉ cho chữ.
import React, { memo, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { Text } from "@/components/ui/i18nText";

type Props = {
  children?: React.ReactNode;
  style?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  /** px/giây */
  speed?: number;
  gap?: number;
  delayMs?: number;
  maxFontSizeMultiplier?: number;
  testID?: string;
};

// Thuộc tính bố cục không được để trên chữ đo/chạy (vd flex:1 làm chữ giãn hết chỗ).
const LAYOUT_KEYS = [
  "flex",
  "flexGrow",
  "flexShrink",
  "flexBasis",
  "alignSelf",
  "width",
  "minWidth",
  "maxWidth",
  "margin",
  "marginTop",
  "marginBottom",
  "marginLeft",
  "marginRight",
  "marginHorizontal",
  "marginVertical",
  "marginStart",
  "marginEnd",
  "position",
  "top",
  "left",
  "right",
  "bottom",
] as const;

function splitStyle(style: StyleProp<TextStyle>) {
  const flat = (StyleSheet.flatten(style) || {}) as Record<string, unknown>;
  const text: Record<string, unknown> = {};
  const layout: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(flat)) {
    if ((LAYOUT_KEYS as readonly string[]).includes(k)) layout[k] = v;
    else text[k] = v;
  }
  return { text: text as TextStyle, layout: layout as ViewStyle };
}

let reduceMotionCached = false;
AccessibilityInfo.isReduceMotionEnabled?.()
  .then((v) => {
    reduceMotionCached = !!v;
  })
  .catch(() => {});

function MarqueeText({
  children,
  style,
  containerStyle,
  speed = 35,
  gap = 36,
  delayMs = 1500,
  maxFontSizeMultiplier,
  testID,
}: Props) {
  const [boxW, setBoxW] = useState(0);
  const [textW, setTextW] = useState(0);
  const [reduced, setReduced] = useState(reduceMotionCached);
  const x = useRef(new Animated.Value(0)).current;
  const { text: textStyle, layout } = splitStyle(style);

  useEffect(() => {
    const sub = AccessibilityInfo.addEventListener?.("reduceMotionChanged", (v) => {
      reduceMotionCached = !!v;
      setReduced(!!v);
    });
    return () => sub?.remove?.();
  }, []);

  const overflow = !reduced && boxW > 0 && textW > boxW + 1;

  useEffect(() => {
    x.stopAnimation();
    x.setValue(0);
    if (!overflow) return undefined;
    const dist = textW + gap;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delayMs),
        Animated.timing(x, {
          toValue: -dist,
          duration: (dist / Math.max(speed, 1)) * 1000,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
        Animated.timing(x, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [overflow, textW, gap, speed, delayMs, x]);

  if (reduced) {
    return (
      <View style={[layout, containerStyle]} testID={testID}>
        <Text style={textStyle} maxFontSizeMultiplier={maxFontSizeMultiplier}>
          {children}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[styles.box, layout, containerStyle]}
      onLayout={(e) => setBoxW(Math.floor(e.nativeEvent.layout.width))}
      testID={testID}
    >
      {/* Bản đo: nằm ngoài luồng, rộng thoải mái để chữ không bị xuống dòng/cắt. */}
      <View style={styles.measure} pointerEvents="none" importantForAccessibility="no-hide-descendants">
        <Text
          style={textStyle}
          numberOfLines={1}
          maxFontSizeMultiplier={maxFontSizeMultiplier}
          onLayout={(e) => setTextW(Math.ceil(e.nativeEvent.layout.width))}
        >
          {children}
        </Text>
      </View>
      {overflow ? (
        <Animated.View
          style={[styles.track, { width: textW * 2 + gap, transform: [{ translateX: x }] }]}
        >
          <Text
            style={[textStyle, { width: textW }]}
            numberOfLines={1}
            maxFontSizeMultiplier={maxFontSizeMultiplier}
          >
            {children}
          </Text>
          <View style={{ width: gap }} />
          <Text
            style={[textStyle, { width: textW }]}
            numberOfLines={1}
            maxFontSizeMultiplier={maxFontSizeMultiplier}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {children}
          </Text>
        </Animated.View>
      ) : (
        <Text style={textStyle} numberOfLines={1} maxFontSizeMultiplier={maxFontSizeMultiplier}>
          {children}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: "hidden", minWidth: 0 },
  measure: {
    position: "absolute",
    top: 0,
    left: 0,
    width: 4000,
    flexDirection: "row",
    alignItems: "flex-start",
    opacity: 0,
  },
  track: { flexDirection: "row" },
});

export default memo(MarqueeText);
