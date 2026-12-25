// app/owner/venue/[id]/invoices.tsx — Hoá đơn của cụm sân: tiền sân, bán hàng, gói/thẻ, vé sự kiện
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, SectionList, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams } from "expo-router";
import { useTheme } from "@react-navigation/native";
import DateTimePickerModal from "react-native-modal-datetime-picker";
import { withNotificationHeader } from "@/components/GlobalNotificationShell";
import { Text } from "@/components/ui/i18nText";
import { TextInput } from "@/components/ui/i18nTextInput";
import { t } from "@/utils/i18n";
import { addDays, fmtVND, pal, toDateInput, WEEKDAYS_SHORT, weekdayOf } from "@/utils/courtFormat";
import { invoiceReportHtml } from "@/utils/receiptHtml";
import { useGetVenueQuery } from "@/slices/venuesApiSlice";
import { useGetMyVenueAccessQuery } from "@/slices/venueStaffApiSlice";
import { useListVenueInvoicesQuery } from "@/slices/venueOwnerApiSlice";
import { Card, Empty, GhostButton, R, SP } from "@/components/courts/ui";
import { INVOICE_TYPE, InvoiceRow, InvoiceSheet, shareHtmlAsPdf, type Invoice } from "@/components/courts/invoices";

const dmy = (s: string) => s.split("-").reverse().join("/");
const STATUS = [
  { key: "", label: "Tất cả", count: "all" },
  { key: "paid", label: "Đã thu", count: "paid" },
  { key: "unpaid", label: "Chưa thu", count: "unpaid" },
  { key: "cancelled", label: "Đã huỷ", count: "cancelled" },
];

function presets(today: string) {
  const monthStart = `${today.slice(0, 8)}01`;
  const lastMonthEnd = addDays(monthStart, -1);
  return [
    { key: "today", label: "Hôm nay", from: today, to: today },
    { key: "7d", label: "7 ngày", from: addDays(today, -6), to: today },
    { key: "month", label: "Tháng này", from: monthStart, to: today },
    { key: "last", label: "Tháng trước", from: `${lastMonthEnd.slice(0, 8)}01`, to: lastMonthEnd },
  ];
}

