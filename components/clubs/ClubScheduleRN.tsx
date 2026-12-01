// components/clubs/ClubScheduleRN.tsx
// Tab "Lịch" của CLB (mẫu docs/mockups/clb-4-lich-buoi-tap.png): dải 7 ngày của tuần,
// gộp buổi tập + sự kiện theo thời gian, cuối cùng là thẻ "Chuyên cần của bạn".
// Nằm trong ScrollView của app/clubs/[id]/index.tsx nên KHÔNG dùng FlatList dọc ở đây.
import React, { useMemo, useState } from "react";
import { TouchableOpacity, View } from "react-native";
import dayjs from "dayjs";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@/components/ui/i18nText";
import { useListSessionsQuery, useListEventsQuery } from "@/slices/clubsApiSlice";
import { useClubKit, KIconButton, KEmpty, KSheet, KRow } from "./kit";
import { SessionCard, SessionFormSheet, AttendanceCard, mondayOf, isSessionPast } from "./ClubSessionsRN";
import { EventCard, EventFormSheet, eventStart, isEventPast } from "./ClubEventsRN";

const DAY_LABELS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const dayKey = (d: any) => dayjs(d).format("YYYY-MM-DD");

type Entry = { kind: "session" | "event"; at: number; past: boolean; data: any };

function DayChip({
  label,
  num,
  active,
  today,
  hasDot,
  onPress,
}: {
  label: string;
  num: number;
  active: boolean;
  today: boolean;
  hasDot: boolean;
  onPress: () => void;
}) {
  const { K } = useClubKit();
  const fg = active ? K.onAccent : K.text;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={{
        flex: 1,
        marginHorizontal: 3,
        paddingVertical: 9,
        borderRadius: 14,
        alignItems: "center",
        backgroundColor: active ? K.accent : K.card,
        borderWidth: 1,
        borderColor: active ? K.accent : today ? K.accent : K.border,
      }}
    >
      <Text style={{ color: active ? K.onAccent : K.sub, fontSize: 12, fontWeight: "700" }}>{label}</Text>
      <Text style={{ color: fg, fontSize: 19, fontWeight: "800", marginTop: 2 }}>{num}</Text>
      <View
        style={{
          width: 5,
          height: 5,
          borderRadius: 3,
          marginTop: 4,
          backgroundColor: hasDot ? (active ? K.onAccent : K.accent) : "transparent",
        }}
      />
    </TouchableOpacity>
  );
}

