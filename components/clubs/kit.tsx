// components/clubs/kit.tsx
// Bộ thành phần giao diện dùng chung cho mọi màn Câu lạc bộ (mẫu đã duyệt: docs/mockups/clb-*.png).
// Màu lấy từ useThemeTokens() nên tự theo V3 Sáng / V3 Tối / V2 — KHÔNG viết cứng mã màu ở màn hình.
import React, { useMemo } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  TextStyle,
  TouchableOpacity,
  View,
  ViewStyle,
} from "react-native";
import { Image as ExpoImage } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@/components/ui/i18nText";
import { normalizeUrl } from "@/utils/normalizeUri";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeTokens, ThemeTokens } from "@/hooks/useThemeTokens";

export type IconName = React.ComponentProps<typeof Ionicons>["name"];

/** Chữ trên nền xanh chanh (nút nhấn mạnh). */
export const VOLT_INK = "#12300A";
export const RADIUS = { card: 22, btn: 14, pill: 999, field: 14 };

/** Màu dẫn xuất cho màn CLB. */
export function useClubKit() {
  const C = useThemeTokens();
  return useMemo(() => {
    const K = {
      bg: C.bg,
      card: C.card,
      cardAlt: C.cardAlt,
      field: C.field,
      border: C.border,
      line: C.line,
      text: C.text,
      text2: C.text2,
      sub: C.sub,
      muted: C.muted,
      accent: C.primary,
      accentSoft: C.primarySoft,
      onAccent: C.onPrimary,
      volt: C.volt,
      voltInk: C.isV3 ? "#FFFFFF" : VOLT_INK,
      green: C.greenText,
      greenSoft: C.greenSoft,
      red: C.redText,
      redSoft: C.redSoft,
      overlay: C.overlay,
      light: !!C.isV3,
    };
    return { C, K };
  }, [C]);
}
export type ClubKit = ReturnType<typeof useClubKit>["K"];

/* ───────── Thẻ ───────── */
export function KCard({
  children,
  style,
  pad = 16,
  onPress,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  pad?: number;
  onPress?: () => void;
}) {
  const { K } = useClubKit();
  const base: ViewStyle = {
    backgroundColor: K.card,
    borderRadius: RADIUS.card,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: K.border,
    padding: pad,
  };
  if (onPress) {
    return (
      <TouchableOpacity activeOpacity={0.85} onPress={onPress} style={[base, style]}>
        {children}
      </TouchableOpacity>
    );
  }
  return <View style={[base, style]}>{children}</View>;
}

