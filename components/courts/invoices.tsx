// components/courts/invoices.tsx — dòng hoá đơn + tờ hoá đơn chi tiết cho chủ sân
import React, { useState } from "react";
import { Alert, Image, Linking, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/i18nText";
import AppModal from "@/components/ui/AppModal";
import { t } from "@/utils/i18n";
import { fmtVND, tLabel, toDateInput } from "@/utils/courtFormat";
import { invoiceHtml, type Invoice } from "@/utils/receiptHtml";
import { Chip, GhostButton, PrimaryButton, R, SheetHandle, SP, type Pal } from "@/components/courts/ui";
import { useApproveBookingMutation, useSetBookingPaymentMutation } from "@/slices/bookingsApiSlice";
import { useActivatePurchaseMutation, useMarkClubBillPaidMutation } from "@/slices/venueOwnerApiSlice";

export type { Invoice };

export const INVOICE_TYPE: Record<Invoice["type"], { label: string; icon: any; tint: string }> = {
  court: { label: "Tiền sân", icon: "tennisball-outline", tint: "#22c1d6" },
  sale: { label: "Bán hàng", icon: "cart-outline", tint: "#f59e0b" },
  package: { label: "Gói / thẻ", icon: "card-outline", tint: "#a78bfa" },
  event: { label: "Sự kiện", icon: "ticket-outline", tint: "#fb7185" },
};
const METHOD: Record<string, string> = { cash: "Tiền mặt", transfer: "Chuyển khoản", package: "Trừ gói đã mua" };

/** Quyền xem mục Hoá đơn (khớp máy chủ: có 1 trong các quyền này là xem được phần tương ứng). */
export const INVOICE_PERMS = ["revenue.view", "bookings.view", "pos.sell", "packages.manage", "events.manage"];

export function invoiceStatus(inv: Invoice, C: Pal): { label: string; color: string } {
  if (inv.status === "paid") return { label: "Đã thu", color: C.success };
  if (inv.status === "cancelled") {
    return { label: inv.clubBill?.status === "rejected" ? "CLB từ chối" : "Đã huỷ", color: C.sub };
  }
  if (inv.booking?.status === "awaiting_approval") return { label: "Chờ duyệt bill", color: C.info };
  if (inv.clubBill?.status === "pending") return { label: "Chờ CLB duyệt", color: C.warning };
  if (inv.clubBill?.status === "approved") return { label: "CLB chờ chuyển tiền", color: C.info };
  return { label: "Chưa thu", color: C.warning };
}

const dayLabel = (iso: string) => toDateInput(new Date(iso)).split("-").reverse().join("/");
const dayTimeLabel = (iso: string) => `${dayLabel(iso)} ${tLabel(iso)}`;

/** Hỏi khách trả tiền mặt hay chuyển khoản trước khi ghi nhận đã thu tiền sân. */
export function askCollectMethod(code: string, amount: number, onPick: (method: "cash" | "transfer") => void) {
  Alert.alert(t("Khách trả bằng gì?"), `${code} · ${fmtVND(amount)}`, [
    { text: t("Tiền mặt"), onPress: () => onPick("cash") },
    { text: t("Chuyển khoản"), onPress: () => onPick("transfer") },
    { text: t("Chưa thu"), style: "cancel" },
  ]);
}

export async function shareHtmlAsPdf(html: string, title: string) {
  try {
    const { uri } = await Print.printToFileAsync({ html });
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: title, UTI: "com.adobe.pdf" });
    else Alert.alert(t("Đã tạo PDF"), uri);
  } catch (e: any) {
    Alert.alert(t("Lỗi PDF"), e?.message || t("Không tạo được PDF."));
  }
}

