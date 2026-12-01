// components/clubs/ClubPollsRN.tsx — khảo sát, hiển thị trong tab "Thảo luận" (mẫu docs/mockups/clb-7-thao-luan-khao-sat.png)
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, StyleSheet, Switch, TouchableOpacity, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { TextInput } from "@/components/ui/i18nTextInput";
import { Text } from "@/components/ui/i18nText";
import {
  useListPollsQuery,
  useCreatePollMutation,
  useVotePollMutation,
  useClosePollMutation,
  useDeletePollMutation,
} from "@/slices/clubsApiSlice";
import {
  KButton,
  KCard,
  KLabel,
  KRow,
  KSectionTitle,
  KSheet,
  KTag,
  useClubKit,
  useKFieldStyle,
} from "./kit";

const getApiErrMsg = (e: any) =>
  e?.data?.message ||
  e?.error ||
  (typeof e?.data === "string" ? e.data : "Có lỗi xảy ra.");

/** Chờ bảng trượt đóng hẳn rồi mới mở hộp thoại kế tiếp (iOS không mở chồng được). */
const afterSheet = (fn: () => void) => setTimeout(fn, 320);

/** "còn 2 ngày" / "còn 5 giờ" / "đang mở" / "đã đóng" */
function pollStatusText(poll: any, closed: boolean) {
  if (closed) return "đã đóng";
  if (!poll?.closesAt) return "đang mở";
  const ms = +new Date(poll.closesAt) - Date.now();
  const hours = Math.ceil(ms / 3600000);
  if (hours >= 24) return `còn ${Math.ceil(hours / 24)} ngày`;
  if (hours >= 1) return `còn ${hours} giờ`;
  return "sắp đóng";
}

/* ───────── Một lựa chọn dạng thanh phần trăm ───────── */
const OptionBar = React.memo(function OptionBar({
  text,
  pct,
  mine,
  picked,
  multiple,
  disabled,
  onPress,
}: {
  text: string;
  pct: number;
  mine: boolean;
  picked: boolean;
  multiple: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { K } = useClubKit();
  const on = mine || picked;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      disabled={disabled}
      onPress={onPress}
      style={{
        height: 46,
        borderRadius: 12,
        borderWidth: on ? 1.4 : 1,
        borderColor: on ? K.accent : K.line,
        overflow: "hidden",
        justifyContent: "center",
        marginTop: 8,
      }}
    >
      <View
        style={[
          StyleSheet.absoluteFill,
          { width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: K.accent, opacity: mine ? 0.42 : 0.16 },
        ]}
      />
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 13 }}>
        {multiple ? (
          <Ionicons
            name={picked ? "checkbox" : "square-outline"}
            size={18}
            color={picked ? K.accent : K.sub}
            style={{ marginRight: 8 }}
          />
        ) : null}
        <Text numberOfLines={1} style={{ flex: 1, color: K.text, fontSize: 15, fontWeight: on ? "800" : "600" }}>
          {text}
        </Text>
        <Text style={{ color: K.text, fontSize: 14.5, fontWeight: "800", marginLeft: 10 }}>{Math.round(pct)}%</Text>
        {mine ? <Ionicons name="checkmark-circle-outline" size={20} color={K.text} style={{ marginLeft: 7 }} /> : null}
      </View>
    </TouchableOpacity>
  );
});

