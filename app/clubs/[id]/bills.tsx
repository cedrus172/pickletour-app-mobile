// app/clubs/[id]/bills.tsx
// Hoá đơn từ sân gửi cho CLB: quản trị duyệt → ghi chi vào quỹ CLB → hiện QR chuyển khoản cho sân.
import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StatusBar, StyleSheet, TouchableOpacity, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Image as ExpoImage } from "expo-image";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";

import { Text } from "@/components/ui/i18nText";
import { TextInput } from "@/components/ui/i18nTextInput";
import {
  KAvatar,
  KButton,
  KCard,
  KEmpty,
  KLabel,
  KSegmented,
  KSheet,
  KTag,
  fmtVnd,
  useClubKit,
  useKFieldStyle,
  type ClubKit,
} from "@/components/clubs/kit";
import { useGetClubQuery } from "@/slices/clubsApiSlice";
import { useApproveClubBillMutation, useListClubBillsQuery, useRejectClubBillMutation } from "@/slices/clubBillsApiSlice";

type BillStatus = "pending" | "approved" | "rejected" | "paid";
type FilterKey = "pending" | "approved" | "all";

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "pending", label: "Chờ duyệt" },
  { key: "approved", label: "Đã duyệt" },
  { key: "all", label: "Tất cả" },
];

const STATUS_META: Record<BillStatus, { label: string; tone: "accent" | "volt" | "green" | "red" | "muted" }> = {
  pending: { label: "Chờ duyệt", tone: "volt" },
  approved: { label: "Đã duyệt · chờ chuyển khoản", tone: "accent" },
  paid: { label: "Đã thanh toán", tone: "green" },
  rejected: { label: "Đã từ chối", tone: "red" },
};

const fmtTime = (d?: string) => {
  if (!d) return "";
  const t = new Date(d);
  if (Number.isNaN(t.getTime())) return "";
  return t.toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
};

const errMsg = (e: any, fallback: string) => e?.data?.message || e?.error || fallback;

async function copyText(text: string, label: string) {
  try {
    await Clipboard.setStringAsync(String(text || ""));
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Alert.alert("Đã sao chép", label);
  } catch {
    Alert.alert("Lỗi", "Không sao chép được.");
  }
}

/* ───────── Dòng hàng / dịch vụ ───────── */
function BillLine({ K, name, qty, total }: { K: ClubKit; name: string; qty: number; total: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 5 }}>
      <Text numberOfLines={1} style={{ flex: 1, color: K.text2, fontSize: 14 }}>
        {name}
        {qty > 1 ? <Text style={{ color: K.sub }}>{`  × ${qty}`}</Text> : null}
      </Text>
      <Text style={{ color: K.text, fontSize: 14, fontWeight: "600" }}>{fmtVnd(total)}</Text>
    </View>
  );
}

/* ───────── Dòng thông tin chuyển khoản (có nút sao chép) ───────── */
function BankRow({ K, label, value, copyLabel }: { K: ClubKit; label: string; value: string; copyLabel?: string }) {
  if (!value) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 7 }}>
      <Text style={{ width: 104, color: K.sub, fontSize: 13.5 }}>{label}</Text>
      <Text selectable numberOfLines={1} style={{ flex: 1, color: K.text, fontSize: 14.5, fontWeight: "700" }}>
        {value}
      </Text>
      {copyLabel ? (
        <TouchableOpacity
          onPress={() => copyText(value, copyLabel)}
          hitSlop={8}
          style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 10, height: 30, borderRadius: 9, backgroundColor: K.accentSoft }}
        >
          <Ionicons name="copy-outline" size={14} color={K.accent} />
          <Text style={{ color: K.accent, fontSize: 12.5, fontWeight: "800", marginLeft: 5 }}>Sao chép</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/* ───────── Khối chuyển khoản sau khi duyệt ───────── */
function PaySection({ K, bill }: { K: ClubKit; bill: any }) {
  const bank = bill?.bank || {};
  const hasBank = !!(bill?.qrUrl && bank.bankAccountNumber);
  return (
    <View style={{ marginTop: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: K.line }}>
      <Text style={{ color: K.text, fontSize: 15, fontWeight: "800", marginBottom: 10 }}>Chuyển khoản cho sân</Text>
      {hasBank ? (
        <>
          <View style={{ alignItems: "center", marginBottom: 10 }}>
            <View style={{ padding: 10, borderRadius: 18, backgroundColor: "#FFFFFF" }}>
              <ExpoImage source={{ uri: bill.qrUrl }} style={{ width: 214, height: 214 }} contentFit="contain" transition={150} />
            </View>
            <Text style={{ color: K.sub, fontSize: 12.5, marginTop: 8, textAlign: "center" }}>
              Quét bằng ứng dụng ngân hàng — số tiền và nội dung đã điền sẵn
            </Text>
          </View>
          <BankRow K={K} label="Ngân hàng" value={bank.bankShortName || ""} />
          <BankRow K={K} label="Số tài khoản" value={bank.bankAccountNumber || ""} copyLabel="Đã sao chép số tài khoản" />
          <BankRow K={K} label="Chủ tài khoản" value={bank.bankAccountName || ""} />
          <BankRow K={K} label="Số tiền" value={fmtVnd(bill.total)} />
          <BankRow K={K} label="Nội dung" value={bill.memo || bill.code || ""} copyLabel="Đã sao chép nội dung chuyển khoản" />
        </>
      ) : (
        <Text style={{ color: K.sub, fontSize: 13.5, lineHeight: 19 }}>
          Sân chưa cài tài khoản ngân hàng nên chưa có mã QR. Vui lòng liên hệ sân để thanh toán hoá đơn này.
        </Text>
      )}
    </View>
  );
}