/* ───────── Tiêu đề mục ───────── */
export function KSectionTitle({
  title,
  count,
  action,
  onAction,
  style,
}: {
  title: string;
  count?: number | string | null;
  action?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { K } = useClubKit();
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", marginBottom: 10 }, style]}>
      <Text style={{ color: K.text, fontSize: 17, fontWeight: "800" }}>{title}</Text>
      {count !== undefined && count !== null && count !== "" ? (
        <View
          style={{
            marginLeft: 8,
            minWidth: 22,
            height: 22,
            paddingHorizontal: 6,
            borderRadius: 11,
            backgroundColor: K.accent,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: K.onAccent, fontSize: 12, fontWeight: "800" }}>{count}</Text>
        </View>
      ) : null}
      <View style={{ flex: 1 }} />
      {action ? (
        <TouchableOpacity onPress={onAction} hitSlop={10} style={{ flexDirection: "row", alignItems: "center" }}>
          <Text style={{ color: K.accent, fontSize: 14, fontWeight: "700" }}>{action}</Text>
          <Ionicons name="chevron-forward" size={15} color={K.accent} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/* ───────── Nút ───────── */
export type KButtonVariant = "primary" | "volt" | "outline" | "ghost" | "danger";
export function KButton({
  title,
  icon,
  variant = "primary",
  size = "md",
  onPress,
  loading,
  disabled,
  style,
  flex,
}: {
  title?: string;
  icon?: IconName;
  variant?: KButtonVariant;
  size?: "sm" | "md" | "lg";
  onPress?: () => void;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  flex?: boolean;
}) {
  const { K } = useClubKit();
  const h = size === "sm" ? 36 : size === "lg" ? 52 : 44;
  const fs = size === "sm" ? 13.5 : size === "lg" ? 16.5 : 15;
  const map: Record<KButtonVariant, { bg: string; fg: string; bd: string }> = {
    primary: { bg: K.accent, fg: K.onAccent, bd: K.accent },
    volt: { bg: K.volt, fg: K.voltInk, bd: K.volt },
    outline: { bg: "transparent", fg: K.accent, bd: K.line },
    ghost: { bg: K.field, fg: K.text, bd: "transparent" },
    danger: { bg: "transparent", fg: K.red, bd: K.red },
  };
  const m = map[variant];
  const off = disabled || loading;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      disabled={off}
      onPress={onPress}
      style={[
        {
          height: h,
          paddingHorizontal: size === "sm" ? 14 : 18,
          borderRadius: RADIUS.btn,
          backgroundColor: m.bg,
          borderWidth: variant === "outline" || variant === "danger" ? 1.2 : 0,
          borderColor: m.bd,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          opacity: off ? 0.55 : 1,
        },
        flex ? { flex: 1 } : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={m.fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={fs + 3} color={m.fg} style={title ? { marginRight: 7 } : undefined} /> : null}
          {title ? (
            <Text numberOfLines={1} style={{ color: m.fg, fontSize: fs, fontWeight: "800" }}>
              {title}
            </Text>
          ) : null}
        </>
      )}
    </TouchableOpacity>
  );
}

/** Nút tròn chỉ có icon (nút nổi trên ảnh bìa, nút trên thanh tiêu đề). */
export function KIconButton({
  icon,
  onPress,
  size = 40,
  tone = "glass",
  style,
}: {
  icon: IconName;
  onPress?: () => void;
  size?: number;
  tone?: "glass" | "field" | "volt" | "accent";
  style?: StyleProp<ViewStyle>;
}) {
  const { K } = useClubKit();
  const bg =
    tone === "glass" ? "rgba(4,14,32,0.55)" : tone === "volt" ? K.volt : tone === "accent" ? K.accent : K.field;
  const fg = tone === "glass" ? "#FFFFFF" : tone === "volt" ? K.voltInk : tone === "accent" ? K.onAccent : K.text;
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      hitSlop={8}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
          alignItems: "center",
          justifyContent: "center",
          borderWidth: tone === "glass" ? StyleSheet.hairlineWidth * 2 : 0,
          borderColor: "rgba(255,255,255,0.22)",
        },
        style,
      ]}
    >
      <Ionicons name={icon} size={Math.round(size * 0.5)} color={fg} />
    </TouchableOpacity>
  );
}

/* ───────── Viên lọc / tab ───────── */
export function KPill({
  label,
  active,
  onPress,
  icon,
  style,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const { K } = useClubKit();
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={[
        {
          height: 36,
          paddingHorizontal: 15,
          borderRadius: RADIUS.pill,
          backgroundColor: active ? K.accent : "transparent",
          borderWidth: active ? 0 : 1,
          borderColor: K.line,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={15} color={active ? K.onAccent : K.text2} style={{ marginRight: 6 }} /> : null}
      <Text style={{ color: active ? K.onAccent : K.text2, fontSize: 14, fontWeight: active ? "800" : "600" }}>{label}</Text>
    </TouchableOpacity>
  );
}

/** Nhãn nhỏ (Buổi tập / Sự kiện / Quản trị / Đã tham gia…). */
export function KTag({
  label,
  tone = "accent",
  icon,
  solid,
  style,
}: {
  label: string;
  tone?: "accent" | "volt" | "muted" | "green" | "red";
  icon?: IconName;
  solid?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { K } = useClubKit();
  const col = tone === "volt" ? K.volt : tone === "green" ? K.green : tone === "red" ? K.red : tone === "muted" ? K.sub : K.accent;
  const fg = solid ? (tone === "volt" ? K.voltInk : K.onAccent) : col;
  return (
    <View
      style={[
        {
          alignSelf: "flex-start",
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: 9,
          height: 24,
          borderRadius: 8,
          backgroundColor: solid ? col : "transparent",
          borderWidth: solid ? 0 : 1,
          borderColor: col,
        },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={12} color={fg} style={{ marginRight: 4 }} /> : null}
      <Text style={{ color: fg, fontSize: 11.5, fontWeight: "800" }}>{label}</Text>
    </View>
  );
}

/* ───────── Ô số liệu ───────── */
export function KStat({ value, label, style }: { value: string | number; label: string; style?: StyleProp<ViewStyle> }) {
  const { K } = useClubKit();
  return (
    <View
      style={[
        {
          flex: 1,
          paddingVertical: 12,
          borderRadius: 16,
          backgroundColor: K.card,
          borderWidth: StyleSheet.hairlineWidth * 2,
          borderColor: K.border,
          alignItems: "center",
        },
        style,
      ]}
    >
      <Text style={{ color: K.text, fontSize: 22, fontWeight: "900" }}>{value}</Text>
      <Text style={{ color: K.sub, fontSize: 12.5, marginTop: 2 }}>{label}</Text>
    </View>
  );
}

/* ───────── Ảnh đại diện ───────── */
export function KAvatar({
  uri,
  name,
  size = 40,
  ring,
  style,
}: {
  uri?: string | null;
  name?: string | null;
  size?: number;
  ring?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { K } = useClubKit();
  const initial = String(name || "?").trim().charAt(0).toUpperCase() || "?";
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: "hidden",
          backgroundColor: K.cardAlt,
          alignItems: "center",
          justifyContent: "center",
          borderWidth: ring ? 2 : 0,
          borderColor: ring,
        },
        style,
      ]}
    >
      {uri ? (
        <ExpoImage source={{ uri: normalizeUrl(uri) }} style={{ width: size, height: size }} contentFit="cover" transition={150} />
      ) : (
        <Text style={{ color: K.sub, fontSize: size * 0.42, fontWeight: "800" }}>{initial}</Text>
      )}
    </View>
  );
}

/** Chồng ảnh đại diện + "+N". */
export function KAvatarStack({
  users,
  max = 5,
  size = 28,
  total,
}: {
  users: { avatar?: string | null; name?: string | null }[];
  max?: number;
  size?: number;
  total?: number;
}) {
  const { K } = useClubKit();
  const shown = (users || []).slice(0, max);
  const extra = Math.max(0, (total ?? users?.length ?? 0) - shown.length);
  if (!shown.length && !extra) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {shown.map((u, i) => (
        <KAvatar key={i} uri={u.avatar} name={u.name} size={size} ring={K.card} style={{ marginLeft: i === 0 ? 0 : -size * 0.3 }} />
      ))}
      {extra > 0 ? (
        <View
          style={{
            marginLeft: -size * 0.3,
            height: size,
            minWidth: size,
            paddingHorizontal: 5,
            borderRadius: size / 2,
            backgroundColor: K.cardAlt,
            borderWidth: 2,
            borderColor: K.card,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: K.text2, fontSize: size * 0.38, fontWeight: "800" }}>+{extra}</Text>
        </View>
      ) : null}
    </View>
  );
}

