// app/clubs/[id]/manage.tsx — Quản lý CLB cho quản trị (mẫu docs/mockups/clb-8-quan-ly.png)
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StatusBar, StyleSheet, Switch, TextInput as RNTextInput, TouchableOpacity, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Image as ExpoImage } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Text } from "@/components/ui/i18nText";
import { normalizeUrl } from "@/utils/normalizeUri";
import { useGetClubQuery, useLeaveClubMutation, useListJoinRequestsQuery, useUpdateClubMutation } from "@/slices/clubsApiSlice";
import BankPicker from "@/components/courts/BankPicker";
import ClubCreateModal from "@/components/clubs/ClubCreateModal";
import JoinRequestsSheetRN from "@/components/clubs/JoinRequestsSheetRN";
import { KAvatar, KButton, KCard, KEmpty, KLabel, KSectionTitle, KSegmented, KSheet, useClubKit, useKFieldStyle } from "@/components/clubs/kit";
import { clubLocationText } from "@/components/clubs/ClubCard";

type JoinPolicy = "open" | "approval" | "invite_only";
const JOIN_OPTIONS: { key: JoinPolicy; label: string }[] = [
  { key: "open", label: "Tự do" },
  { key: "approval", label: "Duyệt trước" },
  { key: "invite_only", label: "Chỉ mời" },
];
const JOIN_HINT: Record<JoinPolicy, string> = {
  open: "Ai cũng có thể vào CLB ngay.",
  approval: "Người muốn vào phải gửi yêu cầu và chờ quản trị duyệt.",
  invite_only: "Chỉ vào được qua liên kết/mã QR mời hoặc do quản trị thêm.",
};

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
    <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 12, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: K.line }}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={{ color: K.text, fontSize: 15, fontWeight: "600" }}>{title}</Text>
        {subtitle ? <Text style={{ color: K.sub, fontSize: 12.5, marginTop: 2 }}>{subtitle}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: K.accent, false: K.field }} thumbColor="#FFFFFF" />
    </View>
  );
});

const InfoLine = React.memo(function InfoLine({ label, value }: { label: string; value?: string }) {
  const { K } = useClubKit();
  return (
    <View style={{ flexDirection: "row", paddingVertical: 9 }}>
      <Text style={{ color: K.sub, fontSize: 13.5, width: 92 }}>{label}</Text>
      <Text style={{ color: K.text, fontSize: 14.5, flex: 1 }}>{value || "—"}</Text>
    </View>
  );
});