export default function InvoicesScreen() {
  const { id, status: initialStatus } = useLocalSearchParams<{ id: string; status?: string }>();
  const theme = useTheme();
  const C = useMemo(() => pal(!!theme.dark), [theme.dark]);
  const today = toDateInput();
  const ranges = useMemo(() => presets(today), [today]);

  const [range, setRange] = useState({ from: ranges[1].from, to: today });
  const [type, setType] = useState("");
  const [status, setStatus] = useState(initialStatus || "");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [picker, setPicker] = useState<null | "from" | "to">(null);
  const [open, setOpen] = useState<Invoice | null>(null);
  const [pulling, setPulling] = useState(false);

  useEffect(() => {
    const h = setTimeout(() => setQ(text.trim()), 350);
    return () => clearTimeout(h);
  }, [text]);

  const { data: venue } = useGetVenueQuery(id, { skip: !id });
  const { data: access } = useGetMyVenueAccessQuery(id, { skip: !id });
  const can = useCallback((p: string) => !!access?.canManage || (access?.permissions || []).includes(p), [access]);
  const { data, error, isLoading, isFetching, refetch } = useListVenueInvoicesQuery(
    { venueId: id, ...range, type, status, q },
    { skip: !id, refetchOnMountOrArgChange: true },
  );

  const sum = data?.summary;
  const items: Invoice[] = useMemo(() => data?.items || [], [data]);
  const types: Invoice["type"][] = data?.types || [];
  const sections = useMemo(() => {
    const map = new Map<string, Invoice[]>();
    for (const inv of items) {
      const day = toDateInput(new Date(inv.issuedAt));
      map.set(day, [...(map.get(day) || []), inv]);
    }
    return [...map].map(([day, list]) => ({
      day,
      paid: list.reduce((s, i) => s + (i.status === "paid" && i.method !== "package" ? i.amount : 0), 0),
      data: list,
    }));
  }, [items]);

  const dayTitle = (day: string) =>
    day === today ? t("Hôm nay") : day === addDays(today, -1) ? t("Hôm qua") : `${WEEKDAYS_SHORT[weekdayOf(day)]}, ${dmy(day)}`;
  const period = range.from === range.to ? dmy(range.from) : `${dmy(range.from)} – ${dmy(range.to)}`;
  const collected = (sum?.cash || 0) + (sum?.transfer || 0);
  const filtered = !!(type || status || q);
  const money = (n?: number) => (sum ? fmtVND(n) : "–");

  const shareReport = () =>
    shareHtmlAsPdf(
      invoiceReportHtml(
        { name: venue?.name },
        period,
        items,
        items.reduce((s, i) => s + (i.status === "paid" && i.method !== "package" ? i.amount : 0), 0),
        items.reduce((s, i) => s + (i.status === "unpaid" ? i.amount : 0), 0),
      ),
      `BangKe-${range.from}-${range.to}`,
    );

  const header = (
    <View style={{ gap: SP.md, paddingBottom: SP.xs }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.bleed} contentContainerStyle={styles.bleedContent}>
        {ranges.map((r) => (
          <Pill key={r.key} C={C} on={range.from === r.from && range.to === r.to} label={r.label} onPress={() => setRange({ from: r.from, to: r.to })} />
        ))}
      </ScrollView>

      <Card C={C} pad={SP.lg}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <TouchableOpacity onPress={() => setPicker("from")} style={[styles.date, { backgroundColor: C.field }]} accessibilityLabel={t("Từ ngày")}>
            <Text style={{ color: C.text, fontWeight: "700", fontSize: 13 }}>{dmy(range.from)}</Text>
          </TouchableOpacity>
          <Ionicons name="arrow-forward" size={13} color={C.sub} />
          <TouchableOpacity onPress={() => setPicker("to")} style={[styles.date, { backgroundColor: C.field }]} accessibilityLabel={t("Đến ngày")}>
            <Text style={{ color: C.text, fontWeight: "700", fontSize: 13 }}>{dmy(range.to)}</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
          {isFetching && !pulling ? <ActivityIndicator size="small" color={C.accent} /> : null}
        </View>

        <Text style={{ color: C.sub, fontSize: 13, marginTop: SP.lg }}>Đã thu</Text>
        <Text style={{ color: C.text, fontWeight: "900", fontSize: 32, letterSpacing: -0.8, marginTop: 2, fontVariant: ["tabular-nums"] }} numberOfLines={1} adjustsFontSizeToFit>
          {money(sum?.paidTotal)}
        </Text>
        <View style={[styles.bar, { backgroundColor: C.field }]}>
          {collected > 0 && (
            <>
              <View style={{ flex: sum.transfer, backgroundColor: C.accent }} />
              <View style={{ flex: sum.cash, backgroundColor: C.gold }} />
            </>
          )}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 10, marginTop: 12 }}>
          <Figure C={C} dot={C.accent} label="Chuyển khoản" value={money(sum?.transfer)} />
          <Figure C={C} dot={C.gold} label="Tiền mặt" value={money(sum?.cash)} />
          <Figure C={C} label="Chưa thu" value={money(sum?.unpaidTotal)} color={sum?.unpaidTotal > 0 ? C.warning : undefined} />
        </View>
      </Card>

      <View style={[styles.search, { backgroundColor: C.card, borderColor: C.border }]}>
        <Ionicons name="search" size={17} color={C.sub} />
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Tìm tên khách, số điện thoại, mã hoá đơn"
          placeholderTextColor={C.sub}
          autoCorrect={false}
          returnKeyType="search"
          style={{ flex: 1, color: C.text, fontSize: 14.5, paddingVertical: 11 }}
        />
        {!!text && (
          <TouchableOpacity onPress={() => setText("")} hitSlop={10} accessibilityLabel={t("Xoá")}>
            <Ionicons name="close-circle" size={18} color={C.sub} />
          </TouchableOpacity>
        )}
      </View>

      {types.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.bleed} contentContainerStyle={styles.bleedContent}>
          <Pill C={C} on={!type} label="Mọi loại" onPress={() => setType("")} />
          {types.map((k) => (
            <Pill key={k} C={C} on={type === k} icon={INVOICE_TYPE[k].icon} label={INVOICE_TYPE[k].label} count={sum?.byType?.[k]?.count} onPress={() => setType(type === k ? "" : k)} />
          ))}
        </ScrollView>
      )}

      <View style={[styles.seg, { backgroundColor: C.field }]}>
        {STATUS.map((s) => {
          const on = status === s.key;
          return (
            <TouchableOpacity key={s.key} onPress={() => setStatus(s.key)} style={[styles.segBtn, on && { backgroundColor: C.dark ? "#26314b" : C.card }]}>
              <Text style={{ color: on ? C.text : C.sub, fontWeight: on ? "800" : "600", fontSize: 12.5 }} numberOfLines={1}>
                {t(s.label)} {sum?.counts?.[s.count] ?? ""}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen
        options={{
          title: t("Hoá đơn"),
          headerRight: withNotificationHeader(() => (
            <TouchableOpacity onPress={shareReport} disabled={!items.length} hitSlop={8} style={[styles.hdrBtn, { backgroundColor: C.accentSoft, opacity: items.length ? 1 : 0.4 }]} accessibilityLabel={t("Gửi bảng kê PDF")}>
              <Ionicons name="share-outline" size={18} color={C.accent} />
            </TouchableOpacity>
          )),
        }}
      />
      <SectionList
        sections={sections}
        keyExtractor={(i) => i.id}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ padding: SP.lg, paddingBottom: 48 }}
        ListHeaderComponent={header}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={async () => {
              setPulling(true);
              await refetch();
              setPulling(false);
            }}
            tintColor={C.accent}
          />
        }
        renderSectionHeader={({ section }: any) => (
          <View style={styles.dayRow}>
            <Text style={{ color: C.text, fontWeight: "800", fontSize: 14 }}>{dayTitle(section.day)}</Text>
            <Text style={{ color: C.sub, fontWeight: "600", fontSize: 13, fontVariant: ["tabular-nums"] }}>{t("Đã thu")} {fmtVND(section.paid)}</Text>
          </View>
        )}
        renderItem={({ item, index, section }: any) => {
          const last = index === section.data.length - 1;
          return (
            <View
              style={[
                { backgroundColor: C.card, overflow: "hidden" },
                index === 0 && { borderTopLeftRadius: R.lg, borderTopRightRadius: R.lg },
                last && { borderBottomLeftRadius: R.lg, borderBottomRightRadius: R.lg },
              ]}
            >
              <InvoiceRow C={C} inv={item} onPress={setOpen} last={last} />
            </View>
          );
        }}
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} />
          ) : error ? (
            <Empty
              C={C}
              icon="cloud-offline-outline"
              title="Chưa tải được hoá đơn"
              subtitle={(error as any)?.data?.message || "Kiểm tra mạng rồi thử lại."}
              action={<GhostButton C={C} icon="refresh" label="Thử lại" onPress={refetch} />}
            />
          ) : (
            <Empty
              C={C}
              icon="receipt-outline"
              title={filtered ? "Không có hoá đơn khớp bộ lọc" : "Chưa có hoá đơn"}
              subtitle={filtered ? "Thử bỏ bớt bộ lọc hoặc đổi khoảng ngày." : "Tiền sân, bán hàng, gói thẻ và vé sự kiện sẽ hiện ở đây."}
              action={
                filtered ? (
                  <GhostButton C={C} label="Bỏ bộ lọc" onPress={() => { setType(""); setStatus(""); setText(""); setQ(""); }} />
                ) : undefined
              }
            />
          )
        }
        ListFooterComponent={
          items.length > 0 ? (
            <Text style={{ color: C.sub, fontSize: 12, textAlign: "center", marginTop: SP.lg, lineHeight: 17 }}>
              {data?.truncated ? "Khoảng ngày này có quá nhiều hoá đơn, chỉ hiện 1.000 hoá đơn mới nhất." : "Tiền sân được xếp theo ngày chơi."}
            </Text>
          ) : null
        }
      />

      <InvoiceSheet C={C} venueId={id} venue={venue} inv={open} can={can} onClose={() => setOpen(null)} />

      <DateTimePickerModal
        isVisible={!!picker}
        mode="date"
        date={new Date(`${picker === "to" ? range.to : range.from}T12:00:00`)}
        onConfirm={(d) => {
          const s = toDateInput(d);
          setRange((r) =>
            picker === "from" ? { from: s, to: s > r.to ? s : r.to } : { from: s < r.from ? s : r.from, to: s },
          );
          setPicker(null);
        }}
        onCancel={() => setPicker(null)}
      />
    </View>
  );
}

