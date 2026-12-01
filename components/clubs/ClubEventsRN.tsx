// components/clubs/ClubEventsRN.tsx
// Sự kiện của CLB (mẫu docs/mockups/clb-4-lich-buoi-tap.png): thẻ sự kiện có RSVP, thêm vào lịch,
// danh sách người tham gia; form tạo/sửa trong bảng trượt. Tab "Lịch" dùng lại EventCard / EventFormSheet.
import React, { useEffect, useMemo, useState } from "react";
import { Alert, Linking, TouchableOpacity, View, type ViewStyle } from "react-native";
import dayjs from "dayjs";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import DateTimePickerModal from "react-native-modal-datetime-picker";
import { TextInput } from "@/components/ui/i18nTextInput";
import { Text } from "@/components/ui/i18nText";
import { BASE_URL } from "@/slices/apiSlice";
import {
  useListEventsQuery,
  useRsvpEventMutation,
  useDeleteEventMutation,
  useCreateClubEventMutation,
  useUpdateClubEventMutation,
  useListEventAttendeesQuery,
} from "@/slices/clubsApiSlice";
import {
  useClubKit,
  KCard,
  KSectionTitle,
  KButton,
  KTag,
  KAvatar,
  KMeta,
  KEmpty,
  KSheet,
  KLabel,
  useKFieldStyle,
  type IconName,
} from "./kit";
import { getApiErrMsg, fmtDay, userLabel } from "./ClubSessionsRN";

export const eventStart = (ev: any) => ev?.startAt || ev?.startTime;
export const eventEnd = (ev: any) => ev?.endAt || ev?.endTime;
export const isEventPast = (ev: any) => dayjs(eventEnd(ev) || eventStart(ev)).isBefore(dayjs());

/** "Chủ nhật, 28/12 · 08:00 – 10:00" (khác ngày thì ghi đủ ngày kết thúc) */
const fmtRange = (ev: any) => {
  const s = eventStart(ev);
  const e = eventEnd(ev);
  if (!s) return "—";
  const head = `${fmtDay(s)} · ${dayjs(s).format("HH:mm")}`;
  if (!e) return head;
  return dayjs(e).isSame(s, "day") ? `${head} – ${dayjs(e).format("HH:mm")}` : `${head} – ${dayjs(e).format("HH:mm DD/MM")}`;
};
const fmtFull = (d: Date) => `${fmtDay(d)} · ${dayjs(d).format("HH:mm")}`;

/* ───────── Viên RSVP ───────── */
function RsvpPill({
  icon,
  label,
  count,
  active,
  onPress,
  disabled,
}: {
  icon: IconName;
  label: string;
  count?: number | string;
  active?: boolean;
  onPress?: () => void;
  disabled?: boolean;
}) {
  const { K } = useClubKit();
  const col = active ? K.accent : K.text2;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      disabled={disabled}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        height: 36,
        paddingHorizontal: 12,
        borderRadius: 12,
        borderWidth: 1.2,
        borderColor: active ? K.accent : K.line,
        backgroundColor: active ? K.accentSoft : "transparent",
        marginRight: 8,
        marginBottom: 8,
      }}
    >
      <Ionicons name={icon} size={16} color={col} />
      <Text style={{ color: col, fontSize: 13.5, fontWeight: active ? "800" : "600", marginLeft: 6 }}>{label}</Text>
      {count !== undefined && count !== "" ? (
        <Text style={{ color: col, fontSize: 13.5, fontWeight: "800", marginLeft: 6 }}>{count}</Text>
      ) : null}
    </TouchableOpacity>
  );
}

