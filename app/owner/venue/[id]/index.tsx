import { withNotificationHeader } from "@/components/GlobalNotificationShell";
// app/owner/venue/[id]/index.tsx — Bảng điều khiển cụm sân: hero + menu + lịch đặt trong ngày
import React, { useMemo, useState } from "react";
import { View, ScrollView, TouchableOpacity, StyleSheet, RefreshControl, ActivityIndicator, Image, Modal, Alert, Linking } from "react-native";
import { Text } from "@/components/ui/i18nText";
import { Ionicons } from "@expo/vector-icons";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useTheme } from "@react-navigation/native";
import { sk } from "@/hooks/uiVersion";
import { useGetVenueQuery } from "@/slices/venuesApiSlice";
import {
  useListVenueBookingsQuery,
  useApproveBookingMutation,
  useRejectBookingMutation,
  useSetBookingPaymentMutation,
  useCheckInBookingMutation,
  useUpdateBookingStatusMutation,
} from "@/slices/bookingsApiSlice";
import DateTimePickerModal from "react-native-modal-datetime-picker";
import { useGetMyVenueAccessQuery } from "@/slices/venueStaffApiSlice";
import { useListVenueInvoicesQuery } from "@/slices/venueOwnerApiSlice";
import { askCollectMethod, INVOICE_PERMS, InvoiceRow, InvoiceSheet, type Invoice } from "@/components/courts/invoices";
import { LinearGradient } from "expo-linear-gradient";
import { t } from "@/utils/i18n";
import { fmtVND, pal, tLabel, toDateInput, addDays, dLabel, dtLabel, BOOKING_STATUS } from "@/utils/courtFormat";
import { Card, Chip, Empty, PrimaryButton, GhostButton, SheetHandle, shadow, R, SP } from "@/components/courts/ui";

// perm = quyền cần để thấy mục (chuỗi, hoặc mảng = có 1 trong các quyền); bỏ trống = ai vào được trang cũng thấy
type MenuItem = { key: string; label: string; icon: any; route: string; perm?: string | string[] };
// Bốn việc làm hằng ngày, đặt ngay dưới ảnh sân
const QUICK: MenuItem[] = [
  { key: "walkin", label: "Đặt hộ", icon: "person-add", route: "walkin", perm: "bookings.manage" },
  { key: "products", label: "Bán hàng", icon: "cart", route: "products", perm: "pos.sell" },
  { key: "invoices", label: "Hoá đơn", icon: "receipt", route: "invoices", perm: INVOICE_PERMS },
  { key: "revenue", label: "Doanh thu", icon: "bar-chart", route: "revenue", perm: "revenue.view" },
];
const GROUPS: { title: string; tint: string; items: MenuItem[] }[] = [
  {
    title: "Lịch sân",
    tint: "#22c1d6",
    items: [
      { key: "recurring", label: "Định kỳ", icon: "repeat-outline", route: "recurring", perm: "recurring.manage" },
      { key: "blocks", label: "Khoá sân", icon: "lock-closed-outline", route: "blocks", perm: "blocks.manage" },
      { key: "events", label: "Sự kiện", icon: "ticket-outline", route: "events", perm: "events.manage" },
      { key: "no-show", label: "Khách bỏ hẹn", icon: "alert-circle-outline", route: "no-show", perm: "analytics.view" },
    ],
  },
  {
    title: "Kinh doanh",
    tint: "#f59e0b",
    items: [
      { key: "packages", label: "Gói / thẻ", icon: "card-outline", route: "packages", perm: "packages.manage" },
      { key: "promos", label: "Mã giảm", icon: "pricetag-outline", route: "promos", perm: "promos.manage" },
      { key: "analytics", label: "Phân tích", icon: "pie-chart-outline", route: "analytics", perm: "analytics.view" },
    ],
  },
  {
    title: "Camera",
    tint: "#a78bfa",
    items: [
      { key: "imou-live", label: "Xem live cam", icon: "videocam-outline", route: "imou-live" },
      { key: "imou-playback", label: "Xem lại cam", icon: "film-outline", route: "imou-playback-list" },
      { key: "clip-approvals", label: "Duyệt cắt clip", icon: "cut-outline", route: "clip-approvals", perm: "bookings.manage" },
    ],
  },
  {
    title: "Thiết lập",
    tint: "#94a3b8",
    items: [
      { key: "edit", label: "Cài đặt sân", icon: "settings-outline", route: "edit", perm: "venue.edit" },
      { key: "staff", label: "Nhân viên", icon: "people-outline", route: "staff", perm: "staff.manage" },
      { key: "imou", label: "Cài đặt cam Imou", icon: "options-outline", route: "imou-login", perm: "venue.edit" },
      { key: "clip-cam", label: "Quyền Cắt Cam Sân", icon: "shield-checkmark-outline", route: "clip-cam", perm: "venue.edit" },
    ],
  },
];
// "Đặt hộ" tái dùng màn đặt công khai (owner → tự confirmed)
const openTile = (m: MenuItem, id: string) =>
  m.key === "walkin"
    ? router.push({ pathname: "/courts/[id]", params: { id, walkin: "1" } })
    : router.push({ pathname: `/owner/venue/[id]/${m.route}` as any, params: { id } });

