// components/clubs/ClubCreateModal.tsx — Form tạo / sửa CLB (theo phong cách màn Quản lý CLB, docs/mockups/clb-8-quan-ly.png)
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  TextStyle,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { Image as ExpoImage } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";

import { Text } from "@/components/ui/i18nText";
import { TextInput } from "@/components/ui/i18nTextInput";
import AppModal, { ModalTopInset } from "@/components/ui/AppModal";
import { useCreateClubMutation, useUpdateClubMutation } from "@/slices/clubsApiSlice";
import { useUploadAvatarMutation } from "@/slices/uploadApiSlice";
import { VN_PROVINCES } from "@/constants/provinces";
import { normalizeUrl } from "@/utils/normalizeUri";
import { KAvatar, KButton, KCard, KLabel, KSectionTitle, KSheet, RADIUS, useClubKit, useKFieldStyle } from "./kit";

type ClubCreateModalProps = {
  visible: boolean;
  onClose: (changed?: boolean) => void;
  onCreated?: (club: any) => void;
  initial?: any;
};

/* ───────── hằng số (giữ nguyên tập giá trị) ───────── */
type Visibility = "public" | "private" | "hidden";
type JoinPolicy = "open" | "approval" | "invite_only";
type MemberVis = "admins" | "members" | "public";

const VISIBILITY_OPTIONS: { key: Visibility; label: string }[] = [
  { key: "public", label: "Công khai" },
  { key: "private", label: "Riêng tư" },
  { key: "hidden", label: "Ẩn" },
];
const VISIBILITY_HINTS: Record<string, string> = {
  public: "Ai cũng tìm thấy và xem được trang CLB.",
  private: "Người lạ chỉ thấy thông tin cơ bản.",
  hidden: "Không hiển thị khi tìm kiếm.",
};
const JOIN_POLICY_OPTIONS: { key: JoinPolicy; label: string }[] = [
  { key: "open", label: "Tự do" },
  { key: "approval", label: "Duyệt trước" },
  { key: "invite_only", label: "Chỉ mời" },
];
const JOIN_POLICY_HINTS: Record<string, string> = {
  open: "Bất kỳ ai cũng có thể vào ngay.",
  approval: "Người muốn vào phải gửi yêu cầu và chờ quản trị duyệt.",
  invite_only: "Chỉ vào được khi quản trị mời.",
};
const MEMBER_VIS_OPTIONS: { key: MemberVis; label: string }[] = [
  { key: "admins", label: "Chỉ quản trị" },
  { key: "members", label: "Thành viên" },
  { key: "public", label: "Mọi người" },
];
const MEMBER_VIS_HINTS: Record<string, string> = {
  admins: "Chỉ quản trị CLB xem được danh sách thành viên.",
  members: "Thành viên CLB xem được danh sách.",
  public: "Ai cũng xem được danh sách thành viên.",
};

function getAllowedJoinPolicies(visibility: string): readonly JoinPolicy[] {
  if (visibility === "hidden") return ["invite_only"];
  if (visibility === "private") return ["approval", "invite_only"];
  return ["open", "approval", "invite_only"];
}
function getAllowedMemberVis(visibility: string): readonly MemberVis[] {
  if (visibility === "hidden") return ["admins"];
  if (visibility === "private") return ["admins", "members"];
  return ["admins", "members", "public"];
}

const pickUrl = (res: any) => res?.url || res?.secure_url || res?.data?.url || res?.path || "";

function extractErrorMessage(err: any) {
  if (!err) return "Lỗi không xác định";
  return err?.data?.message || err?.message || "Đã xảy ra lỗi";
}

const buildForm = (initial: any) => ({
  name: initial?.name || "",
  description: initial?.description || "",
  sportTypes: initial?.sportTypes || ["pickleball"],
  visibility: initial?.visibility || "public",
  joinPolicy: initial?.joinPolicy || "approval",
  memberVisibility: initial?.memberVisibility || "admins",
  showRolesToMembers: !!initial?.showRolesToMembers,
  requireVerifiedPhoneToJoin: !!initial?.requireVerifiedPhoneToJoin,
  province: initial?.province || "",
  city: initial?.city || "",
  shortCode: initial?.shortCode || "",
  logoUrl: initial?.logoUrl || "",
  coverUrl: initial?.coverUrl || "",
});