/* ───────── Một khảo sát ───────── */
const PollCard = React.memo(function PollCard({
  clubId,
  poll,
  canManage,
  onRefetch,
  onMenu,
}: {
  clubId: string;
  poll: any;
  canManage: boolean;
  onRefetch: () => void;
  onMenu: (poll: any) => void;
}) {
  const { K } = useClubKit();
  const [vote, { isLoading: voting }] = useVotePollMutation();

  const closed = !!poll.closesAt && new Date(poll.closesAt) < new Date();
  const people = Number(poll.voterCount || 0);
  const myOptionIds: string[] = poll.myOptionIds || [];
  const voted = myOptionIds.length > 0;

  // lựa chọn cục bộ cho khảo sát nhiều đáp án
  const [sel, setSel] = useState<Set<string>>(new Set(myOptionIds));
  useEffect(() => setSel(new Set(myOptionIds)), [poll.myOptionIds]);

  const submitVote = async (optionIds: string[]) => {
    if (!optionIds.length) return;
    try {
      await vote({ id: clubId, pollId: poll._id, optionIds }).unwrap();
      Haptics.selectionAsync();
      onRefetch();
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };

  const onTapOption = (oid: string) => {
    if (closed) return;
    if (poll.multiple) {
      setSel((prev) => {
        const next = new Set(prev);
        if (next.has(oid)) next.delete(oid);
        else next.add(oid);
        return next;
      });
    } else {
      submitVote([oid]);
    }
  };

  return (
    <KCard style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        <Ionicons name="stats-chart" size={18} color={K.accent} style={{ marginRight: 8, marginTop: 3 }} />
        <Text style={{ flex: 1, color: K.text, fontSize: 16.5, fontWeight: "800", lineHeight: 23 }}>
          {poll.question || poll.title}
        </Text>
        {canManage ? (
          <TouchableOpacity onPress={() => onMenu(poll)} hitSlop={12} style={{ marginLeft: 8, marginTop: 2 }}>
            <Ionicons name="ellipsis-vertical" size={18} color={K.sub} />
          </TouchableOpacity>
        ) : null}
      </View>
      {poll.multiple ? <KTag label="Nhiều lựa chọn" tone="muted" style={{ marginTop: 8 }} /> : null}

      {(poll.options || []).map((opt: any) => {
        const oid = opt.id || opt._id;
        const votes = poll.results?.[oid] ?? opt.votes ?? 0;
        const isMyVote = myOptionIds.includes(oid);
        const picked = poll.multiple ? sel.has(oid) : isMyVote;
        return (
          <OptionBar
            key={oid}
            text={opt.text}
            pct={people ? (votes / people) * 100 : 0}
            mine={isMyVote}
            picked={picked}
            multiple={!!poll.multiple}
            disabled={closed || voting}
            onPress={() => onTapOption(oid)}
          />
        );
      })}

      {/* Nút gửi cho khảo sát nhiều đáp án */}
      {poll.multiple && !closed ? (
        <KButton
          title={voted ? "Đổi phiếu" : "Gửi bình chọn"}
          size="sm"
          loading={voting}
          onPress={() => submitVote([...sel])}
          style={{ alignSelf: "flex-start", marginTop: 12 }}
        />
      ) : null}

      <Text style={{ color: K.sub, fontSize: 12.5, marginTop: 12 }}>
        {people} lượt bình chọn · {pollStatusText(poll, closed)}
        {voted && !closed ? " · bạn đã bình chọn" : ""}
      </Text>
    </KCard>
  );
});

/* ───────── Dòng nhập một lựa chọn trong form tạo ───────── */
const OptionInput = React.memo(function OptionInput({
  index,
  value,
  onChange,
}: {
  index: number;
  value: string;
  onChange: (i: number, v: string) => void;
}) {
  const { K } = useClubKit();
  const fieldStyle = useKFieldStyle();
  return (
    <TextInput
      value={value}
      onChangeText={(t: string) => onChange(index, t)}
      placeholder={`Lựa chọn ${index + 1}`}
      placeholderTextColor={K.muted}
      style={[fieldStyle, { marginBottom: 8 }]}
    />
  );
});

/* ───────── Main ───────── */
export default function ClubPollsRN({
  club,
  canManage,
}: {
  club: any;
  canManage: boolean;
}) {
  const { K } = useClubKit();
  const fieldStyle = useKFieldStyle();
  const clubId = club?._id;

  const { data, refetch } = useListPollsQuery({ id: clubId }, { skip: !clubId });
  const [createPoll, { isLoading: creating }] = useCreatePollMutation();
  const [closePoll] = useClosePollMutation();
  const [deletePoll] = useDeletePollMutation();

  // ----- Tạo khảo sát -----
  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState<string>("");
  const [opts, setOpts] = useState<string[]>(["", ""]);
  const [multiple, setMultiple] = useState<boolean>(false);
  const [menuPoll, setMenuPoll] = useState<any>(null);

  const addOption = () => setOpts((o) => [...o, ""]);
  const changeOpt = useCallback(
    (i: number, v: string) => setOpts((o) => o.map((x, idx) => (idx === i ? v : x))),
    []
  );

  const submit = async () => {
    const options = opts.map((s) => s.trim()).filter(Boolean);
    if (!title.trim() || options.length < 2) {
      Alert.alert("Thiếu thông tin", "Nhập tiêu đề và ít nhất 2 lựa chọn.");
      return;
    }
    try {
      await createPoll({
        id: clubId,
        title: title.trim(),
        options,
        multiple,
      }).unwrap();
      setTitle("");
      setOpts(["", ""]);
      setMultiple(false);
      setFormOpen(false);
      Haptics.selectionAsync();
      refetch();
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };

  const confirmClose = (poll: any) =>
    Alert.alert("Đóng khảo sát", "Đóng khảo sát này? Sẽ không nhận thêm phiếu.", [
      { text: "Huỷ", style: "cancel" },
      {
        text: "Đóng",
        style: "destructive",
        onPress: async () => {
          try {
            await closePoll({ id: clubId, pollId: poll._id }).unwrap();
            Haptics.selectionAsync();
            refetch();
          } catch (e) {
            Alert.alert("Lỗi", getApiErrMsg(e));
          }
        },
      },
    ]);

  const confirmDelete = (poll: any) =>
    Alert.alert("Xoá khảo sát", "Xoá khảo sát này? Toàn bộ phiếu sẽ bị xoá.", [
      { text: "Huỷ", style: "cancel" },
      {
        text: "Xoá",
        style: "destructive",
        onPress: async () => {
          try {
            await deletePoll({ id: clubId, pollId: poll._id }).unwrap();
            Haptics.selectionAsync();
            refetch();
          } catch (e) {
            Alert.alert("Lỗi", getApiErrMsg(e));
          }
        },
      },
    ]);

  const onMenu = useCallback((poll: any) => setMenuPoll(poll), []);
  const pickMenu = (fn: (p: any) => void) => {
    const p = menuPoll;
    setMenuPoll(null);
    if (p) afterSheet(() => fn(p));
  };

  const items = useMemo(() => data?.items || [], [data]);
  const menuClosed = !!menuPoll?.closesAt && new Date(menuPoll.closesAt) < new Date();

  // Không có khảo sát và không phải quản trị → không chiếm chỗ trong tab Thảo luận
  if (!items.length && !canManage) return null;

  return (
    <View style={{ paddingHorizontal: 16, marginTop: 8 }}>
      <KSectionTitle
        title="Khảo sát"
        action={canManage ? "Tạo khảo sát" : undefined}
        onAction={canManage ? () => setFormOpen(true) : undefined}
      />

      {items.map((p: any) => (
        <PollCard key={p._id} clubId={clubId} poll={p} canManage={canManage} onRefetch={refetch} onMenu={onMenu} />
      ))}

      {!items.length ? (
        <Text style={{ color: K.sub, fontSize: 14, marginBottom: 12 }}>
          Chưa có khảo sát nào. Tạo khảo sát để lấy ý kiến thành viên.
        </Text>
      ) : null}

      {/* Menu quản trị */}
      <KSheet visible={!!menuPoll} onClose={() => setMenuPoll(null)} title="Khảo sát">
        {!menuClosed ? (
          <KRow icon="lock-closed-outline" title="Đóng khảo sát" onPress={() => pickMenu(confirmClose)} />
        ) : null}
        <KRow icon="trash-outline" title="Xoá khảo sát" tone="red" last onPress={() => pickMenu(confirmDelete)} />
      </KSheet>

      {/* Form tạo khảo sát */}
      <KSheet
        visible={formOpen}
        onClose={() => setFormOpen(false)}
        title="Tạo khảo sát"
        footer={<KButton title="Tạo khảo sát" size="lg" loading={creating} onPress={submit} />}
      >
        <KLabel>Câu hỏi</KLabel>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="VD: Chọn giờ tập tuần sau?"
          placeholderTextColor={K.muted}
          style={fieldStyle}
        />
        <KLabel>Các lựa chọn</KLabel>
        {opts.map((v, i) => (
          <OptionInput key={i} index={i} value={v} onChange={changeOpt} />
        ))}
        <KButton title="Thêm lựa chọn" icon="add" variant="ghost" size="sm" onPress={addOption} style={{ alignSelf: "flex-start" }} />
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 16, marginBottom: 6 }}>
          <Text style={{ flex: 1, color: K.text, fontSize: 15, fontWeight: "600" }}>Cho phép chọn nhiều phương án</Text>
          <Switch
            value={multiple}
            onValueChange={setMultiple}
            trackColor={{ false: K.field, true: K.accent }}
            thumbColor="#FFFFFF"
            ios_backgroundColor={K.field}
          />
        </View>
      </KSheet>
    </View>
  );
}