/* ───────── Thanh tiến độ ───────── */
export function KProgress({
  value,
  max,
  tone = "accent",
  height = 6,
  style,
}: {
  value: number;
  max: number;
  tone?: "accent" | "volt";
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { K } = useClubKit();
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <View style={[{ height, borderRadius: height / 2, backgroundColor: K.field, overflow: "hidden" }, style]}>
      <View style={{ width: `${pct * 100}%`, height, borderRadius: height / 2, backgroundColor: tone === "volt" ? K.volt : K.accent }} />
    </View>
  );
}

/* ───────── Thanh chọn phân đoạn ───────── */
export function KSegmented<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (k: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { K } = useClubKit();
  return (
    <View
      style={[
        {
          flexDirection: "row",
          padding: 4,
          borderRadius: 14,
          backgroundColor: K.card,
          borderWidth: StyleSheet.hairlineWidth * 2,
          borderColor: K.border,
        },
        style,
      ]}
    >
      {options.map((o) => {
        const on = o.key === value;
        return (
          <TouchableOpacity
            key={o.key}
            activeOpacity={0.85}
            onPress={() => onChange(o.key)}
            style={{
              flex: 1,
              height: 36,
              borderRadius: 10,
              backgroundColor: on ? K.accent : "transparent",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text numberOfLines={1} style={{ color: on ? K.onAccent : K.text2, fontSize: 14, fontWeight: on ? "800" : "600" }}>
              {o.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/* ───────── Dòng có icon + mũi tên (Cần xử lý, Mã QR…) ───────── */
export function KRow({
  icon,
  title,
  subtitle,
  right,
  onPress,
  last,
  tone,
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  last?: boolean;
  tone?: "accent" | "volt" | "red";
}) {
  const { K } = useClubKit();
  const col = tone === "volt" ? K.volt : tone === "red" ? K.red : K.accent;
  const Wrap: any = onPress ? TouchableOpacity : View;
  return (
    <Wrap
      activeOpacity={0.8}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 12,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: K.line,
      }}
    >
      {icon ? <Ionicons name={icon} size={20} color={col} style={{ marginRight: 12 }} /> : null}
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: K.text, fontSize: 15, fontWeight: "600" }}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} style={{ color: K.sub, fontSize: 12.5, marginTop: 2 }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={K.sub} /> : null)}
    </Wrap>
  );
}

/* ───────── Dòng thông tin có icon nhỏ (giờ, địa điểm) ───────── */
export function KMeta({ icon, text, style }: { icon: IconName; text: string; style?: StyleProp<TextStyle> }) {
  const { K } = useClubKit();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6 }}>
      <Ionicons name={icon} size={15} color={K.sub} style={{ marginRight: 7 }} />
      <Text numberOfLines={1} style={[{ color: K.text2, fontSize: 14, flexShrink: 1 }, style]}>
        {text}
      </Text>
    </View>
  );
}

