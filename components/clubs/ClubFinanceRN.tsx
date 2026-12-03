// components/clubs/ClubFinanceRN.tsx
// Tab "Quỹ" của CLB (mẫu docs/mockups/clb-5-quy-phi.png): số dư + thu/chi tháng, ghi thu/chi,
// phí hội viên (nhắc đóng phí, đánh dấu đã đóng, cấu hình), giao dịch gần đây, báo cáo,
// mã QR chuyển khoản quỹ và lối vào "Hoá đơn từ sân".
import React, { useEffect, useState } from "react";
import { Alert, Switch, TouchableOpacity, View, type ViewStyle } from "react-native";
import { useSelector } from "react-redux";
import { useRouter } from "expo-router";
import dayjs from "dayjs";
import * as Haptics from "expo-haptics";
import * as Clipboard from "expo-clipboard";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import { Image as ExpoImage } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import DateTimePickerModal from "react-native-modal-datetime-picker";
import { TextInput } from "@/components/ui/i18nTextInput";
import { Text } from "@/components/ui/i18nText";
import { BASE_URL } from "@/slices/apiSlice";
import * as clubsApi from "@/slices/clubsApiSlice";
import {
  useListTransactionsQuery,
  useFinanceSummaryQuery,
  useCreateTransactionMutation,
  useUpdateTransactionMutation,
  useDeleteTransactionMutation,
  useGetDuesConfigQuery,
  useSetDuesConfigMutation,
  useGetDuesPeriodQuery,
  useGetMyDuesQuery,
  usePayDuesMutation,
  useUnpayDuesMutation,
} from "@/slices/clubsApiSlice";
import {
  useClubKit,
  KCard,
  KSectionTitle,
  KButton,
  KPill,
  KProgress,
  KAvatar,
  KAvatarStack,
  KRow,
  KEmpty,
  KSheet,
  KLabel,
  useKFieldStyle,
  fmtVnd,
  type IconName,
} from "./kit";
import { getApiErrMsg, missingMutation, userLabel } from "./ClubSessionsRN";

// Endpoint mới (nhắc đóng phí, mã QR quỹ): nếu bản slice trên máy chưa có thì dùng hook thay thế để không vỡ màn.
const api: any = clubsApi;
const useRemindDuesMutation: () => any = api.useRemindDuesMutation || missingMutation;
const useGetClubFundQrQuery: (arg: any, opts?: any) => any =
  api.useGetClubFundQrQuery || (() => ({ data: undefined, error: { status: 404 }, isFetching: false, isLoading: false }));

const INCOME_CATS = ["Phí thành viên", "Tài trợ", "Bán đồ", "Ủng hộ", "Khác"];
const EXPENSE_CATS = ["Thuê sân", "Mua bóng", "Mua dụng cụ", "Giải thưởng", "Ăn uống", "Di chuyển", "Sự kiện", "Khác"];
const METHODS: { k: string; l: string }[] = [
  { k: "cash", l: "Tiền mặt" },
  { k: "bank", l: "Ngân hàng" },
  { k: "transfer", l: "Chuyển khoản" },
  { k: "momo", l: "MoMo" },
  { k: "other", l: "Khác" },
];
const methodLabel = (m: string) => METHODS.find((x) => x.k === m)?.l || m;

/** Icon theo danh mục giao dịch */
function txIcon(t: any): IconName {
  const c = String(t?.category || "").toLowerCase();
  if (c.includes("phí") || c.includes("hội viên") || c.includes("thành viên")) return "people-outline";
  if (c.includes("sân")) return "grid-outline";
  if (c.includes("bóng")) return "tennisball-outline";
  if (c.includes("dụng cụ")) return "construct-outline";
  if (c.includes("giải") || c.includes("tài trợ")) return "trophy-outline";
  if (c.includes("ăn")) return "restaurant-outline";
  if (c.includes("di chuyển")) return "car-outline";
  if (c.includes("sự kiện")) return "calendar-outline";
  if (c.includes("ủng hộ")) return "heart-outline";
  return t?.type === "income" ? "arrow-up-outline" : "arrow-down-outline";
}

