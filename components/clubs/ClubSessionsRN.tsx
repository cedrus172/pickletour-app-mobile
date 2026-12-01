// components/clubs/ClubSessionsRN.tsx
// Buổi tập của CLB (mẫu docs/mockups/clb-4-lich-buoi-tap.png): thẻ buổi tập có đăng ký suất,
// điểm danh, danh sách người tham gia; form tạo/sửa trong bảng trượt; thẻ "Chuyên cần của bạn".
// Tab "Lịch" (ClubScheduleRN) dùng lại SessionCard / SessionFormSheet / AttendanceCard ở đây.
import React, { useEffect, useMemo, useState } from "react";
import { Alert, TouchableOpacity, View, type ViewStyle } from "react-native";
import dayjs from "dayjs";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import DateTimePickerModal from "react-native-modal-datetime-picker";
import { TextInput } from "@/components/ui/i18nTextInput";
import { Text } from "@/components/ui/i18nText";
import * as clubsApi from "@/slices/clubsApiSlice";
import {
  useListSessionsQuery,
  useCreateSessionMutation,
  useUpdateSessionMutation,
  useDeleteSessionMutation,
  useCheckinSessionMutation,
  useListSessionAttendanceQuery,
  useSessionStatsQuery,
} from "@/slices/clubsApiSlice";
import {
  useClubKit,
  KCard,
  KSectionTitle,
  KButton,
  KTag,
  KProgress,
  KAvatar,
  KAvatarStack,
  KMeta,
  KEmpty,
  KSheet,
  KLabel,
  useKFieldStyle,
} from "./kit";

/* ───────── Dùng chung cho các tab Lịch / Quỹ / BXH ───────── */
export const getApiErrMsg = (e: any) =>
  e?.data?.message || e?.error || (typeof e?.data === "string" ? e.data : "Có lỗi xảy ra.");

/** Hook mutation thay thế khi bản slice trên máy chưa có endpoint mới (tránh vỡ màn). */
export const missingMutation = () =>
  [
    (_arg: any) => ({
      unwrap: () => Promise.reject({ data: { message: "Máy chủ chưa hỗ trợ tính năng này." } }),
    }),
    { isLoading: false },
  ] as any;

const api: any = clubsApi;
const useRegisterSessionMutation: () => any = api.useRegisterSessionMutation || missingMutation;
const useUnregisterSessionMutation: () => any = api.useUnregisterSessionMutation || missingMutation;

const WEEKDAYS = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
/** "Thứ 7, 06/12" */
export const fmtDay = (d: any) => {
  const x = dayjs(d);
  return `${WEEKDAYS[x.day()]}, ${x.format("DD/MM")}`;
};
export const userLabel = (u: any) => u?.nickname || u?.fullName || u?.name || "Người dùng";
/** Thứ Hai đầu tuần của ngày d */
export const mondayOf = (d: any) => {
  const x = dayjs(d).startOf("day");
  return x.subtract((x.day() + 6) % 7, "day");
};
/** Buổi coi là đã qua sau giờ bắt đầu 6 tiếng */
export const isSessionPast = (s: any) => new Date(s?.startAt).getTime() < Date.now() - 6 * 3600 * 1000;