/* ───────── Thẻ hoá đơn ───────── */
function BillCard({
  K,
  bill,
  canManage,
  busy,
  onApprove,
  onReject,
}: {
  K: ClubKit;
  bill: any;
  canManage: boolean;
  busy: boolean;
  onApprove: (b: any) => void;
  onReject: (b: any) => void;
}) {
  const status: BillStatus = bill?.clubBill?.status || "pending";
  const meta = STATUS_META[status] || STATUS_META.pending;
  const items: any[] = bill?.items || [];
  const services: any[] = bill?.serviceItems || [];
  return (
    <KCard style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <KAvatar uri={bill?.venue?.image} name={bill?.venue?.name} size={44} />
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text numberOfLines={1} style={{ color: K.text, fontSize: 16, fontWeight: "800" }}>
            {bill?.venue?.name || "Sân"}
          </Text>
          <Text numberOfLines={1} style={{ color: K.sub, fontSize: 12.5, marginTop: 2 }}>
            {bill?.code} · {fmtTime(bill?.createdAt)}
          </Text>
        </View>
      </View>
      <KTag label={meta.label} tone={meta.tone} style={{ marginTop: 10 }} />

      <View style={{ marginTop: 10 }}>
        {items.map((it, i) => (
          <BillLine key={`p-${i}`} K={K} name={it.name} qty={Number(it.qty) || 1} total={Number(it.lineTotal) || 0} />
        ))}
        {services.map((it, i) => (
          <BillLine key={`s-${i}`} K={K} name={it.name} qty={Number(it.qty) || 1} total={Number(it.lineTotal) || 0} />
        ))}
      </View>
      {bill?.note ? <Text style={{ color: K.sub, fontSize: 13, marginTop: 4 }}>Ghi chú: {bill.note}</Text> : null}

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginTop: 10,
          paddingTop: 10,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: K.line,
        }}
      >
        <Text style={{ flex: 1, color: K.sub, fontSize: 14 }}>Tổng cộng</Text>
        <Text style={{ color: K.text, fontSize: 19, fontWeight: "900" }}>{fmtVnd(bill?.total)}</Text>
      </View>

      {status === "pending" ? (
        canManage ? (
          <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
            <KButton title="Từ chối" variant="danger" flex disabled={busy} onPress={() => onReject(bill)} />
            <KButton title="Duyệt" icon="checkmark" variant="volt" flex loading={busy} onPress={() => onApprove(bill)} />
          </View>
        ) : (
          <Text style={{ color: K.sub, fontSize: 13.5, marginTop: 12 }}>Đang chờ quản trị CLB duyệt.</Text>
        )
      ) : null}

      {status === "approved" || status === "paid" ? (
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12 }}>
          <Ionicons name="checkmark-circle" size={18} color={K.green} />
          <Text style={{ color: K.green, fontSize: 13.5, fontWeight: "700", marginLeft: 6 }}>Đã ghi vào quỹ CLB</Text>
        </View>
      ) : null}

      {status === "approved" ? <PaySection K={K} bill={bill} /> : null}

      {status === "paid" ? (
        <Text style={{ color: K.sub, fontSize: 13.5, marginTop: 8 }}>
          Sân đã xác nhận nhận tiền{bill?.clubBill?.paidAt ? ` lúc ${fmtTime(bill.clubBill.paidAt)}` : ""}.
        </Text>
      ) : null}

      {status === "rejected" && bill?.clubBill?.rejectReason ? (
        <Text style={{ color: K.sub, fontSize: 13.5, marginTop: 10 }}>Lý do: {bill.clubBill.rejectReason}</Text>
      ) : null}
    </KCard>
  );
}