export default function ClubScheduleRN({ club, canManage }: { club: any; canManage: boolean }) {
  const { K } = useClubKit();
  const id = club?._id;
  const isMember = !!club?._my?.isMember || canManage;

  const { data: sData, isLoading: sLoading } = useListSessionsQuery({ id }, { skip: !id });
  const { data: eData, isLoading: eLoading } = useListEventsQuery({ id }, { skip: !id });
  const sessions: any[] = useMemo(() => sData?.items || [], [sData]);
  const events: any[] = useMemo(() => eData?.items || [], [eData]);

  const [weekOffset, setWeekOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sessionForm, setSessionForm] = useState<{ open: boolean; editing: any | null }>({ open: false, editing: null });
  const [eventForm, setEventForm] = useState<{ open: boolean; editing: any | null }>({ open: false, editing: null });

  const weekStart = useMemo(() => mondayOf(dayjs()).add(weekOffset * 7, "day"), [weekOffset]);
  const days = useMemo(() => DAY_LABELS.map((label, i) => ({ label, date: weekStart.add(i, "day") })), [weekStart]);

  const entries: Entry[] = useMemo(() => {
    const list: Entry[] = [];
    for (const s of sessions) {
      if (!s?.startAt) continue;
      list.push({ kind: "session", at: new Date(s.startAt).getTime(), past: isSessionPast(s), data: s });
    }
    for (const ev of events) {
      const st = eventStart(ev);
      if (!st) continue;
      list.push({ kind: "event", at: new Date(st).getTime(), past: isEventPast(ev), data: ev });
    }
    return list;
  }, [sessions, events]);

  const activeDays = useMemo(() => new Set(entries.map((e) => dayKey(e.at))), [entries]);

  const { upcoming, past } = useMemo(() => {
    const pool = selected ? entries.filter((e) => dayKey(e.at) === selected) : entries;
    return {
      upcoming: pool.filter((e) => !e.past).sort((a, b) => a.at - b.at),
      past: pool.filter((e) => e.past).sort((a, b) => b.at - a.at),
    };
  }, [entries, selected]);

  const loading = sLoading || eLoading;
  const todayKey = dayKey(dayjs());
  const weekLabel = `${weekStart.format("DD/MM")} – ${weekStart.add(6, "day").format("DD/MM")}`;

  const openCreate = (kind: "session" | "event") => {
    setMenuOpen(false);
    // Chờ bảng chọn đóng hẳn rồi mới mở form (iOS không mở chồng 2 modal cùng lúc).
    setTimeout(() => {
      if (kind === "session") setSessionForm({ open: true, editing: null });
      else setEventForm({ open: true, editing: null });
    }, 340);
  };

  const renderEntry = (e: Entry) =>
    e.kind === "session" ? (
      <SessionCard
        key={`s-${e.data._id}`}
        clubId={id}
        session={e.data}
        canManage={canManage}
        isMember={isMember}
        onEdit={(x) => setSessionForm({ open: true, editing: x })}
      />
    ) : (
      <EventCard
        key={`e-${e.data._id}`}
        clubId={id}
        event={e.data}
        canManage={canManage}
        onEdit={(x) => setEventForm({ open: true, editing: x })}
      />
    );

  return (
    <View style={{ paddingHorizontal: 16 }}>
      {/* Tuần đang xem + nút tạo */}
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
        <TouchableOpacity
          hitSlop={10}
          onPress={() => {
            setWeekOffset((w) => w - 1);
            setSelected(null);
          }}
          style={{ padding: 4 }}
        >
          <Ionicons name="chevron-back" size={20} color={K.text2} />
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => {
            setWeekOffset(0);
            setSelected(null);
          }}
          style={{ paddingHorizontal: 6 }}
        >
          <Text style={{ color: K.text, fontSize: 15.5, fontWeight: "800" }}>{weekOffset === 0 ? "Tuần này" : `Tuần ${weekLabel}`}</Text>
          {weekOffset === 0 ? <Text style={{ color: K.sub, fontSize: 12 }}>{weekLabel}</Text> : null}
        </TouchableOpacity>
        <TouchableOpacity
          hitSlop={10}
          onPress={() => {
            setWeekOffset((w) => w + 1);
            setSelected(null);
          }}
          style={{ padding: 4 }}
        >
          <Ionicons name="chevron-forward" size={20} color={K.text2} />
        </TouchableOpacity>
        <View style={{ flex: 1 }} />
        {canManage ? <KIconButton icon="add" tone="volt" size={42} onPress={() => setMenuOpen(true)} /> : null}
      </View>

      {/* Dải 7 ngày */}
      <View style={{ flexDirection: "row", marginHorizontal: -3, marginBottom: 14 }}>
        {days.map((d) => {
          const k = dayKey(d.date);
          return (
            <DayChip
              key={k}
              label={d.label}
              num={d.date.date()}
              active={selected === k}
              today={k === todayKey}
              hasDot={activeDays.has(k)}
              onPress={() => {
                Haptics.selectionAsync();
                setSelected((cur) => (cur === k ? null : k));
              }}
            />
          );
        })}
      </View>

      {selected ? (
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
          <Text style={{ color: K.text2, fontSize: 13.5, flex: 1 }}>Đang lọc ngày {dayjs(selected).format("DD/MM/YYYY")}</Text>
          <TouchableOpacity hitSlop={10} onPress={() => setSelected(null)}>
            <Text style={{ color: K.accent, fontSize: 13.5, fontWeight: "700" }}>Bỏ lọc</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {!loading && upcoming.length === 0 && past.length === 0 ? (
        <KEmpty
          icon="calendar-outline"
          title={selected ? "Ngày này chưa có hoạt động" : "Chưa có buổi tập hay sự kiện nào"}
          subtitle={canManage ? "Bấm nút + để tạo buổi tập hoặc sự kiện." : undefined}
        />
      ) : (
        <>
          {upcoming.map(renderEntry)}
          {past.length ? (
            <>
              <Text style={{ color: K.sub, fontSize: 13, fontWeight: "800", marginTop: 4, marginBottom: 10 }}>ĐÃ DIỄN RA</Text>
              {past.map(renderEntry)}
            </>
          ) : null}
        </>
      )}

      <AttendanceCard clubId={id} sessions={sessions} isMember={isMember} />

      {/* Chọn loại cần tạo */}
      <KSheet visible={menuOpen} onClose={() => setMenuOpen(false)} title="Tạo mới" scroll={false}>
        <View style={{ paddingHorizontal: 18 }}>
          <KRow icon="fitness-outline" title="Buổi tập" subtitle="Lịch tập có đăng ký suất và điểm danh" onPress={() => openCreate("session")} />
          <KRow icon="calendar-outline" title="Sự kiện" subtitle="Giao lưu, họp mặt… có xác nhận tham gia" tone="volt" last onPress={() => openCreate("event")} />
        </View>
      </KSheet>

      <SessionFormSheet
        clubId={id}
        visible={sessionForm.open}
        editing={sessionForm.editing}
        onClose={() => setSessionForm((f) => ({ ...f, open: false }))}
      />
      <EventFormSheet
        clubId={id}
        visible={eventForm.open}
        editing={eventForm.editing}
        onClose={() => setEventForm((f) => ({ ...f, open: false }))}
      />
    </View>
  );
}