/* ---------- Dòng trong danh sách ---------- */
export const InvoiceRow = React.memo(function InvoiceRow({ C, inv, onPress, last }: { C: Pal; inv: Invoice; onPress: (inv: Invoice) => void; last?: boolean }) {
  const type = INVOICE_TYPE[inv.type];
  const st = invoiceStatus(inv, C);
  const cancelled = inv.status === "cancelled";
  return (
    <TouchableOpacity activeOpacity={0.75} onPress={() => onPress(inv)} style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border }]}>
      <View style={[styles.icon, { backgroundColor: `${type.tint}1f` }]}>
        <Ionicons name={type.icon} size={18} color={type.tint} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: C.text, fontWeight: "700", fontSize: 14.5 }} numberOfLines={1}>{inv.customer.name || "Khách lẻ"}</Text>
        <Text style={{ color: C.sub, fontSize: 12.5, marginTop: 2 }} numberOfLines={1}>{inv.title}</Text>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={{ color: cancelled ? C.muted : C.text, fontWeight: "800", fontSize: 14.5, fontVariant: ["tabular-nums"], textDecorationLine: cancelled ? "line-through" : "none" }}>{fmtVND(inv.amount)}</Text>
        <Text style={{ color: inv.status === "paid" ? C.sub : st.color, fontSize: 12, marginTop: 2, fontWeight: inv.status === "paid" ? "500" : "700" }}>
          {inv.status === "paid" ? METHOD[inv.method] || st.label : st.label}
        </Text>
      </View>
    </TouchableOpacity>
  );
});

/* ---------- Tờ hoá đơn chi tiết ---------- */
export function InvoiceSheet({ C, venueId, venue, inv, can, onClose }: { C: Pal; venueId: string; venue: any; inv: Invoice | null; can: (p: string) => boolean; onClose: () => void }) {
  return (
    <AppModal visible={!!inv} transparent animationType="slide" onRequestClose={onClose}>
      {inv ? <SheetBody C={C} venueId={venueId} venue={venue} inv={inv} can={can} onClose={onClose} /> : null}
    </AppModal>
  );
}