export default function ClubBillsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const clubId = String(id || "");
  const { C, K } = useClubKit();
  const fieldStyle = useKFieldStyle();

  const { data: club } = useGetClubQuery(clubId, { skip: !clubId });
  const { data, isLoading, isFetching, isError, error, refetch } = useListClubBillsQuery({ id: clubId }, { skip: !clubId });
  const [approveBill] = useApproveClubBillMutation();
  const [rejectBill, { isLoading: rejecting }] = useRejectClubBillMutation();

  const [filter, setFilter] = useState<FilterKey>("pending");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<any>(null);
  const [reason, setReason] = useState("");

  const all: any[] = useMemo(() => (Array.isArray((data as any)?.items) ? (data as any).items : []), [data]);
  const canManage = !!((data as any)?.canManage ?? (club as any)?._my?.canManage);
  const pendingCount = useMemo(() => all.filter((b) => (b?.clubBill?.status || "pending") === "pending").length, [all]);

  const shown = useMemo(() => {
    if (filter === "all") return all;
    if (filter === "pending") return all.filter((b) => (b?.clubBill?.status || "pending") === "pending");
    return all.filter((b) => ["approved", "paid"].includes(b?.clubBill?.status));
  }, [all, filter]);

  const doApprove = useCallback(
    async (bill: any) => {
      setBusyId(String(bill._id));
      try {
        await approveBill({ id: clubId, saleId: bill._id }).unwrap();
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setFilter("approved");
      } catch (e: any) {
        Alert.alert("Lỗi", errMsg(e, "Không duyệt được hoá đơn."));
      } finally {
        setBusyId(null);
      }
    },
    [approveBill, clubId],
  );

  const onApprove = useCallback(
    (bill: any) => {
      Alert.alert(
        "Duyệt hoá đơn?",
        `${bill?.venue?.name || "Sân"} · ${bill?.code}\nSố tiền ${fmtVnd(bill?.total)} sẽ được ghi vào khoản chi của quỹ CLB.`,
        [
          { text: "Huỷ", style: "cancel" },
          { text: "Duyệt", onPress: () => doApprove(bill) },
        ],
      );
    },
    [doApprove],
  );

  const onReject = useCallback((bill: any) => {
    setReason("");
    setRejectTarget(bill);
  }, []);

  const submitReject = useCallback(async () => {
    if (!rejectTarget) return;
    try {
      await rejectBill({ id: clubId, saleId: rejectTarget._id, reason: reason.trim() }).unwrap();
      setRejectTarget(null);
    } catch (e: any) {
      Alert.alert("Lỗi", errMsg(e, "Không từ chối được hoá đơn."));
    }
  }, [rejectBill, clubId, rejectTarget, reason]);

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle={C.statusBar === "light" ? "light-content" : "dark-content"} />
      <View style={{ flex: 1, backgroundColor: K.bg }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10} style={{ marginRight: 10, marginLeft: -4 }}>
            <Ionicons name="chevron-back" size={26} color={K.text} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: K.text, fontSize: 22, fontWeight: "900" }}>
              Hoá đơn từ sân
            </Text>
            {(club as any)?.name ? (
              <Text numberOfLines={1} style={{ color: K.sub, fontSize: 13.5, marginTop: 2 }}>
                {(club as any).name}
                {pendingCount > 0 ? ` · ${pendingCount} chờ duyệt` : ""}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
          <KSegmented options={FILTERS} value={filter} onChange={setFilter} />
        </View>

        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={isFetching && !isLoading} onRefresh={refetch} tintColor={K.accent} />}
        >
          {isLoading ? (
            <ActivityIndicator color={K.accent} style={{ marginTop: 40 }} />
          ) : isError ? (
            <View>
              <KEmpty icon="alert-circle-outline" title="Không tải được hoá đơn" subtitle={errMsg(error, "Vui lòng thử lại.")} />
              <KButton title="Thử lại" variant="outline" onPress={refetch} style={{ alignSelf: "center" }} />
            </View>
          ) : shown.length === 0 ? (
            <KEmpty
              icon="receipt-outline"
              title={filter === "pending" ? "Không có hoá đơn chờ duyệt" : filter === "approved" ? "Chưa có hoá đơn đã duyệt" : "Chưa có hoá đơn nào"}
              subtitle="Khi sân gửi hoá đơn cho CLB, hoá đơn sẽ hiện ở đây."
            />
          ) : (
            shown.map((b) => (
              <BillCard
                key={String(b._id)}
                K={K}
                bill={b}
                canManage={canManage}
                busy={busyId === String(b._id)}
                onApprove={onApprove}
                onReject={onReject}
              />
            ))
          )}
        </ScrollView>
      </View>

      <KSheet
        visible={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        title="Từ chối hoá đơn"
        footer={<KButton title="Từ chối hoá đơn" variant="danger" loading={rejecting} onPress={submitReject} />}
      >
        <Text style={{ color: K.text2, fontSize: 14 }}>
          {rejectTarget?.venue?.name || "Sân"} · {rejectTarget?.code} · {fmtVnd(rejectTarget?.total)}
        </Text>
        <KLabel>Lý do (không bắt buộc)</KLabel>
        <TextInput
          value={reason}
          onChangeText={setReason}
          placeholder="VD: Sai số tiền, không phải của CLB…"
          placeholderTextColor={K.muted}
          maxLength={300}
          multiline
          style={[fieldStyle, { minHeight: 84, paddingTop: 12, textAlignVertical: "top" }]}
        />
      </KSheet>
    </>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 },
});