export default function ClubManageScreen() {
  const router = useRouter();
  const { C, K } = useClubKit();
  const field = useKFieldStyle();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = String(params?.id || "");

  const { data: club, isLoading, refetch } = useGetClubQuery(id, { skip: !id });
  const my = club?._my || null;
  const canManage = !!my?.canManage;
  const isOwner = my?.membershipRole === "owner" || !!my?.isOwner;
  const { data: reqData } = useListJoinRequestsQuery({ id, params: { status: "pending" } }, { skip: !id || !canManage });
  const pendingCount = reqData?.items?.length || 0;

  const [updateClub] = useUpdateClubMutation();
  const [leaveClub] = useLeaveClubMutation();
  const [openEdit, setOpenEdit] = useState(false);
  const [openAllReq, setOpenAllReq] = useState(false);
  const [openBank, setOpenBank] = useState(false);
  const [savingBank, setSavingBank] = useState(false);
  const [bank, setBank] = useState({ bankCode: "", bankShortName: "", bankAccountNumber: "", bankAccountName: "" });

  useEffect(() => {
    if (!club?._id) return;
    setBank({
      bankCode: club.bankCode || "",
      bankShortName: club.bankShortName || "",
      bankAccountNumber: club.bankAccountNumber || "",
      bankAccountName: club.bankAccountName || "",
    });
  }, [club?._id, club?.bankCode, club?.bankShortName, club?.bankAccountNumber, club?.bankAccountName]);

  const patch = async (body: Record<string, any>) => {
    try {
      await updateClub({ id, ...body }).unwrap();
      Haptics.selectionAsync();
    } catch (e: any) {
      Alert.alert("Không lưu được", e?.data?.message || "Vui lòng thử lại.");
    }
  };

  const saveBank = async () => {
    if (bank.bankAccountNumber && !bank.bankCode) {
      Alert.alert("Thiếu thông tin", "Hãy chọn ngân hàng.");
      return;
    }
    setSavingBank(true);
    try {
      await updateClub({
        id,
        bankCode: bank.bankCode,
        bankShortName: bank.bankShortName,
        bankAccountNumber: bank.bankAccountNumber.trim(),
        bankAccountName: bank.bankAccountName.trim(),
      }).unwrap();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setOpenBank(false);
    } catch (e: any) {
      Alert.alert("Không lưu được", e?.data?.message || "Vui lòng thử lại.");
    } finally {
      setSavingBank(false);
    }
  };

  const doLeave = () =>
    Alert.alert("Rời CLB", `Bạn chắc chắn muốn rời ${club?.name || "CLB"}?`, [
      { text: "Ở lại", style: "cancel" },
      {
        text: "Rời CLB",
        style: "destructive",
        onPress: async () => {
          try {
            await leaveClub({ id }).unwrap();
            router.replace("/clubs" as any);
          } catch (e: any) {
            Alert.alert("Không rời được", e?.data?.message || "Vui lòng thử lại.");
          }
        },
      },
    ]);

  const memberListVisible = (club?.memberVisibility || "admins") !== "admins";
  const bankSummary = useMemo(() => {
    if (!club?.bankAccountNumber) return "";
    return [club.bankShortName, club.bankAccountNumber, club.bankAccountName].filter(Boolean).join(" · ");
  }, [club?.bankShortName, club?.bankAccountNumber, club?.bankAccountName]);

  return (
    <View style={{ flex: 1, backgroundColor: K.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle={C.statusBar === "light" ? "light-content" : "dark-content"} />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12} style={{ width: 40 }}>
          <Ionicons name="chevron-back" size={26} color={K.text} />
        </TouchableOpacity>
        <Text style={{ flex: 1, textAlign: "center", color: K.text, fontSize: 19, fontWeight: "800" }}>Quản lý CLB</Text>
        <View style={{ width: 40 }} />
      </View>

      {isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={K.accent} />
        </View>
      ) : !club?._id || !canManage ? (
        <View style={{ flex: 1, justifyContent: "center" }}>
          <KEmpty icon="lock-closed-outline" title="Chỉ quản trị CLB mới dùng được màn này" />
        </View>
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingBottom: 60 }}>
          {/* Yêu cầu tham gia */}
          <KSectionTitle title="Yêu cầu tham gia" count={pendingCount || null} action={pendingCount > 3 ? "Xem tất cả" : undefined} onAction={() => setOpenAllReq(true)} />
          <KCard pad={0} style={{ paddingHorizontal: 14 }}>
            <JoinRequestsSheetRN clubId={id} limit={3} />
          </KCard>

          {/* Thông tin CLB */}
          <KSectionTitle title="Thông tin CLB" action="Sửa" onAction={() => setOpenEdit(true)} style={{ marginTop: 22 }} />
          <KCard pad={0} style={{ overflow: "hidden" }}>
            <TouchableOpacity activeOpacity={0.85} onPress={() => setOpenEdit(true)}>
              <View style={{ height: 120, backgroundColor: K.cardAlt }}>
                {club.coverUrl ? <ExpoImage source={{ uri: normalizeUrl(club.coverUrl) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                <View style={[styles.camBadge, { backgroundColor: "rgba(4,14,32,0.6)" }]}>
                  <Ionicons name="camera-outline" size={16} color="#FFFFFF" />
                </View>
              </View>
              <KAvatar uri={club.logoUrl} name={club.name} size={72} ring={K.accent} style={{ alignSelf: "center", marginTop: -36 }} />
            </TouchableOpacity>
            <View style={{ paddingHorizontal: 16, paddingBottom: 10, paddingTop: 6 }}>
              <InfoLine label="Tên CLB" value={club.name} />
              <InfoLine label="Khu vực" value={clubLocationText(club)} />
              <InfoLine label="Giới thiệu" value={club.description} />
            </View>
          </KCard>

          {/* Chế độ tham gia */}
          <KSectionTitle title="Chế độ tham gia" style={{ marginTop: 22 }} />
          <KSegmented options={JOIN_OPTIONS} value={(club.joinPolicy || "approval") as JoinPolicy} onChange={(k) => patch({ joinPolicy: k })} />
          <Text style={{ color: K.sub, fontSize: 12.5, marginTop: 8 }}>{JOIN_HINT[(club.joinPolicy || "approval") as JoinPolicy]}</Text>

          {/* Quyền riêng tư */}
          <KSectionTitle title="Quyền riêng tư & tuyển thành viên" style={{ marginTop: 22 }} />
          <KCard pad={0} style={{ paddingHorizontal: 16 }}>
            <ToggleRow
              title="Hiện danh sách thành viên"
              subtitle={memberListVisible ? "Thành viên CLB xem được danh sách" : "Chỉ quản trị xem được danh sách"}
              value={memberListVisible}
              onChange={(v) => patch({ memberVisibility: v ? "members" : "admins" })}
            />
            <ToggleRow
              title="Cho thành viên mời người mới"
              subtitle="Thành viên cũng lấy được liên kết và mã QR mời"
              value={!!club.allowMemberInvite}
              onChange={(v) => patch({ allowMemberInvite: v })}
            />
            <ToggleRow
              title="Đang tuyển thành viên"
              subtitle="CLB hiện trong bộ lọc «Đang tuyển» ở danh sách"
              value={!!club.recruiting}
              onChange={(v) => patch({ recruiting: v })}
              last
            />
          </KCard>

          {/* Tài khoản nhận quỹ */}
          <KSectionTitle title="Tài khoản nhận quỹ" action={bankSummary ? "Sửa" : "Thêm"} onAction={() => setOpenBank(true)} style={{ marginTop: 22 }} />
          <KCard onPress={() => setOpenBank(true)}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Ionicons name="qr-code-outline" size={22} color={K.accent} style={{ marginRight: 12 }} />
              <Text style={{ color: bankSummary ? K.text : K.sub, fontSize: 14.5, flex: 1 }}>
                {bankSummary || "Chưa cài. Thêm tài khoản để thành viên quét mã QR đóng quỹ."}
              </Text>
            </View>
          </KCard>

          {!isOwner ? <KButton title="Rời CLB" variant="danger" icon="exit-outline" onPress={doLeave} style={{ marginTop: 28 }} /> : null}
        </ScrollView>
      )}

      <ClubCreateModal
        visible={openEdit}
        initial={club}
        onClose={(changed?: boolean) => {
          setOpenEdit(false);
          if (changed) refetch();
        }}
      />

      <KSheet visible={openAllReq} onClose={() => setOpenAllReq(false)} title="Yêu cầu tham gia">
        <JoinRequestsSheetRN clubId={id} />
      </KSheet>

      <KSheet
        visible={openBank}
        onClose={() => setOpenBank(false)}
        title="Tài khoản nhận quỹ"
        footer={<KButton title="Lưu" loading={savingBank} onPress={saveBank} />}
      >
        <KLabel>Ngân hàng</KLabel>
        <BankPicker C={C as any} code={bank.bankCode} onSelect={(b: any) => setBank((s) => ({ ...s, bankCode: b.code, bankShortName: b.name }))} />
        <KLabel>Số tài khoản</KLabel>
        <RNTextInput
          value={bank.bankAccountNumber}
          onChangeText={(t) => setBank((s) => ({ ...s, bankAccountNumber: t.replace(/[^0-9A-Za-z]/g, "") }))}
          keyboardType="number-pad"
          placeholder="Nhập số tài khoản"
          placeholderTextColor={K.muted}
          style={field}
        />
        <KLabel>Tên chủ tài khoản</KLabel>
        <RNTextInput
          value={bank.bankAccountName}
          onChangeText={(t) => setBank((s) => ({ ...s, bankAccountName: t.toUpperCase() }))}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="NGUYEN VAN A"
          placeholderTextColor={K.muted}
          style={field}
        />
        <View style={{ height: 8 }} />
      </KSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 },
  camBadge: {
    position: "absolute",
    right: 10,
    top: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
});