/* ───────── Người tham gia (mở mới tải) ───────── */
function EventAttendees({ clubId, event }: { clubId: string; event: any }) {
  const { K } = useClubKit();
  const [open, setOpen] = useState(false);
  const { data, isFetching } = useListEventAttendeesQuery({ id: clubId, eventId: event._id }, { skip: !open });
  const attendees = data?.items || [];
  const count = Number(event.attendeesCount || 0);
  if (!count) return null;
  return (
    <View style={{ marginTop: 6 }}>
      <TouchableOpacity onPress={() => setOpen((v) => !v)} hitSlop={8} style={{ flexDirection: "row", alignItems: "center" }}>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={15} color={K.sub} />
        <Text style={{ color: K.sub, fontWeight: "700", fontSize: 13, marginLeft: 4 }}>Người tham gia ({count})</Text>
      </TouchableOpacity>
      {open ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 8 }}>
          {isFetching ? (
            <Text style={{ color: K.sub, fontSize: 12.5 }}>Đang tải…</Text>
          ) : attendees.length === 0 ? (
            <Text style={{ color: K.sub, fontSize: 12.5 }}>Chưa có ai.</Text>
          ) : (
            attendees.map((u: any) => (
              <View
                key={u._id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  backgroundColor: K.field,
                  borderRadius: 999,
                  paddingVertical: 3,
                  paddingLeft: 3,
                  paddingRight: 10,
                  marginRight: 6,
                  marginBottom: 6,
                }}
              >
                <KAvatar uri={u.avatar} name={userLabel(u)} size={22} />
                <Text style={{ color: K.text2, fontSize: 12.5, fontWeight: "600", marginLeft: 6 }}>{userLabel(u)}</Text>
              </View>
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}

/* ───────── Thẻ sự kiện ───────── */
export function EventCard({
  clubId,
  event: ev,
  canManage,
  onEdit,
}: {
  clubId: string;
  event: any;
  canManage: boolean;
  onEdit?: (ev: any) => void;
}) {
  const { K } = useClubKit();
  const [rsvp, { isLoading: rsvping }] = useRsvpEventMutation();
  const [del] = useDeleteEventMutation();

  const goingCount = ev?.attendeesCount ?? ev?.stats?.going ?? 0;
  const cap = Number(ev?.capacity) || 0;
  const past = isEventPast(ev);

  const doRsvp = async (status: "going" | "not_going") => {
    const next = ev.myStatus === status ? "none" : status;
    try {
      await rsvp({ id: clubId, eventId: ev._id, status: next }).unwrap();
      Haptics.selectionAsync();
    } catch (e: any) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };
  const addToCalendar = () => {
    const url = `${BASE_URL}/api/clubs/${clubId}/events/${ev._id}/ics`;
    Linking.openURL(url).catch(() => Alert.alert("Lỗi", "Không mở được tệp lịch."));
  };
  const confirmDelete = () =>
    Alert.alert("Xoá sự kiện", `Xoá sự kiện "${ev.title}"?`, [
      { text: "Huỷ", style: "cancel" },
      {
        text: "Xoá",
        style: "destructive",
        onPress: async () => {
          try {
            await del({ id: clubId, eventId: ev._id }).unwrap();
            Haptics.selectionAsync();
          } catch (e: any) {
            Alert.alert("Lỗi", getApiErrMsg(e));
          }
        },
      },
    ]);

  return (
    <KCard style={{ marginBottom: 12, opacity: past ? 0.78 : 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <KTag label="Sự kiện" tone="volt" solid />
        {past ? <KTag label="Đã kết thúc" tone="muted" style={{ marginLeft: 8 }} /> : null}
        <View style={{ flex: 1 }} />
        {canManage ? (
          <>
            <TouchableOpacity onPress={() => onEdit?.(ev)} hitSlop={8} style={{ padding: 4 }}>
              <Ionicons name="create-outline" size={19} color={K.sub} />
            </TouchableOpacity>
            <TouchableOpacity onPress={confirmDelete} hitSlop={8} style={{ padding: 4, marginLeft: 8 }}>
              <Ionicons name="trash-outline" size={19} color={K.red} />
            </TouchableOpacity>
          </>
        ) : null}
      </View>

      <Text style={{ color: K.text, fontSize: 19, fontWeight: "800", marginTop: 10 }}>{ev.title}</Text>
      <KMeta icon="calendar-outline" text={fmtRange(ev)} />
      {ev.location ? <KMeta icon="location-outline" text={ev.location} /> : null}
      {ev.description ? <Text style={{ color: K.text2, fontSize: 14, marginTop: 8 }}>{ev.description}</Text> : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginTop: 12 }}>
        {past ? (
          <Text style={{ color: K.sub, fontSize: 13.5, marginBottom: 8, marginRight: 8 }}>
            {`${goingCount}${cap ? `/${cap}` : ""} người tham gia`}
          </Text>
        ) : (
          <>
            <RsvpPill
              icon={ev.myStatus === "going" ? "checkmark-circle" : "checkmark-circle-outline"}
              label="Tham gia"
              count={cap ? `${goingCount}/${cap}` : goingCount}
              active={ev.myStatus === "going"}
              disabled={rsvping}
              onPress={() => doRsvp("going")}
            />
            <RsvpPill
              icon={ev.myStatus === "not_going" ? "close-circle" : "close-circle-outline"}
              label="Vắng"
              active={ev.myStatus === "not_going"}
              disabled={rsvping}
              onPress={() => doRsvp("not_going")}
            />
          </>
        )}
        <KButton title="Thêm vào lịch" icon="calendar-outline" variant="outline" size="sm" onPress={addToCalendar} style={{ marginBottom: 8 }} />
      </View>

      <EventAttendees clubId={clubId} event={ev} />
    </KCard>
  );
}

/* ───────── Form tạo / sửa sự kiện ───────── */
export function EventFormSheet({
  clubId,
  visible,
  onClose,
  editing,
}: {
  clubId: string;
  visible: boolean;
  onClose: () => void;
  editing?: any | null;
}) {
  const { K } = useClubKit();
  const field = useKFieldStyle();
  const [createEvent, { isLoading: creating }] = useCreateClubEventMutation();
  const [updateEvent, { isLoading: updating }] = useUpdateClubEventMutation();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [start, setStart] = useState<Date>(dayjs().add(1, "hour").startOf("hour").toDate());
  const [end, setEnd] = useState<Date>(dayjs().add(3, "hour").startOf("hour").toDate());
  const [capacity, setCapacity] = useState("0");
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);

  const editId: string | null = editing?._id || null;
  useEffect(() => {
    if (!visible) return;
    const defStart = dayjs().add(1, "hour").startOf("hour");
    setTitle(editing?.title || "");
    setDescription(editing?.description || "");
    setLocation(editing?.location || "");
    setCapacity(String(editing?.capacity || 0));
    setStart(eventStart(editing) ? new Date(eventStart(editing)) : defStart.toDate());
    setEnd(eventEnd(editing) ? new Date(eventEnd(editing)) : defStart.add(2, "hour").toDate());
    setShowStartPicker(false);
    setShowEndPicker(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, editId]);

  const onConfirmStart = (date: Date) => {
    const nextEnd = dayjs(end).isAfter(date) ? end : dayjs(date).add(1, "hour").toDate();
    setStart(date);
    setEnd(nextEnd);
    setShowStartPicker(false);
  };
  const onConfirmEnd = (date: Date) => {
    if (!dayjs(date).isAfter(start)) {
      Alert.alert("Thời gian không hợp lệ", "Kết thúc phải sau thời gian bắt đầu.");
      return;
    }
    setEnd(date);
    setShowEndPicker(false);
  };

  const submit = async () => {
    const cap = Number.isFinite(+capacity) ? Math.max(0, +capacity) : 0;
    if (!title.trim()) {
      Alert.alert("Thiếu thông tin", "Nhập tiêu đề sự kiện.");
      return;
    }
    if (!dayjs(end).isAfter(start)) {
      Alert.alert("Thời gian không hợp lệ", "Kết thúc phải sau thời gian bắt đầu.");
      return;
    }
    const body = {
      title: title.trim(),
      description: description.trim(),
      location: location.trim(),
      capacity: cap,
      rsvp: cap > 0 ? "limit" : "open",
      startAt: dayjs(start).toDate().toISOString(),
      endAt: dayjs(end).toDate().toISOString(),
    };
    try {
      if (editId) await updateEvent({ id: clubId, eventId: editId, ...body }).unwrap();
      else await createEvent({ id: clubId, ...body }).unwrap();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onClose();
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };

  const timeBtn: ViewStyle[] = [field as ViewStyle, { flex: 1, justifyContent: "center", paddingVertical: 8 }];

  return (
    <KSheet
      visible={visible}
      onClose={onClose}
      title={editId ? "Sửa sự kiện" : "Tạo sự kiện"}
      footer={<KButton title={editId ? "Lưu thay đổi" : "Tạo sự kiện"} variant="volt" size="lg" loading={creating || updating} onPress={submit} />}
    >
      <KLabel>Tiêu đề</KLabel>
      <TextInput style={field} value={title} onChangeText={setTitle} placeholder="VD: Giao lưu cuối tháng" placeholderTextColor={K.muted} />

      <KLabel>Mô tả (tuỳ chọn)</KLabel>
      <TextInput
        style={[field, { minHeight: 84, paddingTop: 12, textAlignVertical: "top" }]}
        value={description}
        onChangeText={setDescription}
        multiline
        placeholder="Nội dung sự kiện…"
        placeholderTextColor={K.muted}
      />

      <KLabel>Địa điểm</KLabel>
      <TextInput style={field} value={location} onChangeText={setLocation} placeholder="Sân…" placeholderTextColor={K.muted} />

      <KLabel>Thời gian</KLabel>
      <View style={{ flexDirection: "row" }}>
        <TouchableOpacity activeOpacity={0.8} style={[timeBtn, { marginRight: 10 }]} onPress={() => setShowStartPicker(true)}>
          <Text style={{ color: K.sub, fontSize: 12 }}>Bắt đầu</Text>
          <Text style={{ color: K.text, fontSize: 14, fontWeight: "700", marginTop: 2 }}>{fmtFull(start)}</Text>
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.8} style={timeBtn} onPress={() => setShowEndPicker(true)}>
          <Text style={{ color: K.sub, fontSize: 12 }}>Kết thúc</Text>
          <Text style={{ color: K.text, fontSize: 14, fontWeight: "700", marginTop: 2 }}>{fmtFull(end)}</Text>
        </TouchableOpacity>
      </View>
      <DateTimePickerModal
        isVisible={showStartPicker}
        mode="datetime"
        date={start}
        onConfirm={onConfirmStart}
        onCancel={() => setShowStartPicker(false)}
        minimumDate={editId ? undefined : new Date()}
        is24Hour
        minuteInterval={5}
      />
      <DateTimePickerModal
        isVisible={showEndPicker}
        mode="datetime"
        date={end}
        onConfirm={onConfirmEnd}
        onCancel={() => setShowEndPicker(false)}
        minimumDate={dayjs(start).add(1, "minute").toDate()}
        is24Hour
        minuteInterval={5}
      />

      <KLabel>Sức chứa (0 = không giới hạn)</KLabel>
      <TextInput
        style={field}
        value={capacity}
        onChangeText={(t) => setCapacity(t.replace(/[^\d]/g, ""))}
        keyboardType="numeric"
        placeholder="0"
        placeholderTextColor={K.muted}
      />
    </KSheet>
  );
}

/* ───────── Tab riêng "Sự kiện" (giữ cho các nơi còn dùng) ───────── */
export default function ClubEventsRN({ club, canManage }: { club: any; canManage: boolean }) {
  const clubId = club?._id;
  const { data, isFetching } = useListEventsQuery({ id: clubId }, { skip: !clubId });
  const items = useMemo(() => data?.items || [], [data]);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);

  return (
    <View style={{ paddingHorizontal: 16 }}>
      <KSectionTitle
        title="Sự kiện"
        action={canManage ? "Tạo sự kiện" : undefined}
        onAction={() => {
          setEditing(null);
          setFormOpen(true);
        }}
      />
      {!isFetching && items.length === 0 ? (
        <KEmpty icon="calendar-outline" title="Chưa có sự kiện nào" />
      ) : (
        items.map((ev: any) => (
          <EventCard
            key={ev._id}
            clubId={clubId}
            event={ev}
            canManage={canManage}
            onEdit={(x) => {
              setEditing(x);
              setFormOpen(true);
            }}
          />
        ))
      )}
      <EventFormSheet clubId={clubId} visible={formOpen} onClose={() => setFormOpen(false)} editing={editing} />
    </View>
  );
}