export default function OwnerVenueHub() {
  const { id, tab: initialTab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const theme = useTheme();
  const C = useMemo(() => pal(!!theme.dark), [theme.dark]);
  const today = toDateInput();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [picker, setPicker] = useState<null | "from" | "to">(null);
  const [bill, setBill] = useState<any>(null);
  const [tab, setTab] = useState<"manage" | "bookings">(initialTab === "bookings" ? "bookings" : "manage");
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [pulling, setPulling] = useState(false);

  const { data: venue } = useGetVenueQuery(id, { skip: !id });
  const { data: access } = useGetMyVenueAccessQuery(id, { skip: !id });
  const canManage = !!access?.canManage;
  const myPerms: string[] = access?.permissions || [];
  const can = (p?: string | string[]) => canManage || !p || (Array.isArray(p) ? p : [p]).some((x) => myPerms.includes(x));
  const quick = QUICK.filter((m) => can(m.perm));
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter((m) => can(m.perm)) })).filter((g) => g.items.length);
  const canViewBookings = can("bookings.view");
  const canViewInvoices = !!access && can(INVOICE_PERMS);
  // Đầu trang luôn hiển thị số liệu HÔM NAY; danh sách lịch đặt lọc theo khoảng from→to
  const { data: todayData, refetch: refetchToday } = useListVenueBookingsQuery({ venueId: id, date: today }, { skip: !id || !canViewBookings });
  const { data: awaitingData, refetch: refetchAwaiting } = useListVenueBookingsQuery({ venueId: id, status: "awaiting_approval" }, { skip: !id || !canViewBookings });
  const { data: todayInvoices, refetch: refetchInvoices } = useListVenueInvoicesQuery(
    { venueId: id, from: today, to: today },
    { skip: !id || !canViewInvoices, refetchOnMountOrArgChange: true },
  );
  const { data, isLoading, refetch } = useListVenueBookingsQuery({ venueId: id, from, to }, { skip: !id || !canViewBookings });
  const [approve, { isLoading: approving }] = useApproveBookingMutation();
  const [reject, { isLoading: rejecting }] = useRejectBookingMutation();
  const [setPayment] = useSetBookingPaymentMutation();
  const [checkIn] = useCheckInBookingMutation();
  const [updateStatus] = useUpdateBookingStatusMutation();

  const todayItems: any[] = todayData || [];
  const active = todayItems.filter((b) => b.status !== "cancelled");
  const revenue =
    todayInvoices?.summary?.paidTotal ??
    active.filter((b) => b.payment?.status === "Paid").reduce((s, b) => s + (Number(b.totalPrice) || 0), 0);
  const recent: Invoice[] = (todayInvoices?.items || []).filter((i: Invoice) => i.status !== "cancelled").slice(0, 3);
  const awaitingItems: any[] = awaitingData || [];
  const awaiting = awaitingItems.length;

  const items: any[] = data || [];
  const multiDay = from !== to;
  const rangeRevenue = items.filter((b) => b.payment?.status === "Paid").reduce((s, b) => s + (Number(b.totalPrice) || 0), 0);
  const setPreset = (f: string, t: string) => { setFrom(f); setTo(t); };

  // Bill chờ duyệt có thể nằm ở ngày khác → mở lịch với khoảng ngày bao trùm hết các bill đó
  const showAwaiting = () => {
    const days = awaitingItems.map((b) => toDateInput(new Date(b.startAt))).sort();
    if (days.length) setPreset(days[0], days[days.length - 1]);
    setTab("bookings");
  };
  const onPull = async () => {
    setPulling(true);
    const jobs: Promise<any>[] = [];
    if (canViewBookings) jobs.push(refetch(), refetchToday(), refetchAwaiting());
    if (canViewInvoices) jobs.push(refetchInvoices());
    await Promise.allSettled(jobs);
    setPulling(false);
  };

  // Lượt chờ duyệt đi qua "approve" (báo cho khách); lượt đã xác nhận chỉ ghi nhận thanh toán
  const collect = (b: any) =>
    askCollectMethod(b.code, b.totalPrice, (method) =>
      run(() =>
        ["pending", "awaiting_approval"].includes(b.status)
          ? approve({ id: b._id, venueId: id, method }).unwrap()
          : setPayment({ id: b._id, status: "Paid", method, venueId: id }).unwrap(),
      ),
    );

  const run = async (fn: () => Promise<any>) => {
    try { await fn(); } catch (e: any) { Alert.alert("Lỗi", e?.data?.message || "Thao tác thất bại"); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen
        options={{
          title: t("Quản lý sân"),
          headerRight: withNotificationHeader(() => (
            <TouchableOpacity onPress={() => router.push("/owner/scan")} hitSlop={8} style={[styles.hdrBtn, { backgroundColor: C.accentSoft }]}>
              <Ionicons name="qr-code-outline" size={18} color={C.accent} />
            </TouchableOpacity>
          )),
        }}
      />
      <ScrollView
        contentContainerStyle={{ padding: SP.lg, paddingBottom: 48 }}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={onPull} tintColor={C.accent} />}
      >
        {/* Ảnh sân + số liệu hôm nay */}
        <View style={[styles.cover, shadow(C.dark, 3)]}>
          <View style={[StyleSheet.absoluteFill, { borderRadius: R.xl, overflow: "hidden", backgroundColor: "#0f172a" }]}>
            {venue?.images?.[0] ? (
              <Image source={{ uri: venue.images[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            ) : (
              <LinearGradient colors={C.heroGrad} style={StyleSheet.absoluteFill} />
            )}
            <LinearGradient colors={["rgba(6,12,28,0.58)", "rgba(6,12,28,0.74)", "rgba(6,12,28,0.95)"]} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
          </View>
          <Text style={styles.coverTitle} numberOfLines={2}>{venue?.name || "Cụm sân"}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 4 }}>
            <Ionicons name="location-outline" size={13} color="rgba(255,255,255,0.85)" />
            <Text style={styles.coverSub} numberOfLines={1}>
              {[venue?.address, venue?.province].filter(Boolean).join(", ") || (venue ? "Chưa có địa chỉ" : " ")}
            </Text>
          </View>
          {access?.roleLabel && !canManage ? <Text style={styles.coverRole}>{access.roleLabel}</Text> : null}
          <View style={{ flex: 1, minHeight: 34 }} />
          {(canViewInvoices || canViewBookings) && (
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 18 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.coverLabel}>Đã thu hôm nay</Text>
                <Text style={styles.coverMoney} numberOfLines={1} adjustsFontSizeToFit>{fmtVND(revenue)}</Text>
              </View>
              {canViewBookings && (
                <TouchableOpacity activeOpacity={0.8} onPress={() => { setPreset(today, today); setTab("bookings"); }} style={{ alignItems: "flex-end" }}>
                  <Text style={styles.coverLabel}>Lượt đặt</Text>
                  <Text style={styles.coverCount}>{active.length}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        {awaiting > 0 && (
          <TouchableOpacity activeOpacity={0.85} onPress={showAwaiting} style={[styles.notice, { backgroundColor: `${C.warning}1f` }]}>
            <Ionicons name="hourglass-outline" size={18} color={C.warning} />
            <Text style={{ flex: 1, color: C.text, fontWeight: "700", fontSize: 14 }}>{`${awaiting} bill chờ duyệt`}</Text>
            <Ionicons name="chevron-forward" size={17} color={C.warning} />
          </TouchableOpacity>
        )}

        {/* Việc hằng ngày */}
        {quick.length > 0 && (
          <View style={styles.quickRow}>
            {quick.map((m) => (
              <TouchableOpacity key={m.key} activeOpacity={0.8} onPress={() => openTile(m, id)} style={{ flex: 1, alignItems: "center" }}>
                <View style={[styles.quickIcon, { backgroundColor: C.accent }]}>
                  <Ionicons name={m.icon} size={23} color={C.onAccent} />
                </View>
                <Text style={{ color: C.text, fontWeight: "700", fontSize: 12.5, marginTop: 7 }} numberOfLines={1}>{m.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {canViewBookings && (
          <View style={[styles.seg, { backgroundColor: C.field }]}>
            {([["manage", "Quản lý"], ["bookings", "Lịch đặt"]] as const).map(([k, label]) => {
              const on = tab === k;
              return (
                <TouchableOpacity key={k} onPress={() => setTab(k)} style={[styles.segBtn, on && { backgroundColor: C.dark ? "#26314b" : C.card }]}>
                  <Text style={{ color: on ? C.text : C.sub, fontWeight: on ? "800" : "600", fontSize: 14 }}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {(tab === "manage" || !canViewBookings) && (
          <>
            {recent.length > 0 && (
              <>
                <View style={styles.blockHead}>
                  <Text style={{ color: C.text, fontWeight: "800", fontSize: 15 }}>Hoá đơn hôm nay</Text>
                  <TouchableOpacity hitSlop={10} onPress={() => router.push({ pathname: "/owner/venue/[id]/invoices" as any, params: { id } })}>
                    <Text style={{ color: C.accent, fontWeight: "700", fontSize: 13.5 }}>Xem tất cả</Text>
                  </TouchableOpacity>
                </View>
                <Card C={C} pad={0} style={{ overflow: "hidden" }}>
                  {recent.map((inv, i) => (
                    <InvoiceRow key={inv.id} C={C} inv={inv} onPress={setInvoice} last={i === recent.length - 1} />
                  ))}
                </Card>
              </>
            )}
            <View style={{ gap: SP.md, marginTop: SP.lg }}>
              {groups.map((g) => (
                <Card key={g.title} C={C} pad={0} style={{ paddingTop: 14, paddingBottom: 12, paddingHorizontal: 6 }}>
                  <Text style={{ color: C.sub, fontWeight: "700", fontSize: 13, paddingHorizontal: 10, marginBottom: 12 }}>{g.title}</Text>
                  <View style={{ flexDirection: "row" }}>
                    {g.items.map((m) => (
                      <TouchableOpacity key={m.key} activeOpacity={0.75} onPress={() => openTile(m, id)} style={styles.menuItem}>
                        <View style={[styles.menuIcon, { backgroundColor: `${g.tint}1f` }]}>
                          <Ionicons name={m.icon} size={21} color={g.tint} />
                        </View>
                        <Text style={{ color: C.text, fontSize: 12, lineHeight: 15.5, fontWeight: "600", marginTop: 7, textAlign: "center" }} numberOfLines={2}>{m.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </Card>
              ))}
            </View>
          </>
        )}

        {/* Lịch đặt */}
        {canViewBookings && tab === "bookings" && (
        <>
        {/* Bộ lọc khoảng ngày */}
        <View style={styles.rangeRow}>
          <TouchableOpacity style={[styles.dateBtn, { backgroundColor: C.card, borderColor: C.border }]} onPress={() => setPicker("from")}>
            <Ionicons name="calendar-outline" size={15} color={C.accent} />
            <View>
              <Text style={{ color: C.muted, fontSize: 10 }}>Từ ngày</Text>
              <Text style={{ color: C.text, fontWeight: "700", fontSize: 13 }}>{from.split("-").reverse().join("/")}</Text>
            </View>
          </TouchableOpacity>
          <Ionicons name="arrow-forward" size={16} color={C.muted} />
          <TouchableOpacity style={[styles.dateBtn, { backgroundColor: C.card, borderColor: C.border }]} onPress={() => setPicker("to")}>
            <Ionicons name="calendar-outline" size={15} color={C.accent} />
            <View>
              <Text style={{ color: C.muted, fontSize: 10 }}>Đến ngày</Text>
              <Text style={{ color: C.text, fontWeight: "700", fontSize: 13 }}>{to.split("-").reverse().join("/")}</Text>
            </View>
          </TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -SP.lg }} contentContainerStyle={{ paddingHorizontal: SP.lg, gap: 8, paddingVertical: 2 }}>
          {[
            { k: "today", lbl: "Hôm nay", f: today, t: today },
            { k: "7d", lbl: "7 ngày tới", f: today, t: addDays(today, 6) },
            { k: "30d", lbl: "30 ngày tới", f: today, t: addDays(today, 29) },
            { k: "past7", lbl: "7 ngày qua", f: addDays(today, -6), t: today },
          ].map((p) => {
            const on = from === p.f && to === p.t;
            return (
              <TouchableOpacity key={p.k} onPress={() => setPreset(p.f, p.t)} style={[styles.presetChip, { backgroundColor: on ? C.accent : C.field }]}>
                <Text style={{ color: on ? C.onAccent : C.text, fontWeight: "700", fontSize: 12 }}>{p.lbl}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        {multiDay && (
          <View style={{ flexDirection: "row", gap: 16, marginTop: 8 }}>
            <Text style={{ color: C.sub, fontSize: 12.5 }}>{items.length} lượt</Text>
            <Text style={{ color: C.sub, fontSize: 12.5 }}>Đã thu: <Text style={{ color: C.success, fontWeight: "700" }}>{fmtVND(rangeRevenue)}</Text></Text>
          </View>
        )}

        <View style={{ marginTop: SP.md }}>
          {isLoading ? (
            <ActivityIndicator color={C.accent} style={{ marginTop: 20 }} />
          ) : items.length === 0 ? (
            <Card C={C} pad={0}><Empty C={C} title="Chưa có lượt đặt" subtitle="Khoảng thời gian này chưa có khách đặt sân." /></Card>
          ) : (
            items.map((b) => {
              const st = BOOKING_STATUS[b.status] || BOOKING_STATUS.pending;
              const paid = b.payment?.status === "Paid";
              const checkedIn = !!b.ticket?.checkedInAt;
              const awaitingBill = b.status === "awaiting_approval";
              return (
                <Card key={b._id} C={C} pad={0} style={[{ marginBottom: SP.md, overflow: "hidden" }, awaitingBill && { borderColor: C.info, borderWidth: 1 }]}>
                  <View style={{ flexDirection: "row" }}>
                    <View style={[styles.timeCol, { backgroundColor: `${st.color}18` }]}>
                      {multiDay && <Text style={{ color: st.color, fontWeight: "800", fontSize: 11, marginBottom: 1 }}>{dLabel(b.startAt)}</Text>}
                      <Text style={{ color: st.color, fontWeight: "900", fontSize: 16 }}>{tLabel(b.startAt)}</Text>
                      <Text style={{ color: st.color, fontSize: 11, opacity: 0.85 }}>→ {tLabel(b.endAt)}</Text>
                    </View>
                    <View style={{ flex: 1, padding: 12, minWidth: 0 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <Text style={{ color: C.text, fontWeight: "800", flex: 1 }} numberOfLines={1}>
                          {b.customerName || b.user?.name || "Khách"}
                        </Text>
                        <Chip C={C} color={st.color} label={st.label} small />
                      </View>
                      <Text style={{ color: C.sub, fontSize: 12.5, marginTop: 3 }} numberOfLines={1}>
                        {b.court?.name}{b.customerPhone || b.user?.phone ? ` · ${b.customerPhone || b.user?.phone}` : ""} · <Text style={{ color: C.text, fontWeight: "700" }}>{fmtVND(b.totalPrice)}</Text>
                      </Text>
                      {checkedIn && <Text style={{ color: C.success, fontSize: 12, marginTop: 3, fontWeight: "700" }}>✓ Check-in {dtLabel(b.ticket.checkedInAt)}</Text>}
                      <View style={styles.actions}>
                        {b.payment?.proofUrl && (
                          <ActBtn C={C} icon="receipt-outline" label={awaitingBill ? "Duyệt bill" : "Xem bill"} primary={awaitingBill} color={C.info} onPress={() => setBill(b)} />
                        )}
                        {b.status === "confirmed" && !checkedIn && (
                          <ActBtn C={C} icon="checkmark-done" label="Check-in" primary color={C.success} onPress={() => run(() => checkIn({ token: b.ticket?.token, venueId: id }).unwrap())} />
                        )}
                        {!paid && b.status !== "cancelled" && (
                          <ActBtn C={C} icon="cash-outline" label="Đã thu" color={C.success} onPress={() => collect(b)} />
                        )}
                        {["pending", "awaiting_approval", "confirmed"].includes(b.status) && (
                          <ActBtn C={C} icon="close" label="Huỷ" color={C.muted} onPress={() => Alert.alert("Huỷ lượt đặt", `#${b.code}?`, [{ text: "Không" }, { text: "Huỷ đơn", style: "destructive", onPress: () => run(() => updateStatus({ id: b._id, status: "cancelled", venueId: id }).unwrap()) }])} />
                        )}
                      </View>
                    </View>
                  </View>
                </Card>
              );
            })
          )}
        </View>
        </>
        )}
      </ScrollView>

      <InvoiceSheet C={C} venueId={id} venue={venue} inv={invoice} can={can} onClose={() => setInvoice(null)} />

      {/* Modal duyệt bill */}
      <Modal visible={!!bill} transparent animationType="slide" onRequestClose={() => setBill(null)}>
        <View style={styles.modalWrap}>
          <View style={[styles.modal, { backgroundColor: C.card }, shadow(C.dark, 3)]}>
            <SheetHandle C={C} />
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <Text style={{ color: C.text, fontWeight: "900", fontSize: 18 }}>Bill chuyển khoản</Text>
              <TouchableOpacity onPress={() => setBill(null)} style={[styles.hdrBtn, { backgroundColor: C.field }]}><Ionicons name="close" size={18} color={C.sub} /></TouchableOpacity>
            </View>
            {bill && (
              <>
                <Text style={{ color: C.sub, marginBottom: 12 }}>
                  #{bill.code} · {bill.customerName || bill.user?.name} · {tLabel(bill.startAt)}–{tLabel(bill.endAt)} · <Text style={{ color: C.text, fontWeight: "800" }}>{fmtVND(bill.totalPrice)}</Text>
                </Text>
                {bill.payment?.proofUrl ? (
                  <TouchableOpacity activeOpacity={0.9} onPress={() => Linking.openURL(bill.payment.proofUrl)}>
                    <Image source={{ uri: bill.payment.proofUrl }} style={[styles.billImg, { borderColor: C.border }]} resizeMode="contain" />
                  </TouchableOpacity>
                ) : null}
                {bill.status === "awaiting_approval" && (
                  <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
                    <GhostButton
                      C={C}
                      color={C.danger}
                      label="Từ chối"
                      disabled={rejecting}
                      style={{ flex: 1, borderColor: C.danger }}
                      onPress={() => (Alert as any).prompt
                        ? (Alert as any).prompt("Từ chối bill", "Lý do:", (reason: string) => run(async () => { await reject({ id: bill._id, reason: reason || "", venueId: id }).unwrap(); setBill(null); }))
                        : run(async () => { await reject({ id: bill._id, reason: "", venueId: id }).unwrap(); setBill(null); })}
                    />
                    <PrimaryButton C={C} color={C.success} icon="checkmark-circle" label="Duyệt — đã nhận tiền" disabled={approving} style={{ flex: 1.4 }} onPress={() => run(async () => { await approve({ id: bill._id, venueId: id }).unwrap(); setBill(null); })} />
                  </View>
                )}
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Chọn ngày (từ / đến) — xem lịch đặt bất kỳ khoảng thời gian */}
      <DateTimePickerModal
        isVisible={!!picker}
        mode="date"
        date={new Date(`${(picker === "to" ? to : from)}T12:00:00`)}
        onConfirm={(d) => {
          const s = toDateInput(d);
          if (picker === "from") { setFrom(s); if (s > to) setTo(s); }
          else if (picker === "to") { setTo(s); if (s < from) setFrom(s); }
          setPicker(null);
        }}
        onCancel={() => setPicker(null)}
      />
    </View>
  );
}

function ActBtn({ C, icon, label, onPress, primary, color }: any) {
  const c = color || C.accent;
  return (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress} style={[styles.act, primary ? { backgroundColor: c } : { backgroundColor: `${c}1a` }]}>
      <Ionicons name={icon} size={14} color={primary ? sk("#06111f", "#FFFFFF") : c} />
      <Text style={{ color: primary ? sk("#06111f", "#FFFFFF") : c, fontWeight: "700", fontSize: 12 }}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  hdrBtn: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  cover: { minHeight: 188, borderRadius: R.xl, padding: SP.xl },
  coverTitle: { color: "#fff", fontWeight: "900", fontSize: 23, lineHeight: 28, letterSpacing: -0.4 },
  coverSub: { flex: 1, color: "rgba(255,255,255,0.85)", fontSize: 13 },
  coverRole: { alignSelf: "flex-start", overflow: "hidden", color: "#fff", backgroundColor: "rgba(255,255,255,0.18)", fontSize: 12, fontWeight: "700", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, marginTop: 8 },
  coverLabel: { color: "rgba(255,255,255,0.8)", fontSize: 12.5 },
  coverMoney: { color: "#fff", fontWeight: "900", fontSize: 30, lineHeight: 36, letterSpacing: -0.7, fontVariant: ["tabular-nums"] },
  coverCount: { color: "#fff", fontWeight: "900", fontSize: 22, lineHeight: 34, fontVariant: ["tabular-nums"] },
  notice: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 13, borderRadius: R.md, marginTop: SP.md },
  quickRow: { flexDirection: "row", marginTop: SP.xl },
  quickIcon: { width: 54, height: 54, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  seg: { flexDirection: "row", borderRadius: R.sm, padding: 3, marginTop: SP.xl },
  segBtn: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 10 },
  blockHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: SP.xl, marginBottom: 10 },
  menuItem: { width: "25%", alignItems: "center", paddingHorizontal: 4 },
  menuIcon: { width: 46, height: 46, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  rangeRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: SP.lg, marginBottom: 10 },
  dateBtn: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  presetChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  timeCol: { width: 82, alignItems: "center", justifyContent: "center", paddingVertical: 12 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  act: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 10 },
  modalWrap: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(2,6,23,0.6)" },
  modal: { padding: SP.xl, borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl, paddingBottom: 36, maxHeight: "88%" },
  billImg: { width: "100%", height: 340, borderRadius: R.md, backgroundColor: "#000", borderWidth: StyleSheet.hairlineWidth },
});