/* ───────── Trạng thái trống ───────── */
export function KEmpty({ icon = "albums-outline", title, subtitle }: { icon?: IconName; title: string; subtitle?: string }) {
  const { K } = useClubKit();
  return (
    <View style={{ alignItems: "center", paddingVertical: 34, paddingHorizontal: 24 }}>
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 32,
          backgroundColor: K.accentSoft,
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 12,
        }}
      >
        <Ionicons name={icon} size={30} color={K.accent} />
      </View>
      <Text style={{ color: K.text, fontSize: 15.5, fontWeight: "700", textAlign: "center" }}>{title}</Text>
      {subtitle ? <Text style={{ color: K.sub, fontSize: 13.5, textAlign: "center", marginTop: 4 }}>{subtitle}</Text> : null}
    </View>
  );
}

/* ───────── Bảng trượt từ dưới (menu, form, thêm thành viên…) ─────────
 * Modal trong suốt nên không cần AppModal; đã tự tránh bàn phím + đệm đáy an toàn. */
export function KSheet({
  visible,
  onClose,
  title,
  children,
  scroll = true,
  footer,
  maxHeight = "88%",
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  /** Bọc nội dung trong ScrollView (mặc định). Tắt khi nội dung tự có FlatList. */
  scroll?: boolean;
  /** Vùng nút cố định dưới cùng */
  footer?: React.ReactNode;
  maxHeight?: ViewStyle["maxHeight"];
}) {
  const { K } = useClubKit();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: "flex-end" }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: K.overlay }]} onPress={onClose} />
        <View
          style={{
            maxHeight,
            backgroundColor: K.card,
            borderTopLeftRadius: 26,
            borderTopRightRadius: 26,
            borderWidth: StyleSheet.hairlineWidth * 2,
            borderBottomWidth: 0,
            borderColor: K.line,
            paddingBottom: Math.max(insets.bottom, 14),
          }}
        >
          <View style={{ alignItems: "center", paddingTop: 9 }}>
            <View style={{ width: 42, height: 4.5, borderRadius: 3, backgroundColor: K.line }} />
          </View>
          {title ? (
            <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 18, paddingTop: 12, paddingBottom: 10 }}>
              <Text style={{ flex: 1, color: K.text, fontSize: 19, fontWeight: "800" }}>{title}</Text>
              <TouchableOpacity onPress={onClose} hitSlop={12}>
                <Ionicons name="close" size={24} color={K.text2} />
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{ height: 10 }} />
          )}
          {scroll ? (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 8 }}
            >
              {children}
            </ScrollView>
          ) : (
            <View style={{ flexShrink: 1 }}>{children}</View>
          )}
          {footer ? <View style={{ paddingHorizontal: 18, paddingTop: 10 }}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Nhãn nhỏ phía trên ô nhập trong form. */
export function KLabel({ children }: { children: React.ReactNode }) {
  const { K } = useClubKit();
  return <Text style={{ color: K.text2, fontSize: 13.5, fontWeight: "700", marginBottom: 6, marginTop: 12 }}>{children}</Text>;
}

/** Kiểu ô nhập dùng chung (truyền vào style của TextInput). */
export function useKFieldStyle(): TextStyle {
  const { K } = useClubKit();
  return useMemo(
    () => ({
      minHeight: 46,
      borderRadius: RADIUS.field,
      backgroundColor: K.field,
      borderWidth: 1,
      borderColor: K.border,
      paddingHorizontal: 14,
      color: K.text,
      fontSize: 15,
    }),
    [K],
  );
}

/** Định dạng tiền Việt: 12.450.000 ₫ */
export function fmtVnd(n: number | null | undefined, sign = false) {
  const v = Math.round(Number(n) || 0);
  const s = Math.abs(v).toLocaleString("vi-VN").replace(/,/g, ".");
  const pre = sign ? (v < 0 ? "−" : "+") : v < 0 ? "−" : "";
  return `${pre}${s} ₫`;
}

export type { ThemeTokens };