/* ───────── Người đã điểm danh (mở mới tải) ───────── */
function Attendees({ clubId, session }: { clubId: string; session: any }) {
  const { K } = useClubKit();
  const [open, setOpen] = useState(false);
  const { data, isFetching } = useListSessionAttendanceQuery({ id: clubId, sessionId: session._id }, { skip: !open });
  const people = data?.items || [];
  const count = Number(session.attendeeCount || 0);
  if (!count) return null;
  return (
    <View style={{ marginTop: 12 }}>
      <TouchableOpacity onPress={() => setOpen((v) => !v)} hitSlop={8} style={{ flexDirection: "row", alignItems: "center" }}>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={15} color={K.sub} />
        <Text style={{ color: K.sub, fontWeight: "700", fontSize: 13, marginLeft: 4 }}>Đã điểm danh ({count})</Text>
      </TouchableOpacity>
      {open ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 8 }}>
          {isFetching ? (
            <Text style={{ color: K.sub, fontSize: 12.5 }}>Đang tải…</Text>
          ) : (
            people.map((u: any) => (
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

/* ───────── Thẻ buổi tập ───────── */
export function SessionCard({
  clubId,
  session: s,
  canManage,
  isMember,
  onEdit,
}: {
  clubId: string;
  session: any;
  canManage: boolean;
  isMember: boolean;
  onEdit?: (s: any) => void;
}) {
  const { K } = useClubKit();
  const [checkin, { isLoading: checking }] = useCheckinSessionMutation();
  const [deleteSession] = useDeleteSessionMutation();
  const [registerSession, { isLoading: registering }] = useRegisterSessionMutation();
  const [unregisterSession, { isLoading: unregistering }] = useUnregisterSessionMutation();

  const past = isSessionPast(s);
  // Máy chủ cũ chưa trả các trường đăng ký suất → ẩn phần đăng ký thay vì báo lỗi.
  const supportsRegister = s?.registeredCount !== undefined || s?.capacity !== undefined;
  const capacity = Math.max(0, Number(s?.capacity) || 0);
  const registeredCount = Math.max(0, Number(s?.registeredCount) || 0);
  const registrants: any[] = Array.isArray(s?.registrants) ? s.registrants : [];
  const myRegistered = !!s?.myRegistered;
  const full = capacity > 0 && registeredCount >= capacity;

  const doRegister = async () => {
    try {
      if (myRegistered) await unregisterSession({ id: clubId, sessionId: s._id }).unwrap();
      else await registerSession({ id: clubId, sessionId: s._id }).unwrap();
      Haptics.selectionAsync();
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };
  const doCheckin = async () => {
    try {
      await checkin({ id: clubId, sessionId: s._id }).unwrap();
      Haptics.selectionAsync();
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };
  const remove = () =>
    Alert.alert("Xoá buổi tập", "Xoá buổi tập này?", [
      { text: "Huỷ", style: "cancel" },
      {
        text: "Xoá",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteSession({ id: clubId, sessionId: s._id }).unwrap();
          } catch (e) {
            Alert.alert("Lỗi", getApiErrMsg(e));
          }
        },
      },
    ]);

  const showRegisterBtn = supportsRegister && isMember && !past;

  return (
    <KCard style={{ marginBottom: 12, opacity: past ? 0.78 : 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <KTag label="Buổi tập" solid />
        {past ? <KTag label="Đã diễn ra" tone="muted" style={{ marginLeft: 8 }} /> : null}
        <View style={{ flex: 1 }} />
        {canManage ? (
          <>
            <TouchableOpacity onPress={() => onEdit?.(s)} hitSlop={8} style={{ padding: 4 }}>
              <Ionicons name="create-outline" size={19} color={K.sub} />
            </TouchableOpacity>
            <TouchableOpacity onPress={remove} hitSlop={8} style={{ padding: 4, marginLeft: 8 }}>
              <Ionicons name="trash-outline" size={19} color={K.red} />
            </TouchableOpacity>
          </>
        ) : null}
      </View>

      <View style={{ flexDirection: "row", alignItems: "flex-start", marginTop: 10 }}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={{ color: K.text, fontSize: 19, fontWeight: "800" }}>{s.title || "Buổi tập"}</Text>
          <KMeta icon="calendar-outline" text={`${fmtDay(s.startAt)} · ${dayjs(s.startAt).format("HH:mm")}`} />
          {s.location ? <KMeta icon="location-outline" text={s.location} /> : null}
        </View>
        {registrants.length || registeredCount ? (
          <View style={{ marginTop: 4 }}>
            <KAvatarStack
              users={registrants.map((u) => ({ avatar: u?.avatar, name: userLabel(u) }))}
              max={4}
              size={30}
              total={registeredCount || registrants.length}
            />
          </View>
        ) : null}
      </View>

      {s.note ? <Text style={{ color: K.text2, fontSize: 14, marginTop: 8 }}>{s.note}</Text> : null}

      {supportsRegister && capacity > 0 ? (
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12 }}>
          <Text style={{ color: K.text, fontSize: 14, fontWeight: "700", marginRight: 12 }}>
            {registeredCount}/{capacity} suất
          </Text>
          <KProgress value={registeredCount} max={capacity} style={{ flex: 1 }} />
        </View>
      ) : supportsRegister && registeredCount > 0 ? (
        <Text style={{ color: K.sub, fontSize: 13, marginTop: 10 }}>{registeredCount} người đã đăng ký</Text>
      ) : null}

      {showRegisterBtn || isMember ? (
        <View style={{ flexDirection: "row", marginTop: 14 }}>
          {showRegisterBtn ? (
            <KButton
              flex
              title={myRegistered ? "Huỷ đăng ký" : full ? "Đã đủ suất" : "Đăng ký suất"}
              variant={myRegistered ? "ghost" : "volt"}
              disabled={!myRegistered && full}
              loading={registering || unregistering}
              onPress={doRegister}
              style={{ marginRight: 10 }}
            />
          ) : null}
          {isMember ? (
            <KButton
              flex
              title={s.myCheckedIn ? "Đã điểm danh" : "Điểm danh"}
              icon={s.myCheckedIn ? "checkmark-circle" : "checkbox-outline"}
              variant={s.myCheckedIn ? "primary" : "outline"}
              loading={checking}
              onPress={doCheckin}
            />
          ) : null}
        </View>
      ) : null}

      <Attendees clubId={clubId} session={s} />
    </KCard>
  );
}

/* ───────── Form tạo / sửa buổi tập ───────── */
export function SessionFormSheet({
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
  const [createSession, { isLoading: creating }] = useCreateSessionMutation();
  const [updateSession, { isLoading: updating }] = useUpdateSessionMutation();

  const [title, setTitle] = useState("Buổi tập");
  const [location, setLocation] = useState("");
  const [note, setNote] = useState("");
  const [repeatWeeks, setRepeatWeeks] = useState("1");
  const [capacity, setCapacity] = useState("0");
  const [startAt, setStartAt] = useState<Date>(dayjs().add(1, "hour").startOf("hour").toDate());
  const [showDate, setShowDate] = useState(false);

  const editId: string | null = editing?._id || null;
  useEffect(() => {
    if (!visible) return;
    setTitle(editing?.title || "Buổi tập");
    setLocation(editing?.location || "");
    setNote(editing?.note || "");
    setRepeatWeeks("1");
    setCapacity(String(Math.max(0, Number(editing?.capacity) || 0)));
    setStartAt(editing?.startAt ? new Date(editing.startAt) : dayjs().add(1, "hour").startOf("hour").toDate());
    setShowDate(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, editId]);

  const submit = async () => {
    const body: any = {
      title: title.trim() || "Buổi tập",
      startAt: startAt.toISOString(),
      location: location.trim(),
      note: note.trim(),
      capacity: Math.max(0, parseInt(capacity, 10) || 0),
    };
    try {
      if (editId) await updateSession({ id: clubId, sessionId: editId, ...body }).unwrap();
      else {
        const n = Math.max(1, parseInt(repeatWeeks, 10) || 1);
        await createSession({ id: clubId, ...body, repeatWeeks: n }).unwrap();
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onClose();
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };

  return (
    <KSheet
      visible={visible}
      onClose={onClose}
      title={editId ? "Sửa buổi tập" : "Tạo buổi tập"}
      footer={<KButton title={editId ? "Lưu thay đổi" : "Tạo buổi tập"} variant="volt" size="lg" loading={creating || updating} onPress={submit} />}
    >
      <KLabel>Tên buổi</KLabel>
      <TextInput style={field} value={title} onChangeText={setTitle} placeholder="Buổi tập" placeholderTextColor={K.muted} />

      <KLabel>Thời gian</KLabel>
      <TouchableOpacity activeOpacity={0.8} style={[field as ViewStyle, { flexDirection: "row", alignItems: "center" }]} onPress={() => setShowDate(true)}>
        <Ionicons name="calendar-outline" size={17} color={K.sub} style={{ marginRight: 8 }} />
        <Text style={{ color: K.text, fontSize: 15 }}>{`${fmtDay(startAt)} · ${dayjs(startAt).format("HH:mm")}`}</Text>
      </TouchableOpacity>
      <DateTimePickerModal
        isVisible={showDate}
        mode="datetime"
        date={startAt}
        onConfirm={(d) => {
          setStartAt(d);
          setShowDate(false);
        }}
        onCancel={() => setShowDate(false)}
        is24Hour
        minuteInterval={5}
      />

      <KLabel>Địa điểm</KLabel>
      <TextInput style={field} value={location} onChangeText={setLocation} placeholder="Sân…" placeholderTextColor={K.muted} />

      <View style={{ flexDirection: "row" }}>
        <View style={{ flex: 1, marginRight: editId ? 0 : 10 }}>
          <KLabel>Số suất (0 = không giới hạn)</KLabel>
          <TextInput
            style={field}
            value={capacity}
            onChangeText={(t) => setCapacity(t.replace(/[^\d]/g, ""))}
            keyboardType="numeric"
            placeholder="0"
            placeholderTextColor={K.muted}
          />
        </View>
        {!editId ? (
          <View style={{ flex: 1 }}>
            <KLabel>Lặp hàng tuần (số tuần)</KLabel>
            <TextInput
              style={field}
              value={repeatWeeks}
              onChangeText={(t) => setRepeatWeeks(t.replace(/[^\d]/g, ""))}
              keyboardType="numeric"
              placeholder="1"
              placeholderTextColor={K.muted}
            />
          </View>
        ) : null}
      </View>

      <KLabel>Ghi chú</KLabel>
      <TextInput
        style={[field, { minHeight: 72, paddingTop: 12, textAlignVertical: "top" }]}
        value={note}
        onChangeText={setNote}
        multiline
        placeholder="Ghi chú cho thành viên…"
        placeholderTextColor={K.muted}
      />
    </KSheet>
  );
}

/* ───────── Thẻ "Chuyên cần của bạn" ───────── */
export function AttendanceCard({
  clubId,
  sessions,
  isMember,
}: {
  clubId: string;
  sessions: any[];
  isMember: boolean;
}) {
  const { K } = useClubKit();
  const [openBoard, setOpenBoard] = useState(false);
  const { data: stats, isFetching } = useSessionStatsQuery({ id: clubId }, { skip: !clubId || !openBoard });

  const mine = useMemo(() => {
    const now = dayjs();
    const monthStart = now.startOf("month");
    const happened = (sessions || [])
      .filter((s) => s?.startAt && !dayjs(s.startAt).isAfter(now))
      .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
    const month = happened.filter((s) => !dayjs(s.startAt).isBefore(monthStart));
    const attended = month.filter((s) => s.myCheckedIn).length;

    // Chuỗi tuần liên tiếp có điểm danh, đếm ngược từ tuần này (tuần này chưa có thì bắt đầu từ tuần trước).
    const weeks = new Set(happened.filter((s) => s.myCheckedIn).map((s) => mondayOf(s.startAt).format("YYYY-MM-DD")));
    let cursor = mondayOf(now);
    if (!weeks.has(cursor.format("YYYY-MM-DD"))) cursor = cursor.subtract(7, "day");
    let streak = 0;
    while (weeks.has(cursor.format("YYYY-MM-DD"))) {
      streak += 1;
      cursor = cursor.subtract(7, "day");
    }
    return { month, attended, streak };
  }, [sessions]);

  const board = stats?.items || [];

  return (
    <KCard style={{ marginBottom: 12 }}>
      {isMember ? (
        <>
          <Text style={{ color: K.text, fontSize: 16.5, fontWeight: "800" }}>Chuyên cần của bạn</Text>
          {mine.month.length === 0 ? (
            <Text style={{ color: K.sub, fontSize: 13.5, marginTop: 8 }}>Tháng này chưa có buổi tập nào diễn ra.</Text>
          ) : (
            <>
              <View style={{ flexDirection: "row", alignItems: "flex-end", marginTop: 6 }}>
                <Text style={{ color: K.accent, fontSize: 40, fontWeight: "900", lineHeight: 46 }}>{mine.attended}</Text>
                <Text style={{ color: K.text, fontSize: 26, fontWeight: "800", lineHeight: 40, marginLeft: 3 }}>/{mine.month.length}</Text>
              </View>
              <Text style={{ color: K.text2, fontSize: 14 }}>buổi tháng này</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 10 }}>
                {mine.month.slice(-16).map((s: any) => (
                  <View
                    key={s._id}
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 7,
                      marginRight: 9,
                      marginBottom: 6,
                      backgroundColor: s.myCheckedIn ? K.accent : K.field,
                      borderWidth: s.myCheckedIn ? 0 : 1,
                      borderColor: K.line,
                    }}
                  />
                ))}
              </View>
            </>
          )}
          {mine.streak > 0 ? (
            <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}>
              <Ionicons name="flame-outline" size={17} color={K.accent} />
              <Text style={{ color: K.text2, fontSize: 14, marginLeft: 6 }}>Chuỗi {mine.streak} tuần liên tiếp</Text>
            </View>
          ) : null}
        </>
      ) : null}

      <TouchableOpacity
        onPress={() => setOpenBoard((v) => !v)}
        hitSlop={8}
        style={{ flexDirection: "row", alignItems: "center", marginTop: isMember ? 14 : 0 }}
      >
        <Ionicons name="podium-outline" size={16} color={K.accent} />
        <Text style={{ color: K.accent, fontSize: 14, fontWeight: "700", marginLeft: 6, flex: 1 }}>Bảng chuyên cần CLB</Text>
        <Ionicons name={openBoard ? "chevron-up" : "chevron-down"} size={16} color={K.accent} />
      </TouchableOpacity>
      {openBoard ? (
        <View style={{ marginTop: 8 }}>
          <Text style={{ color: K.sub, fontSize: 12.5, marginBottom: 4 }}>Tổng số buổi: {stats?.totalSessions || 0}</Text>
          {isFetching && !board.length ? (
            <Text style={{ color: K.sub, fontSize: 13 }}>Đang tải…</Text>
          ) : board.length === 0 ? (
            <Text style={{ color: K.sub, fontSize: 13 }}>Chưa có dữ liệu chuyên cần.</Text>
          ) : (
            board.map((it: any, i: number) => (
              <View
                key={it.user._id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingVertical: 8,
                  borderTopWidth: i > 0 ? 1 : 0,
                  borderTopColor: K.border,
                }}
              >
                <Text style={{ width: 24, textAlign: "center", fontWeight: "800", color: i < 3 ? K.volt : K.sub }}>{i + 1}</Text>
                <KAvatar uri={it.user.avatar} name={userLabel(it.user)} size={30} style={{ marginHorizontal: 8 }} />
                <Text numberOfLines={1} style={{ flex: 1, color: K.text, fontWeight: "600", fontSize: 14 }}>
                  {userLabel(it.user)}
                </Text>
                <Text style={{ color: K.text2, fontWeight: "700", fontSize: 13.5 }}>{it.count} buổi</Text>
              </View>
            ))
          )}
        </View>
      ) : null}
    </KCard>
  );
}

/* ───────── Tab riêng "Buổi tập" (giữ cho các nơi còn dùng) ───────── */
export default function ClubSessionsRN({ club, canManage }: { club: any; canManage: boolean }) {
  const id = club?._id;
  const isMember = !!club?._my?.isMember || canManage;
  const { data, isLoading } = useListSessionsQuery({ id }, { skip: !id });
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);

  const items: any[] = data?.items || [];

  return (
    <View style={{ paddingHorizontal: 16 }}>
      <KSectionTitle
        title="Buổi tập"
        action={canManage ? "Tạo buổi tập" : undefined}
        onAction={() => {
          setEditing(null);
          setFormOpen(true);
        }}
      />
      {!isLoading && items.length === 0 ? (
        <KEmpty icon="calendar-outline" title="Chưa có buổi tập nào" />
      ) : (
        items.map((s) => (
          <SessionCard
            key={s._id}
            clubId={id}
            session={s}
            canManage={canManage}
            isMember={isMember}
            onEdit={(x) => {
              setEditing(x);
              setFormOpen(true);
            }}
          />
        ))
      )}
      <AttendanceCard clubId={id} sessions={items} isMember={isMember} />
      <SessionFormSheet clubId={id} visible={formOpen} onClose={() => setFormOpen(false)} editing={editing} />
    </View>
  );
}