function SheetBody({ C, venueId, venue, inv, can, onClose }: { C: Pal; venueId: string; venue: any; inv: Invoice; can: (p: string) => boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [approve] = useApproveBookingMutation();
  const [setPayment] = useSetBookingPaymentMutation();
  const [clubPaid] = useMarkClubBillPaidMutation();
  const [activate] = useActivatePurchaseMutation();
  const st = invoiceStatus(inv, C);
  const type = INVOICE_TYPE[inv.type];
  const venueInfo = { name: venue?.name, address: venue?.address, province: venue?.province, phone: venue?.phone };
  const html = () => invoiceHtml(venueInfo, inv);

  const waiting = ["pending", "awaiting_approval"].includes(inv.booking?.status || "");
  const hasBill = inv.booking?.status === "awaiting_approval";
  let collectLabel = "";
  if (inv.status === "unpaid") {
    if (inv.type === "court" && can("bookings.manage")) collectLabel = hasBill ? "Duyệt bill, đã nhận tiền" : "Xác nhận đã thu";
    if (inv.type === "sale" && inv.clubBill?.status === "approved" && can("pos.sell")) collectLabel = "Đã nhận tiền từ CLB";
    if (inv.type === "package" && can("packages.manage")) collectLabel = "Đã nhận tiền, kích hoạt gói";
  }

  const save = async (job: () => Promise<any>) => {
    setBusy(true);
    try {
      await job();
      onClose();
    } catch (e: any) {
      Alert.alert(t("Lỗi"), e?.data?.message || t("Thao tác thất bại"));
    } finally {
      setBusy(false);
    }
  };

  const collect = () => {
    if (inv.type === "court" && !hasBill) {
      askCollectMethod(inv.code, inv.amount, (method) =>
        save(() =>
          waiting
            ? approve({ id: inv.refId, venueId, method }).unwrap()
            : setPayment({ id: inv.refId, status: "Paid", method, venueId }).unwrap(),
        ),
      );
      return;
    }
    const job = () => {
      if (inv.type === "court") return approve({ id: inv.refId, venueId, method: "transfer" }).unwrap();
      if (inv.type === "sale") return clubPaid({ venueId, saleId: inv.refId }).unwrap();
      return activate({ venueId, purchaseId: inv.refId }).unwrap();
    };
    Alert.alert(t("Xác nhận đã nhận tiền"), `${inv.code} · ${fmtVND(inv.amount)}`, [
      { text: t("Chưa nhận"), style: "cancel" },
      { text: t("Đã nhận"), onPress: () => save(job) },
    ]);
  };

  const print = async () => {
    try {
      await Print.printAsync({ html: html() });
    } catch (e: any) {
      if (!/cancel|did not complete/i.test(String(e?.message))) Alert.alert(t("Lỗi in"), e?.message || t("Không in được."));
    }
  };

  const phone = inv.customer.phone;
  const callable = !!phone && !phone.includes("•");
  const subtotal = inv.lines.reduce((s, l) => s + l.total, 0);

  return (
    <View style={styles.wrap}>
      <TouchableOpacity activeOpacity={1} onPress={onClose} style={StyleSheet.absoluteFill} accessibilityLabel={t("Đóng")} />
      <View style={[styles.sheet, { backgroundColor: C.card, paddingBottom: Math.max(insets.bottom, 16) }]}>
        <SheetHandle C={C} />
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: SP.xl, paddingBottom: SP.lg }} showsVerticalScrollIndicator={false}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons name={type.icon} size={16} color={type.tint} />
            <Text style={{ color: C.sub, fontWeight: "600", fontSize: 13 }}>{type.label}</Text>
            <Text style={{ color: C.sub, fontSize: 13 }}>{inv.code}</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 6 }}>
            <Text style={{ color: C.text, fontWeight: "900", fontSize: 30, letterSpacing: -0.6, fontVariant: ["tabular-nums"], flexShrink: 1 }} numberOfLines={1} adjustsFontSizeToFit>{fmtVND(inv.amount)}</Text>
            <Chip C={C} color={st.color} label={st.label} />
          </View>
          {!!inv.clubBill?.rejectReason && <Text style={{ color: C.sub, fontSize: 13, marginTop: 6 }}>Lý do: {inv.clubBill.rejectReason}</Text>}

          {/* Khách */}
          <View style={[styles.customer, { backgroundColor: C.field }]}>
            {inv.customer.avatar ? (
              <Image source={{ uri: inv.customer.avatar }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, { backgroundColor: C.accentSoft, alignItems: "center", justifyContent: "center" }]}>
                <Ionicons name={inv.customer.kind === "club" ? "people" : "person"} size={18} color={C.accent} />
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: C.text, fontWeight: "700", fontSize: 15 }} numberOfLines={1}>{inv.customer.name || "Khách lẻ"}</Text>
              {!!phone && <Text style={{ color: C.sub, fontSize: 13, marginTop: 1 }}>{phone}</Text>}
            </View>
            {callable && (
              <TouchableOpacity onPress={() => Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`)} style={[styles.callBtn, { backgroundColor: C.accentSoft }]} accessibilityLabel={t("Gọi khách")}>
                <Ionicons name="call" size={17} color={C.accent} />
              </TouchableOpacity>
            )}
          </View>

          {/* Nội dung */}
          <View style={{ marginTop: SP.lg, gap: 12 }}>
            {inv.lines.map((l, i) => (
              <View key={i} style={{ flexDirection: "row", gap: 12 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: C.text, fontSize: 14.5, fontWeight: "600" }}>{l.name}</Text>
                  <Text style={{ color: C.sub, fontSize: 12.5, marginTop: 1 }}>{l.detail || `${fmtVND(l.price)} × ${l.qty}`}</Text>
                </View>
                <Text style={{ color: C.text, fontSize: 14.5, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{fmtVND(l.total)}</Text>
              </View>
            ))}
          </View>
          <View style={[styles.dash, { borderColor: C.muted }]} />
          {inv.discount > 0 && (
            <>
              <Info C={C} label="Tạm tính" value={fmtVND(subtotal)} />
              <Info C={C} label={inv.promoCode ? `Giảm giá (${inv.promoCode})` : "Giảm giá"} value={`-${fmtVND(inv.discount)}`} />
            </>
          )}
          <Info C={C} label="Tổng cộng" value={fmtVND(inv.amount)} strong />
          <View style={{ height: 8 }} />
          {inv.booking ? (
            <Info C={C} label="Ngày chơi" value={`${dayLabel(inv.booking.startAt)} · ${tLabel(inv.booking.startAt)}–${tLabel(inv.booking.endAt)}`} />
          ) : (
            <Info C={C} label="Ngày lập" value={dayTimeLabel(inv.issuedAt)} />
          )}
          {!!inv.method && <Info C={C} label="Thanh toán" value={METHOD[inv.method]} />}
          {!!inv.paidAt && inv.paidAt !== inv.issuedAt && <Info C={C} label="Đã thu lúc" value={dayTimeLabel(inv.paidAt)} />}
          {!!inv.staff && <Info C={C} label="Người lập" value={inv.staff} />}
          {!!inv.refund?.settled && (
            <Info C={C} label="Tiền cọc" value={inv.refund.settled === "refunded" ? `${t("Đã hoàn")} ${fmtVND(inv.refund.amount)}` : "Giữ lại"} />
          )}
          {!!inv.note && <Info C={C} label="Ghi chú" value={inv.note} />}

          {!!inv.proofUrl && (
            <TouchableOpacity activeOpacity={0.9} onPress={() => Linking.openURL(inv.proofUrl!)} style={{ marginTop: SP.lg }}>
              <Text style={{ color: C.sub, fontSize: 13, fontWeight: "600", marginBottom: 8 }}>Ảnh chuyển khoản của khách</Text>
              <Image source={{ uri: inv.proofUrl }} style={[styles.proof, { backgroundColor: C.field }]} resizeMode="contain" />
            </TouchableOpacity>
          )}
        </ScrollView>

        <View style={{ paddingHorizontal: SP.xl, gap: 10, paddingTop: SP.sm }}>
          {!!collectLabel && <PrimaryButton C={C} color={C.success} icon="checkmark-circle" label={collectLabel} disabled={busy} onPress={collect} />}
          {inv.type === "event" && !!inv.eventId && can("events.manage") && (
            <GhostButton
              C={C}
              icon="ticket-outline"
              label="Mở sự kiện"
              onPress={() => {
                onClose();
                router.push({ pathname: "/owner/venue/[id]/event/[eventId]" as any, params: { id: venueId, eventId: inv.eventId } });
              }}
            />
          )}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <GhostButton C={C} icon="print-outline" label="In" onPress={print} style={{ flex: 1 }} />
            <GhostButton C={C} icon="share-outline" label="Gửi PDF" onPress={() => shareHtmlAsPdf(html(), `HoaDon-${inv.code}`)} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </View>
  );
}

function Info({ C, label, value, strong }: { C: Pal; label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: "row", gap: 16, paddingVertical: 4 }}>
      <Text style={{ color: strong ? C.text : C.sub, fontSize: strong ? 15.5 : 13.5, fontWeight: strong ? "800" : "500" }}>{label}</Text>
      <Text style={{ flex: 1, textAlign: "right", color: C.text, fontSize: strong ? 15.5 : 13.5, fontWeight: strong ? "900" : "600", fontVariant: ["tabular-nums"] }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  wrap: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(2,6,23,0.6)" },
  sheet: { maxHeight: "90%", borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl, paddingTop: 10 },
  customer: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: R.md, marginTop: SP.lg },
  avatar: { width: 38, height: 38, borderRadius: 19 },
  callBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  dash: { borderTopWidth: 1, borderStyle: "dashed", marginVertical: SP.lg, opacity: 0.5 },
  proof: { width: "100%", height: 280, borderRadius: R.md },
});