function Pill({ C, on, label, icon, count, onPress }: any) {
  return (
    <TouchableOpacity onPress={onPress} style={[styles.pill, { backgroundColor: on ? C.accent : C.card, borderColor: on ? C.accent : C.border }]}>
      {icon ? <Ionicons name={icon} size={15} color={on ? C.onAccent : C.sub} /> : null}
      <Text style={{ color: on ? C.onAccent : C.text, fontWeight: "700", fontSize: 13 }}>{label}</Text>
      {count ? <Text style={{ color: on ? C.onAccent : C.sub, fontWeight: "600", fontSize: 12.5 }}>{count}</Text> : null}
    </TouchableOpacity>
  );
}

function Figure({ C, dot, label, value, color }: any) {
  return (
    <View style={{ flexGrow: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        {dot ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot }} /> : null}
        <Text style={{ color: C.sub, fontSize: 12 }} numberOfLines={1}>{label}</Text>
      </View>
      <Text style={{ color: color || C.text, fontWeight: "800", fontSize: 14, marginTop: 3, fontVariant: ["tabular-nums"] }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hdrBtn: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  bleed: { flexGrow: 0, marginHorizontal: -SP.lg },
  bleedContent: { paddingHorizontal: SP.lg, gap: 8 },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  date: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 10 },
  bar: { flexDirection: "row", height: 8, borderRadius: 4, overflow: "hidden", marginTop: 12, gap: 2 },
  search: { flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 13, borderRadius: R.md, borderWidth: StyleSheet.hairlineWidth },
  seg: { flexDirection: "row", borderRadius: R.sm, padding: 3 },
  segBtn: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 10 },
  dayRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginTop: SP.lg, marginBottom: 8, paddingHorizontal: 2 },
});