/* ───────── Kỳ đóng phí ───────── */
const PERIOD_OPTS = [
  { k: "monthly", l: "Theo tháng" },
  { k: "quarterly", l: "Theo quý" },
  { k: "yearly", l: "Theo năm" },
];
function duesPeriodKey(date: Date, period: string) {
  const y = date.getFullYear();
  if (period === "yearly") return `${y}`;
  if (period === "quarterly") return `${y}-Q${Math.floor(date.getMonth() / 3) + 1}`;
  return `${y}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
function duesPeriodLabel(date: Date, period: string) {
  const y = date.getFullYear();
  if (period === "yearly") return `năm ${y}`;
  if (period === "quarterly") return `quý ${Math.floor(date.getMonth() / 3) + 1}/${y}`;
  return `tháng ${date.getMonth() + 1}${y !== new Date().getFullYear() ? `/${y}` : ""}`;
}
function duesStep(date: Date, period: string, dir: number) {
  const d = new Date(date);
  if (period === "yearly") d.setFullYear(d.getFullYear() + dir);
  else if (period === "quarterly") d.setMonth(d.getMonth() + dir * 3);
  else d.setMonth(d.getMonth() + dir);
  return d;
}
const periodUnit = (p: string) => (PERIOD_OPTS.find((x) => x.k === p)?.l || "").replace("Theo ", "");

/* ───────── Viên chọn trong form ───────── */
function ChoiceChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const { K } = useClubKit();
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        height: 34,
        borderRadius: 999,
        marginRight: 8,
        marginBottom: 8,
        justifyContent: "center",
        backgroundColor: on ? K.accentSoft : "transparent",
        borderWidth: 1,
        borderColor: on ? K.accent : K.line,
      }}
    >
      <Text style={{ color: on ? K.accent : K.text2, fontSize: 13.5, fontWeight: on ? "800" : "600" }}>{label}</Text>
    </TouchableOpacity>
  );
}

/* ───────── Form ghi / sửa giao dịch ───────── */
function TxFormSheet({
  clubId,
  visible,
  onClose,
  editing,
  presetType,
}: {
  clubId: string;
  visible: boolean;
  onClose: () => void;
  editing?: any | null;
  presetType: "income" | "expense";
}) {
  const { K } = useClubKit();
  const field = useKFieldStyle();
  const [createTx, { isLoading: creating }] = useCreateTransactionMutation();
  const [updateTx, { isLoading: updating }] = useUpdateTransactionMutation();
  const [deleteTx, { isLoading: deleting }] = useDeleteTransactionMutation();

  const [type, setType] = useState<"income" | "expense">("income");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [method, setMethod] = useState("cash");
  const [occurredAt, setOccurredAt] = useState<Date>(new Date());
  const [showDate, setShowDate] = useState(false);

  const editId: string | null = editing?._id || null;
  useEffect(() => {
    if (!visible) return;
    setType(editing?.type || presetType);
    setAmount(editing?.amount ? String(editing.amount) : "");
    setCategory(editing?.category || "");
    setDescription(editing?.description || "");
    setMethod(editing?.method || "cash");
    setOccurredAt(editing?.occurredAt ? new Date(editing.occurredAt) : new Date());
    setShowDate(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, editId, presetType]);

  const cats = type === "income" ? INCOME_CATS : EXPENSE_CATS;

  const submit = async () => {
    const amt = Number(String(amount).replace(/[^\d]/g, ""));
    if (!amt || amt <= 0) {
      Alert.alert("Thiếu thông tin", "Nhập số tiền hợp lệ.");
      return;
    }
    const body = {
      type,
      amount: amt,
      category: category.trim(),
      description: description.trim(),
      occurredAt: occurredAt.toISOString(),
      method,
    };
    try {
      if (editId) await updateTx({ id: clubId, txId: editId, ...body }).unwrap();
      else await createTx({ id: clubId, ...body }).unwrap();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onClose();
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };
  const remove = () =>
    Alert.alert("Xoá giao dịch", "Xoá giao dịch này?", [
      { text: "Huỷ", style: "cancel" },
      {
        text: "Xoá",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteTx({ id: clubId, txId: editId }).unwrap();
            onClose();
          } catch (e) {
            Alert.alert("Lỗi", getApiErrMsg(e));
          }
        },
      },
    ]);

  const typeBtn = (k: "income" | "expense", label: string) => {
    const on = type === k;
    const col = k === "income" ? K.green : K.red;
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => {
          setType(k);
          setCategory("");
        }}
        style={{
          flex: 1,
          height: 42,
          borderRadius: 12,
          alignItems: "center",
          justifyContent: "center",
          marginRight: k === "income" ? 10 : 0,
          backgroundColor: on ? (k === "income" ? K.greenSoft : K.redSoft) : "transparent",
          borderWidth: 1.2,
          borderColor: on ? col : K.line,
        }}
      >
        <Text style={{ color: on ? col : K.text2, fontSize: 14.5, fontWeight: "800" }}>{label}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <KSheet
      visible={visible}
      onClose={onClose}
      title={editId ? "Sửa giao dịch" : type === "income" ? "Ghi khoản thu" : "Ghi khoản chi"}
      footer={
        <View style={{ flexDirection: "row" }}>
          {editId ? <KButton title="Xoá" icon="trash-outline" variant="danger" size="lg" loading={deleting} onPress={remove} style={{ marginRight: 10 }} /> : null}
          <KButton flex title={editId ? "Lưu thay đổi" : "Ghi"} variant="volt" size="lg" loading={creating || updating} onPress={submit} />
        </View>
      }
    >
      <View style={{ flexDirection: "row", marginTop: 4 }}>
        {typeBtn("income", "+ Khoản thu")}
        {typeBtn("expense", "− Khoản chi")}
      </View>

      <KLabel>Số tiền (₫)</KLabel>
      <TextInput
        style={field}
        value={amount}
        onChangeText={(t) => setAmount(t.replace(/[^\d]/g, ""))}
        keyboardType="numeric"
        placeholder="VD: 200000"
        placeholderTextColor={K.muted}
      />

      <KLabel>Ngày</KLabel>
      <TouchableOpacity activeOpacity={0.8} style={[field as ViewStyle, { flexDirection: "row", alignItems: "center" }]} onPress={() => setShowDate(true)}>
        <Ionicons name="calendar-outline" size={17} color={K.sub} style={{ marginRight: 8 }} />
        <Text style={{ color: K.text, fontSize: 15 }}>{dayjs(occurredAt).format("DD/MM/YYYY")}</Text>
      </TouchableOpacity>
      <DateTimePickerModal
        isVisible={showDate}
        mode="date"
        date={occurredAt}
        onConfirm={(d) => {
          setOccurredAt(d);
          setShowDate(false);
        }}
        onCancel={() => setShowDate(false)}
      />

      <KLabel>Danh mục</KLabel>
      <TextInput style={[field, { marginBottom: 10 }]} value={category} onChangeText={setCategory} placeholder="Chọn hoặc nhập…" placeholderTextColor={K.muted} />
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {cats.map((c) => (
          <ChoiceChip key={c} label={c} on={category === c} onPress={() => setCategory(c)} />
        ))}
      </View>

      <KLabel>Phương thức</KLabel>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {METHODS.map((m) => (
          <ChoiceChip key={m.k} label={m.l} on={method === m.k} onPress={() => setMethod(m.k)} />
        ))}
      </View>

      <KLabel>Mô tả</KLabel>
      <TextInput
        style={[field, { minHeight: 64, paddingTop: 12, textAlignVertical: "top" }]}
        value={description}
        onChangeText={setDescription}
        multiline
        placeholder="Ghi chú…"
        placeholderTextColor={K.muted}
      />
    </KSheet>
  );
}

/* ───────── Cấu hình phí hội viên ───────── */
function DuesConfigSheet({ clubId, cfg, visible, onClose }: { clubId: string; cfg: any; visible: boolean; onClose: () => void }) {
  const { K } = useClubKit();
  const field = useKFieldStyle();
  const [setCfg, { isLoading }] = useSetDuesConfigMutation();
  const [amount, setAmount] = useState("");
  const [period, setPeriod] = useState("monthly");
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setAmount(cfg?.amount ? String(cfg.amount) : "");
    setPeriod(cfg?.period || "monthly");
    setActive(!!cfg?.active);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const save = async () => {
    try {
      await setCfg({ id: clubId, amount: Number(String(amount).replace(/[^\d]/g, "")) || 0, period, active }).unwrap();
      Haptics.selectionAsync();
      onClose();
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };

  return (
    <KSheet
      visible={visible}
      onClose={onClose}
      title="Cấu hình phí hội viên"
      footer={<KButton title="Lưu" variant="volt" size="lg" loading={isLoading} onPress={save} />}
    >
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 4 }}>
        <Text style={{ flex: 1, color: K.text, fontSize: 15, fontWeight: "600" }}>Bật thu phí hội viên</Text>
        <Switch value={active} onValueChange={setActive} trackColor={{ true: K.accent, false: K.line }} />
      </View>

      <KLabel>Mức phí (₫)</KLabel>
      <TextInput
        style={field}
        value={amount}
        onChangeText={(t) => setAmount(t.replace(/[^\d]/g, ""))}
        keyboardType="numeric"
        placeholder="VD: 100000"
        placeholderTextColor={K.muted}
      />

      <KLabel>Chu kỳ</KLabel>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {PERIOD_OPTS.map((p) => (
          <ChoiceChip key={p.k} label={p.l} on={period === p.k} onPress={() => setPeriod(p.k)} />
        ))}
      </View>
    </KSheet>
  );
}

/* ───────── Thẻ phí hội viên ───────── */
function DuesCard({ club, canManage }: { club: any; canManage: boolean }) {
  const { K } = useClubKit();
  const id = club?._id;
  const { data: cfg } = useGetDuesConfigQuery({ id }, { skip: !id });
  const period = cfg?.period || "monthly";
  const [cursor, setCursor] = useState(new Date());
  const key = duesPeriodKey(cursor, period);
  const active = !!cfg?.active;

  const { data: periodData, isLoading } = useGetDuesPeriodQuery({ id, key }, { skip: !id || !canManage || !active });
  const { data: mine } = useGetMyDuesQuery({ id }, { skip: !id || canManage || !active });
  const [payDues] = usePayDuesMutation();
  const [unpayDues] = useUnpayDuesMutation();
  const [remindDues, { isLoading: reminding }] = useRemindDuesMutation();

  const [cfgOpen, setCfgOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);

  const items: any[] = periodData?.items || [];
  const s = periodData?.summary;
  const unpaid = items.filter((it) => !it.paid);

  const remind = async () => {
    try {
      const res = await remindDues({ id, key }).unwrap();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const sent = Number(res?.sent ?? 0);
      Alert.alert("Đã nhắc đóng phí", sent > 0 ? `Đã gửi thông báo tới ${sent} thành viên chưa đóng.` : "Không có thành viên nào cần nhắc.");
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };
  const mark = async (it: any) => {
    try {
      if (it.paid) await unpayDues({ id, member: it.user._id, periodKey: key }).unwrap();
      else await payDues({ id, member: it.user._id, periodKey: key, amount: cfg?.amount || 0, method: "cash" }).unwrap();
      Haptics.selectionAsync();
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };

  const header = (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Text numberOfLines={1} style={{ flex: 1, color: K.text, fontSize: 17, fontWeight: "800" }}>
        Phí hội viên {active ? duesPeriodLabel(cursor, period) : ""}
      </Text>
      {active ? (
        <>
          <TouchableOpacity hitSlop={8} onPress={() => setCursor((c) => duesStep(c, period, -1))} style={{ padding: 2 }}>
            <Ionicons name="chevron-back" size={20} color={K.text2} />
          </TouchableOpacity>
          <TouchableOpacity hitSlop={8} onPress={() => setCursor((c) => duesStep(c, period, 1))} style={{ padding: 2, marginLeft: 6 }}>
            <Ionicons name="chevron-forward" size={20} color={K.text2} />
          </TouchableOpacity>
        </>
      ) : null}
      {canManage ? (
        <TouchableOpacity hitSlop={8} onPress={() => setCfgOpen(true)} style={{ padding: 2, marginLeft: 10 }}>
          <Ionicons name="settings-outline" size={19} color={K.accent} />
        </TouchableOpacity>
      ) : null}
    </View>
  );

  let body: React.ReactNode;
  if (!active) {
    body = (
      <Text style={{ color: K.sub, fontSize: 14, marginTop: 6 }}>
        {canManage ? "Chưa bật thu phí hội viên. Bấm biểu tượng bánh răng để cấu hình." : "CLB chưa thu phí hội viên."}
      </Text>
    );
  } else if (!canManage) {
    const paidKeys = new Set((mine?.payments || []).map((p: any) => p.periodKey));
    const myPaid = paidKeys.has(key);
    body = (
      <>
        <Text style={{ color: K.sub, fontSize: 14, marginTop: 4 }}>
          {fmtVnd(cfg.amount)} / {periodUnit(cfg.period)}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12 }}>
          <Ionicons name={myPaid ? "checkmark-circle" : "alert-circle-outline"} size={20} color={myPaid ? K.green : K.red} />
          <Text style={{ color: myPaid ? K.green : K.red, fontSize: 15, fontWeight: "700", marginLeft: 8 }}>
            {myPaid ? "Bạn đã đóng phí kỳ này" : "Bạn chưa đóng phí kỳ này"}
          </Text>
        </View>
      </>
    );
  } else {
    body = (
      <>
        <Text style={{ color: K.sub, fontSize: 14, marginTop: 4 }}>
          {s ? `${s.paidCount}/${s.memberCount} đã đóng` : isLoading ? "Đang tải…" : "—"}
          {`  ·  ${fmtVnd(cfg.amount)} / ${periodUnit(cfg.period)}`}
        </Text>
        <KProgress value={s?.paidCount || 0} max={s?.memberCount || 0} height={8} style={{ marginTop: 10 }} />
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 14 }}>
          {unpaid.length ? (
            <>
              <KAvatarStack users={unpaid.map((it) => ({ avatar: it.user?.avatar, name: userLabel(it.user) }))} max={3} size={36} />
              <Text style={{ color: K.text2, fontSize: 14, marginLeft: 10, flex: 1 }}>{unpaid.length} chưa đóng</Text>
              <KButton title="Nhắc đóng phí" icon="notifications-outline" variant="volt" size="sm" loading={reminding} onPress={remind} />
            </>
          ) : s ? (
            <Text style={{ color: K.green, fontSize: 14, fontWeight: "700", flex: 1 }}>Tất cả thành viên đã đóng phí kỳ này</Text>
          ) : null}
        </View>

        <TouchableOpacity onPress={() => setListOpen((v) => !v)} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", marginTop: 14 }}>
          <Text style={{ flex: 1, color: K.accent, fontSize: 14, fontWeight: "700" }}>Danh sách đóng phí</Text>
          <Ionicons name={listOpen ? "chevron-up" : "chevron-down"} size={16} color={K.accent} />
        </TouchableOpacity>
        {listOpen ? (
          <View style={{ marginTop: 6 }}>
            {items.length === 0 ? <Text style={{ color: K.sub, fontSize: 13 }}>Chưa có thành viên.</Text> : null}
            {items.map((it, i) => (
              <View
                key={it.user._id}
                style={{ flexDirection: "row", alignItems: "center", paddingVertical: 8, borderTopWidth: i > 0 ? 1 : 0, borderTopColor: K.border }}
              >
                <KAvatar uri={it.user?.avatar} name={userLabel(it.user)} size={32} />
                <Text numberOfLines={1} style={{ flex: 1, color: K.text, fontSize: 14.5, fontWeight: "600", marginLeft: 10 }}>
                  {userLabel(it.user)}
                </Text>
                <KButton
                  title={it.paid ? "Đã đóng" : "Đánh dấu đóng"}
                  icon={it.paid ? "checkmark" : undefined}
                  variant={it.paid ? "ghost" : "outline"}
                  size="sm"
                  onPress={() => mark(it)}
                />
              </View>
            ))}
          </View>
        ) : null}
      </>
    );
  }

  return (
    <KCard style={{ marginBottom: 18 }}>
      {header}
      {body}
      <DuesConfigSheet clubId={id} cfg={cfg} visible={cfgOpen} onClose={() => setCfgOpen(false)} />
    </KCard>
  );
}

/* ───────── Mã QR chuyển khoản quỹ ───────── */
function CopyLine({ label, value }: { label: string; value?: string }) {
  const { K } = useClubKit();
  if (!value) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: K.border }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: K.sub, fontSize: 12.5 }}>{label}</Text>
        <Text selectable style={{ color: K.text, fontSize: 15.5, fontWeight: "700", marginTop: 2 }}>
          {value}
        </Text>
      </View>
      <TouchableOpacity
        hitSlop={10}
        onPress={async () => {
          await Clipboard.setStringAsync(String(value));
          Haptics.selectionAsync();
          Alert.alert("Đã sao chép", String(value));
        }}
        style={{ flexDirection: "row", alignItems: "center" }}
      >
        <Ionicons name="copy-outline" size={17} color={K.accent} />
        <Text style={{ color: K.accent, fontSize: 13.5, fontWeight: "700", marginLeft: 5 }}>Sao chép</Text>
      </TouchableOpacity>
    </View>
  );
}

function FundQrSheet({
  clubId,
  visible,
  onClose,
  defaultAmount,
  defaultMemo,
}: {
  clubId: string;
  visible: boolean;
  onClose: () => void;
  defaultAmount: number;
  defaultMemo: string;
}) {
  const { K } = useClubKit();
  const field = useKFieldStyle();
  const [amountText, setAmountText] = useState("");
  const [memoText, setMemoText] = useState("");
  const [applied, setApplied] = useState<{ amount: number; memo: string }>({ amount: 0, memo: "" });

  useEffect(() => {
    if (!visible) return;
    setAmountText(defaultAmount > 0 ? String(defaultAmount) : "");
    setMemoText(defaultMemo);
    setApplied({ amount: defaultAmount > 0 ? defaultAmount : 0, memo: defaultMemo });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const { data, error, isFetching } = useGetClubFundQrQuery(
    { id: clubId, amount: applied.amount || undefined, memo: applied.memo || undefined },
    { skip: !visible || !clubId },
  );
  const notConfigured = !!error && Number((error as any)?.status) === 404;

  return (
    <KSheet visible={visible} onClose={onClose} title="Mã QR chuyển khoản quỹ CLB">
      {notConfigured ? (
        <KEmpty
          icon="qr-code-outline"
          title="Quản trị CLB chưa cài tài khoản nhận quỹ"
          subtitle="Khi quản trị thêm tài khoản ngân hàng của quỹ, mã QR chuyển khoản sẽ hiện ở đây."
        />
      ) : error ? (
        <KEmpty icon="cloud-offline-outline" title="Không tải được mã QR" subtitle={getApiErrMsg(error)} />
      ) : (
        <>
          <View style={{ alignItems: "center", marginTop: 4 }}>
            <View style={{ width: 252, height: 252, borderRadius: 18, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}>
              {data?.qrUrl ? (
                <ExpoImage source={{ uri: data.qrUrl }} style={{ width: 232, height: 232 }} contentFit="contain" transition={150} />
              ) : (
                <Text style={{ color: "#5F6F8A", fontSize: 13.5 }}>{isFetching ? "Đang tạo mã…" : "Chưa có mã"}</Text>
              )}
            </View>
          </View>
          <View style={{ marginTop: 12 }}>
            <CopyLine label="Ngân hàng" value={data?.bankShortName} />
            <CopyLine label="Số tài khoản" value={data?.bankAccountNumber} />
            <CopyLine label="Chủ tài khoản" value={data?.bankAccountName} />
          </View>

          <KLabel>Số tiền (tuỳ chọn)</KLabel>
          <TextInput
            style={field}
            value={amountText}
            onChangeText={(t) => setAmountText(t.replace(/[^\d]/g, ""))}
            keyboardType="numeric"
            placeholder="Để trống nếu tự nhập khi chuyển"
            placeholderTextColor={K.muted}
          />
          <KLabel>Nội dung chuyển khoản</KLabel>
          <TextInput style={field} value={memoText} onChangeText={setMemoText} placeholder="VD: Dong quy CLB" placeholderTextColor={K.muted} maxLength={60} />
          <KButton
            title="Cập nhật mã QR"
            icon="refresh-outline"
            variant="outline"
            loading={isFetching}
            onPress={() => setApplied({ amount: Number(amountText) || 0, memo: memoText.trim() })}
            style={{ marginTop: 14 }}
          />
        </>
      )}
    </KSheet>
  );
}

/* ───────── Tab Quỹ ───────── */
const RECENT_LIMIT = 6;

export default function ClubFinanceRN({ club, canManage }: { club: any; canManage: boolean }) {
  const { K } = useClubKit();
  const router = useRouter();
  const id = club?._id;
  const isMember = !!club?._my?.isMember || canManage;
  const token = useSelector((s: any) => s.auth?.userInfo?.token);
  const myName = useSelector((s: any) => s.auth?.userInfo?.nickname || s.auth?.userInfo?.name || "");

  const [filterType, setFilterType] = useState<"" | "income" | "expense">("");
  const [showAll, setShowAll] = useState(false);
  const [txForm, setTxForm] = useState<{ open: boolean; editing: any | null; type: "income" | "expense" }>({
    open: false,
    editing: null,
    type: "income",
  });
  const [qrOpen, setQrOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const { data: sum } = useFinanceSummaryQuery({ id }, { skip: !id || !isMember });
  const { data: txData, isLoading } = useListTransactionsQuery({ id, limit: 100, type: filterType || undefined }, { skip: !id || !isMember });
  const { data: duesCfg } = useGetDuesConfigQuery({ id }, { skip: !id || !isMember });

  const items: any[] = txData?.items || [];
  const byCat: any[] = sum?.byCategory || [];
  const byMonth: any[] = sum?.byMonth || [];
  const maxCat = Math.max(1, ...byCat.map((c: any) => c.sum));
  const now = dayjs();
  const thisMonth = byMonth.find((m: any) => m.month === now.format("YYYY-MM"));
  const monthNum = now.month() + 1;

  if (!isMember) {
    return (
      <View style={{ paddingHorizontal: 16 }}>
        <KEmpty icon="wallet-outline" title="Tham gia CLB để xem thu chi quỹ" />
      </View>
    );
  }

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const target = `${FileSystem.cacheDirectory}quy-clb-${dayjs().format("YYYYMMDD-HHmm")}.csv`;
      const res = await FileSystem.downloadAsync(`${BASE_URL}/api/clubs/${id}/finance/export.csv`, target, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.status !== 200) throw new Error("download failed");
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(res.uri, { mimeType: "text/csv", dialogTitle: "Xuất thu chi quỹ CLB", UTI: "public.comma-separated-values-text" });
      } else {
        Alert.alert("Đã lưu tệp", res.uri);
      }
    } catch {
      Alert.alert("Lỗi", "Không xuất được tệp. Vui lòng thử lại.");
    } finally {
      setExporting(false);
    }
  };

  const balance = Number(sum?.balance || 0);
  const shown = showAll ? items : items.slice(0, RECENT_LIMIT);

  return (
    <View style={{ paddingHorizontal: 16 }}>
      {/* Số dư */}
      <KCard style={{ marginBottom: 14, overflow: "hidden" }} pad={18}>
        <View pointerEvents="none" style={{ position: "absolute", top: -70, right: -50, width: 240, height: 240, borderRadius: 120, backgroundColor: K.accentSoft }} />
        <Text style={{ color: K.text2, fontSize: 15 }}>Số dư quỹ</Text>
        <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: balance < 0 ? K.red : K.text, fontSize: 38, fontWeight: "900", marginTop: 2 }}>
          {fmtVnd(balance)}
        </Text>
        <View style={{ height: 1, backgroundColor: K.line, marginVertical: 14 }} />
        <View style={{ flexDirection: "row" }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: K.text2, fontSize: 13.5 }}>Thu tháng {monthNum}</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: K.green, fontSize: 20, fontWeight: "800", marginTop: 2 }}>
              {fmtVnd(thisMonth?.income || 0, true)}
            </Text>
          </View>
          <View style={{ width: 1, backgroundColor: K.line, marginHorizontal: 14 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: K.text2, fontSize: 13.5 }}>Chi tháng {monthNum}</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: K.red, fontSize: 20, fontWeight: "800", marginTop: 2 }}>
              {fmtVnd(-(thisMonth?.expense || 0), true)}
            </Text>
          </View>
        </View>
        <Text style={{ color: K.sub, fontSize: 12.5, marginTop: 12 }}>
          Tổng thu {fmtVnd(sum?.totalIncome)} · Tổng chi {fmtVnd(sum?.totalExpense)}
        </Text>
      </KCard>

      {/* Ghi thu / chi */}
      {canManage ? (
        <View style={{ flexDirection: "row", marginBottom: 14 }}>
          <KButton
            flex
            title="Ghi thu"
            icon="add-circle-outline"
            size="lg"
            onPress={() => setTxForm({ open: true, editing: null, type: "income" })}
            style={{ marginRight: 10 }}
          />
          <KButton
            flex
            title="Ghi chi"
            icon="remove-circle-outline"
            variant="outline"
            size="lg"
            onPress={() => setTxForm({ open: true, editing: null, type: "expense" })}
          />
        </View>
      ) : null}

      {/* Phí hội viên */}
      <DuesCard club={club} canManage={canManage} />

      {/* Giao dịch gần đây */}
      <KSectionTitle title="Giao dịch gần đây" action={exporting ? "Đang xuất…" : "Xuất file"} onAction={exportCsv} />
      <View style={{ flexDirection: "row", marginBottom: 10 }}>
        {(
          [
            { k: "", l: "Tất cả" },
            { k: "income", l: "Thu" },
            { k: "expense", l: "Chi" },
          ] as const
        ).map((f) => (
          <KPill key={f.k || "all"} label={f.l} active={filterType === f.k} onPress={() => setFilterType(f.k)} style={{ marginRight: 8, height: 32 }} />
        ))}
      </View>
      {!isLoading && items.length === 0 ? (
        <KEmpty icon="wallet-outline" title="Chưa có giao dịch nào" />
      ) : (
        <KCard pad={4} style={{ marginBottom: 14 }}>
          {shown.map((t: any, i: number) => {
            const inc = t.type === "income";
            const Row: any = canManage ? TouchableOpacity : View;
            return (
              <Row
                key={t._id}
                activeOpacity={0.8}
                onPress={canManage ? () => setTxForm({ open: true, editing: t, type: t.type }) : undefined}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingVertical: 11,
                  paddingHorizontal: 12,
                  borderTopWidth: i > 0 ? 1 : 0,
                  borderTopColor: K.border,
                }}
              >
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    borderWidth: 1.2,
                    borderColor: K.accent,
                    alignItems: "center",
                    justifyContent: "center",
                    marginRight: 12,
                  }}
                >
                  <Ionicons name={txIcon(t)} size={19} color={K.accent} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ color: K.text, fontSize: 15, fontWeight: "700" }}>
                    {t.category || "Khác"}
                  </Text>
                  {t.member ? (
                    // Người đóng / người liên quan (VD phí hội viên): họ tên + biệt danh
                    <View style={{ flexDirection: "row", alignItems: "center", marginTop: 4, minWidth: 0 }}>
                      <KAvatar
                        uri={t.member.avatar}
                        name={t.member.name || t.member.fullName || t.member.nickname || "?"}
                        size={18}
                        style={{ marginRight: 6 }}
                      />
                      <Text numberOfLines={1} style={{ color: K.text, fontSize: 13.5, fontWeight: "600", flexShrink: 1 }}>
                        {t.member.name || t.member.fullName || t.member.nickname || "Thành viên"}
                        {t.member.nickname && t.member.nickname !== (t.member.name || t.member.fullName) ? (
                          <Text style={{ color: K.sub, fontWeight: "400" }}>{` · ${t.member.nickname}`}</Text>
                        ) : null}
                      </Text>
                    </View>
                  ) : null}
                  <Text numberOfLines={1} style={{ color: K.sub, fontSize: 12.5, marginTop: 2 }}>
                    {dayjs(t.occurredAt).format("DD/MM/YYYY")}
                    {` · ${methodLabel(t.method)}`}
                    {t.description ? ` · ${t.description}` : ""}
                  </Text>
                </View>
                <Text style={{ color: inc ? K.green : K.red, fontSize: 15.5, fontWeight: "800", marginLeft: 8 }}>
                  {fmtVnd(inc ? t.amount : -t.amount, true)}
                </Text>
                {canManage ? <Ionicons name="chevron-forward" size={17} color={K.sub} style={{ marginLeft: 6 }} /> : null}
              </Row>
            );
          })}
          {items.length > RECENT_LIMIT ? (
            <TouchableOpacity
              onPress={() => setShowAll((v) => !v)}
              hitSlop={6}
              style={{ alignItems: "center", paddingVertical: 11, borderTopWidth: 1, borderTopColor: K.border }}
            >
              <Text style={{ color: K.accent, fontSize: 14, fontWeight: "700" }}>{showAll ? "Thu gọn" : `Xem tất cả (${items.length})`}</Text>
            </TouchableOpacity>
          ) : null}
        </KCard>
      )}

      {/* Báo cáo theo danh mục */}
      {byCat.length > 0 ? (
        <KCard style={{ marginBottom: 14 }}>
          <Text style={{ color: K.text, fontSize: 16, fontWeight: "800" }}>Theo danh mục</Text>
          {byCat.slice(0, 10).map((c: any, i: number) => {
            const inc = c.type === "income";
            return (
              <View key={i} style={{ marginTop: 10 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text numberOfLines={1} style={{ color: K.text2, fontSize: 13.5, flex: 1 }}>
                    <Text style={{ color: inc ? K.green : K.red, fontWeight: "700" }}>{inc ? "Thu" : "Chi"}</Text> · {c.category}
                  </Text>
                  <Text style={{ color: K.text, fontSize: 13.5, fontWeight: "700", marginLeft: 8 }}>{fmtVnd(c.sum)}</Text>
                </View>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: K.field, overflow: "hidden", marginTop: 5 }}>
                  <View style={{ height: 6, width: `${(c.sum / maxCat) * 100}%`, backgroundColor: inc ? K.green : K.red, borderRadius: 3 }} />
                </View>
              </View>
            );
          })}
        </KCard>
      ) : null}

      {/* Báo cáo theo tháng */}
      {byMonth.length > 0 ? (
        <KCard style={{ marginBottom: 14 }}>
          <Text style={{ color: K.text, fontSize: 16, fontWeight: "800", marginBottom: 4 }}>Theo tháng</Text>
          {[...byMonth]
            .reverse()
            .slice(0, 6)
            .map((m: any, i: number) => (
              <View
                key={m.month}
                style={{ flexDirection: "row", alignItems: "center", paddingVertical: 8, borderTopWidth: i > 0 ? 1 : 0, borderTopColor: K.border }}
              >
                <Text style={{ width: 74, color: K.text2, fontSize: 13.5, fontWeight: "700" }}>{dayjs(`${m.month}-01`).format("MM/YYYY")}</Text>
                <Text numberOfLines={1} style={{ flex: 1, color: K.green, fontSize: 13.5, fontWeight: "700", textAlign: "right" }}>
                  {fmtVnd(m.income || 0, true)}
                </Text>
                <Text numberOfLines={1} style={{ flex: 1, color: K.red, fontSize: 13.5, fontWeight: "700", textAlign: "right" }}>
                  {fmtVnd(-(m.expense || 0), true)}
                </Text>
              </View>
            ))}
        </KCard>
      ) : null}

      {/* Mã QR + hoá đơn từ sân */}
      <KCard pad={0} style={{ marginBottom: 14, paddingHorizontal: 16 }}>
        <KRow icon="qr-code-outline" title="Mã QR chuyển khoản quỹ CLB" onPress={() => setQrOpen(true)} />
        <KRow
          icon="receipt-outline"
          title="Hoá đơn từ sân"
          subtitle="Bill sân gửi cho CLB, duyệt xong tính vào quỹ"
          last
          onPress={() => router.push(`/clubs/${id}/bills` as any)}
        />
      </KCard>

      <TxFormSheet
        clubId={id}
        visible={txForm.open}
        editing={txForm.editing}
        presetType={txForm.type}
        onClose={() => setTxForm((f) => ({ ...f, open: false }))}
      />
      <FundQrSheet
        clubId={id}
        visible={qrOpen}
        onClose={() => setQrOpen(false)}
        defaultAmount={duesCfg?.active ? Number(duesCfg?.amount) || 0 : 0}
        defaultMemo={`Dong quy CLB${myName ? ` ${myName}` : ""}`.slice(0, 60)}
      />
    </View>
  );
}