/* ───────── thành phần con (đặt ngoài hàm render để không mất focus khi gõ) ───────── */

/** Ô nhập có viền nổi khi đang gõ. */
const Field = React.memo(function Field({
  value,
  onChangeText,
  placeholder,
  multiline,
  autoCapitalize,
  maxLength,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  maxLength?: number;
}) {
  const { K } = useClubKit();
  const base = useKFieldStyle();
  const [focused, setFocused] = useState(false);
  const style: TextStyle[] = [base, focused ? { borderColor: K.accent } : {}];
  if (multiline) style.push({ minHeight: 96, paddingTop: 12, paddingBottom: 12, textAlignVertical: "top" });
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={K.muted}
      multiline={multiline}
      autoCapitalize={autoCapitalize}
      maxLength={maxLength}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={style}
    />
  );
});

/** Thanh chọn phân đoạn như KSegmented nhưng có lựa chọn bị khoá. */
function Segmented<T extends string>({
  options,
  value,
  allowed,
  onChange,
}: {
  options: { key: T; label: string }[];
  value: T;
  allowed: readonly T[];
  onChange: (k: T) => void;
}) {
  const { K } = useClubKit();
  return (
    <View style={[styles.segment, { backgroundColor: K.card, borderColor: K.border }]}>
      {options.map((o) => {
        const on = o.key === value;
        const off = !allowed.includes(o.key);
        return (
          <TouchableOpacity
            key={o.key}
            activeOpacity={0.85}
            disabled={off}
            onPress={() => onChange(o.key)}
            style={[styles.segmentItem, { backgroundColor: on ? K.accent : "transparent", opacity: off ? 0.35 : 1 }]}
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

const Hint = React.memo(function Hint({ children }: { children: React.ReactNode }) {
  const { K } = useClubKit();
  return <Text style={{ color: K.sub, fontSize: 12.5, marginTop: 8 }}>{children}</Text>;
});

const ToggleRow = React.memo(function ToggleRow({
  title,
  subtitle,
  value,
  onChange,
  last,
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  last?: boolean;
}) {
  const { K } = useClubKit();
  return (
    <View style={[styles.toggleRow, { borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: K.line }]}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={{ color: K.text, fontSize: 15, fontWeight: "600" }}>{title}</Text>
        {subtitle ? <Text style={{ color: K.sub, fontSize: 12.5, marginTop: 2 }}>{subtitle}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: K.accent, false: K.field }} thumbColor="#FFFFFF" />
    </View>
  );
});

/** Nút máy ảnh tròn đặt trên ảnh. */
const CamBadge = React.memo(function CamBadge({ busy, size = 34 }: { busy?: boolean; size?: number }) {
  return (
    <View style={[styles.camBadge, { width: size, height: size, borderRadius: size / 2 }]}>
      {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="camera-outline" size={Math.round(size * 0.5)} color="#FFFFFF" />}
    </View>
  );
});

const ProvinceRow = React.memo(function ProvinceRow({
  label,
  active,
  last,
  onPress,
}: {
  label: string;
  active: boolean;
  last?: boolean;
  onPress: () => void;
}) {
  const { K } = useClubKit();
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      style={[styles.provinceRow, { borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: K.line }]}
    >
      <Text style={{ flex: 1, color: active ? K.accent : K.text, fontSize: 15, fontWeight: active ? "800" : "500" }}>{label}</Text>
      {active ? <Ionicons name="checkmark" size={19} color={K.accent} /> : null}
    </TouchableOpacity>
  );
});

/* ───────── form ───────── */
export default function ClubCreateModal({ visible, onClose, onCreated, initial }: ClubCreateModalProps) {
  const { C, K } = useClubKit();
  const field = useKFieldStyle();

  const isEdit = !!initial?._id;
  const [form, setForm] = useState<any>(() => buildForm(initial));
  const set = (key: string) => (v: any) => setForm((f: any) => ({ ...f, [key]: v }));

  useEffect(() => {
    if (!visible) return;
    setForm(buildForm(initial));
  }, [visible, initial]);

  const [createClub, { isLoading: creating }] = useCreateClubMutation();
  const [updateClub, { isLoading: updating }] = useUpdateClubMutation();
  const [uploadAvatar, { isLoading: uploading }] = useUploadAvatarMutation();
  const [uploadingField, setUploadingField] = useState<"logoUrl" | "coverUrl" | null>(null);
  const saving = creating || updating;

  const nameLen = (form.name || "").trim().length;
  const canSubmit = nameLen >= 3;

  const allowedJoinPolicies = useMemo(() => getAllowedJoinPolicies(form.visibility), [form.visibility]);
  useEffect(() => {
    if (!allowedJoinPolicies.includes(form.joinPolicy)) {
      setForm((f: any) => ({ ...f, joinPolicy: allowedJoinPolicies[0] }));
    }
  }, [allowedJoinPolicies, form.joinPolicy]);

  const allowedMemberVis = useMemo(() => getAllowedMemberVis(form.visibility), [form.visibility]);
  useEffect(() => {
    if (!allowedMemberVis.includes(form.memberVisibility)) {
      setForm((f: any) => ({ ...f, memberVisibility: allowedMemberVis[0] }));
    }
  }, [allowedMemberVis, form.memberVisibility]);

  const pickImage = async (key: "logoUrl" | "coverUrl") => {
    if (uploading) return;
    if (Platform.OS !== "android") {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return;
    }
    const rs = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.9,
      allowsMultipleSelection: false,
    });
    if (rs.canceled || !rs.assets?.[0]) return;
    const asset = rs.assets[0];
    const file: any = {
      uri: asset.uri,
      name: (asset as any).fileName || `${key}-${Date.now()}.jpg`,
      type: asset.mimeType || "image/jpeg",
    };
    try {
      setUploadingField(key);
      const res: any = await uploadAvatar(file).unwrap();
      const url = pickUrl(res);
      if (!url) throw new Error("Server không trả URL ảnh");
      setForm((f: any) => ({ ...f, [key]: url }));
    } catch (e) {
      console.warn("Upload error", e);
    } finally {
      setUploadingField(null);
    }
  };

  const onSubmit = async () => {
    if (!canSubmit || uploading || saving) return;
    const body = { ...form };
    try {
      const res: any = isEdit ? await updateClub({ id: initial._id, ...body }).unwrap() : await createClub(body).unwrap();
      onCreated?.(res);
      onClose?.(true);
    } catch (err) {
      console.warn("Save club error", extractErrorMessage(err));
    }
  };

  const [showProvincePicker, setShowProvincePicker] = useState(false);
  const pickProvince = (p: string) => {
    setForm((f: any) => ({ ...f, province: p }));
    setShowProvincePicker(false);
  };

  const submitOff = !canSubmit || saving || uploading;

  return (
    <AppModal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => onClose?.(false)}>
      <ModalTopInset>
        {(modalTop) => (
          <View style={{ flex: 1, backgroundColor: K.bg }}>
            <StatusBar style={C.statusBar} translucent backgroundColor="transparent" />

            {/* Thanh trên cùng */}
            <View style={[styles.header, { paddingTop: Math.max(modalTop, 12) }]}>
              <TouchableOpacity
                onPress={() => onClose?.(false)}
                hitSlop={12}
                style={styles.headerSide}
                accessibilityRole="button"
                accessibilityLabel="Đóng"
              >
                <Ionicons name="close" size={26} color={K.text} />
              </TouchableOpacity>
              <Text style={{ flex: 1, textAlign: "center", color: K.text, fontSize: 19, fontWeight: "800" }}>
                {isEdit ? "Sửa CLB" : "Tạo CLB"}
              </Text>
              <TouchableOpacity
                onPress={onSubmit}
                disabled={submitOff}
                hitSlop={12}
                style={[styles.headerSide, { alignItems: "flex-end" }]}
                accessibilityRole="button"
                accessibilityLabel={isEdit ? "Lưu" : "Tạo"}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={K.accent} />
                ) : (
                  <Text style={{ color: K.accent, fontSize: 16, fontWeight: "800", opacity: submitOff ? 0.4 : 1 }}>{isEdit ? "Lưu" : "Tạo"}</Text>
                )}
              </TouchableOpacity>
            </View>

            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
              <ScrollView
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                automaticallyAdjustKeyboardInsets
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 48 }}
              >
                {/* Ảnh bìa + logo */}
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => pickImage("coverUrl")}
                  disabled={uploading}
                  accessibilityRole="button"
                  accessibilityLabel="Chọn ảnh bìa"
                  style={[styles.cover, { backgroundColor: K.cardAlt, borderColor: K.border }]}
                >
                  {form.coverUrl ? (
                    <ExpoImage source={{ uri: normalizeUrl(form.coverUrl) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
                  ) : (
                    <View style={styles.coverEmpty}>
                      <Ionicons name="image-outline" size={30} color={K.muted} />
                      <Text style={{ color: K.sub, fontSize: 13.5, marginTop: 6 }}>Chọn ảnh bìa</Text>
                    </View>
                  )}
                  <View style={styles.coverCam}>
                    <CamBadge busy={uploadingField === "coverUrl"} />
                  </View>
                </TouchableOpacity>

                <View style={styles.logoRow}>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => pickImage("logoUrl")}
                    disabled={uploading}
                    accessibilityRole="button"
                    accessibilityLabel="Chọn ảnh đại diện"
                  >
                    <KAvatar uri={form.logoUrl} name={form.name || "C"} size={88} ring={K.accent} />
                    <View style={styles.logoCam}>
                      <CamBadge busy={uploadingField === "logoUrl"} size={30} />
                    </View>
                  </TouchableOpacity>
                  <Text style={{ flex: 1, marginLeft: 14, marginBottom: 6, color: K.sub, fontSize: 12.5 }}>
                    {uploading ? "Đang tải ảnh..." : "Chạm vào ảnh bìa hoặc ảnh đại diện để đổi ảnh."}
                  </Text>
                </View>

                {/* Thông tin */}
                <KSectionTitle title="Thông tin" style={{ marginTop: 22 }} />
                <KCard pad={16} style={{ paddingTop: 4 }}>
                  <KLabel>Tên CLB *</KLabel>
                  <Field value={form.name} onChangeText={set("name")} placeholder="Tên CLB" />
                  {nameLen > 0 && !canSubmit ? <Text style={{ color: K.red, fontSize: 12.5, marginTop: 6 }}>Tên CLB cần ít nhất 3 ký tự.</Text> : null}

                  <KLabel>Giới thiệu</KLabel>
                  <Field value={form.description} onChangeText={set("description")} placeholder="Mô tả" multiline />

                  <KLabel>Tỉnh/Thành</KLabel>
                  <TouchableOpacity activeOpacity={0.8} onPress={() => setShowProvincePicker(true)} style={[styles.select, { minHeight: field.minHeight, borderRadius: field.borderRadius, backgroundColor: field.backgroundColor, borderWidth: field.borderWidth, borderColor: field.borderColor, paddingHorizontal: field.paddingHorizontal }]}>
                    <Text numberOfLines={1} style={{ flex: 1, color: form.province ? K.text : K.muted, fontSize: 15, fontWeight: form.province ? "600" : "400" }}>
                      {form.province || "Tỉnh/Thành"}
                    </Text>
                    <Ionicons name="chevron-down" size={18} color={K.sub} />
                  </TouchableOpacity>

                  <KLabel>Quận/Huyện</KLabel>
                  <Field value={form.city} onChangeText={set("city")} placeholder="Quận/Huyện" />

                  <KLabel>Mã ngắn</KLabel>
                  <Field value={form.shortCode} onChangeText={set("shortCode")} placeholder="Mã ngắn (VD: PBC)" autoCapitalize="characters" maxLength={12} />
                </KCard>

                {/* Hiển thị */}
                <KSectionTitle title="Hiển thị" style={{ marginTop: 22 }} />
                <Segmented options={VISIBILITY_OPTIONS} value={form.visibility} allowed={["public", "private", "hidden"]} onChange={set("visibility")} />
                <Hint>{VISIBILITY_HINTS[form.visibility]}</Hint>

                {/* Chế độ tham gia */}
                <KSectionTitle title="Chế độ tham gia" style={{ marginTop: 22 }} />
                <Segmented options={JOIN_POLICY_OPTIONS} value={form.joinPolicy} allowed={allowedJoinPolicies} onChange={set("joinPolicy")} />
                <Hint>{JOIN_POLICY_HINTS[form.joinPolicy]}</Hint>

                {/* Thành viên */}
                <KSectionTitle title="Ai được xem thành viên" style={{ marginTop: 22 }} />
                <Segmented options={MEMBER_VIS_OPTIONS} value={form.memberVisibility} allowed={allowedMemberVis} onChange={set("memberVisibility")} />
                <Hint>{MEMBER_VIS_HINTS[form.memberVisibility]}</Hint>

                <KCard pad={0} style={{ paddingHorizontal: 16, marginTop: 14 }}>
                  <ToggleRow
                    title="Hiện nhãn Chủ CLB / Quản trị"
                    subtitle="Thành viên thấy ai là chủ CLB, ai là quản trị"
                    value={!!form.showRolesToMembers}
                    onChange={set("showRolesToMembers")}
                  />
                  <ToggleRow
                    title="Chỉ nhận thành viên đã kích hoạt SĐT (Zalo)"
                    value={!!form.requireVerifiedPhoneToJoin}
                    onChange={set("requireVerifiedPhoneToJoin")}
                    last
                  />
                </KCard>

                <KButton
                  title={isEdit ? "Lưu thay đổi" : "Tạo CLB"}
                  variant={isEdit ? "primary" : "volt"}
                  size="lg"
                  loading={saving}
                  disabled={submitOff}
                  onPress={onSubmit}
                  style={{ marginTop: 26 }}
                />
              </ScrollView>
            </KeyboardAvoidingView>

            {/* Chọn Tỉnh/Thành */}
            <KSheet visible={showProvincePicker} onClose={() => setShowProvincePicker(false)} title="Chọn Tỉnh/Thành" maxHeight="72%">
              <ProvinceRow label="— Chọn —" active={!form.province} onPress={() => pickProvince("")} />
              {VN_PROVINCES.map((p, i) => (
                <ProvinceRow key={p} label={p} active={form.province === p} last={i === VN_PROVINCES.length - 1} onPress={() => pickProvince(p)} />
              ))}
            </KSheet>
          </View>
        )}
      </ModalTopInset>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingBottom: 10 },
  headerSide: { width: 56, minHeight: 32, justifyContent: "center" },
  cover: {
    height: 150,
    borderRadius: RADIUS.card,
    borderWidth: StyleSheet.hairlineWidth * 2,
    overflow: "hidden",
  },
  coverEmpty: { flex: 1, alignItems: "center", justifyContent: "center" },
  coverCam: { position: "absolute", right: 10, top: 10 },
  logoRow: { flexDirection: "row", alignItems: "flex-end", marginTop: -40, paddingLeft: 14 },
  logoCam: { position: "absolute", right: -2, bottom: -2 },
  // Nút máy ảnh nằm đè lên ảnh nên luôn nền tối + icon trắng (như nút nổi "glass" của kit)
  camBadge: { backgroundColor: "rgba(4,14,32,0.62)", alignItems: "center", justifyContent: "center" },
  segment: { flexDirection: "row", padding: 4, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth * 2 },
  segmentItem: { flex: 1, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  toggleRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12 },
  select: { flexDirection: "row", alignItems: "center" },
  provinceRow: { flexDirection: "row", alignItems: "center", paddingVertical: 13 },
});
