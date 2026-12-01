// components/clubs/ClubMatchesRN.tsx
// Tab "BXH" nội bộ CLB (mẫu docs/mockups/clb-6-bxh-noi-bo.png): chọn kỳ, bục top 3,
// bảng xếp hạng, kèo giao lưu gần đây, nút "Ghi kết quả trận" (form trong bảng trượt).
import React, { useMemo, useState } from "react";
import { Alert, TouchableOpacity, View } from "react-native";
import { useSelector } from "react-redux";
import dayjs from "dayjs";
import * as Haptics from "expo-haptics";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { TextInput } from "@/components/ui/i18nTextInput";
import { Text } from "@/components/ui/i18nText";
import {
  useListMembersQuery,
  useListMatchesQuery,
  useCreateMatchMutation,
  useDeleteMatchMutation,
  useClubLeaderboardQuery,
} from "@/slices/clubsApiSlice";
import {
  useClubKit,
  KCard,
  KSectionTitle,
  KButton,
  KTag,
  KAvatar,
  KAvatarStack,
  KSegmented,
  KEmpty,
  KSheet,
  KLabel,
  useKFieldStyle,
} from "./kit";
import { getApiErrMsg, userLabel } from "./ClubSessionsRN";

type Period = "month" | "season" | "all";
type BoardRow = { user: any; played: number; won: number; lost: number; winRate: number; points: number };

const teamNames = (t: any[]) => (t || []).map((u: any) => userLabel(u)).join(" / ") || "?";

/** Tính bảng xếp hạng từ danh sách kèo — cùng công thức với máy chủ (3 điểm/thắng). */
function buildBoard(matches: any[]): BoardRow[] {
  const stat = new Map<string, BoardRow>();
  const bump = (u: any, won: boolean) => {
    const uid = String(u?._id || u || "");
    if (!uid || !u?._id) return;
    const s = stat.get(uid) || { user: u, played: 0, won: 0, lost: 0, winRate: 0, points: 0 };
    s.played += 1;
    if (won) s.won += 1;
    else s.lost += 1;
    stat.set(uid, s);
  };
  for (const m of matches) {
    const aWon = (m.scoreA || 0) > (m.scoreB || 0);
    for (const u of m.teamA || []) bump(u, aWon);
    for (const u of m.teamB || []) bump(u, !aWon);
  }
  return [...stat.values()]
    .map((s) => ({ ...s, winRate: s.played ? Math.round((s.won / s.played) * 100) : 0, points: s.won * 3 }))
    .sort((a, b) => b.points - a.points || b.winRate - a.winRate || b.played - a.played);
}

/* ───────── Bục top 3 ───────── */
function PodiumSpot({ row, rank }: { row?: BoardRow; rank: 1 | 2 | 3 }) {
  const { K } = useClubKit();
  const first = rank === 1;
  const size = first ? 92 : 76;
  const col = first ? K.volt : K.accent;
  if (!row) return <View style={{ flex: 1 }} />;
  return (
    <View style={{ flex: 1, alignItems: "center", marginTop: first ? 0 : 26 }}>
      {first ? <MaterialCommunityIcons name="crown" size={30} color={K.volt} style={{ marginBottom: -2 }} /> : null}
      <KAvatar uri={row.user?.avatar} name={userLabel(row.user)} size={size} ring={col} />
      <Text style={{ color: col, fontSize: first ? 26 : 22, fontWeight: "900", marginTop: 4 }}>{rank}</Text>
      <Text numberOfLines={1} style={{ color: K.text, fontSize: first ? 16 : 14.5, fontWeight: "700", maxWidth: "94%" }}>
        {userLabel(row.user)}
      </Text>
      <Text style={{ color: K.accent, fontSize: first ? 15.5 : 13.5, fontWeight: first ? "800" : "600", marginTop: 1 }}>
        {row.points} điểm
      </Text>
    </View>
  );
}

/* ───────── Thẻ kèo ───────── */
function MatchCard({
  match: m,
  meId,
  canDelete,
  onDelete,
}: {
  match: any;
  meId?: string;
  canDelete: boolean;
  onDelete: (m: any) => void;
}) {
  const { K } = useClubKit();
  const aWin = (m.scoreA || 0) > (m.scoreB || 0);
  const inA = (m.teamA || []).some((u: any) => String(u?._id) === String(meId));
  const inB = (m.teamB || []).some((u: any) => String(u?._id) === String(meId));
  const mine = inA || inB;
  const iWon = (inA && aWin) || (inB && !aWin);

  const side = (team: any[], win: boolean) => (
    <View style={{ flex: 1, alignItems: "center" }}>
      <KAvatarStack users={(team || []).map((u: any) => ({ avatar: u?.avatar, name: userLabel(u) }))} max={2} size={40} />
      <Text
        numberOfLines={2}
        style={{ color: win ? K.text : K.sub, fontSize: 13, fontWeight: win ? "800" : "600", marginTop: 6, textAlign: "center" }}
      >
        {teamNames(team)}
      </Text>
    </View>
  );

  return (
    <KCard style={{ marginBottom: 10 }} pad={14}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {side(m.teamA, aWin)}
        <View style={{ alignItems: "center", paddingHorizontal: 10 }}>
          <Text style={{ color: K.text, fontSize: 22, fontWeight: "900" }}>
            {m.scoreA}–{m.scoreB}
          </Text>
          {mine ? (
            <KTag label={iWon ? "Thắng" : "Thua"} tone={iWon ? "volt" : "red"} style={{ alignSelf: "center", marginTop: 6 }} />
          ) : null}
        </View>
        {side(m.teamB, !aWin)}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 10 }}>
        <Text numberOfLines={1} style={{ flex: 1, color: K.sub, fontSize: 12 }}>
          {dayjs(m.playedAt).format("DD/MM/YYYY")}
          {m.note ? ` · ${m.note}` : ""}
        </Text>
        {canDelete ? (
          <TouchableOpacity onPress={() => onDelete(m)} hitSlop={10}>
            <Ionicons name="trash-outline" size={17} color={K.red} />
          </TouchableOpacity>
        ) : null}
      </View>
    </KCard>
  );
}

/* ───────── Form ghi kết quả ───────── */
function SideBtn({ label, on, tone, onPress }: { label: string; on: boolean; tone: "accent" | "volt"; onPress: () => void }) {
  const { K } = useClubKit();
  const bg = tone === "volt" ? K.volt : K.accent;
  const fg = tone === "volt" ? K.voltInk : K.onAccent;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={{
        width: 40,
        height: 34,
        borderRadius: 10,
        marginLeft: 8,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: on ? bg : "transparent",
        borderWidth: on ? 0 : 1,
        borderColor: K.line,
      }}
    >
      <Text style={{ color: on ? fg : K.text2, fontWeight: "800" }}>{label}</Text>
    </TouchableOpacity>
  );
}

function RecordSheet({ clubId, visible, onClose }: { clubId: string; visible: boolean; onClose: () => void }) {
  const { K } = useClubKit();
  const field = useKFieldStyle();
  const { data: mem } = useListMembersQuery({ id: clubId }, { skip: !clubId || !visible });
  const members = mem?.items || [];
  const [createMatch, { isLoading }] = useCreateMatchMutation();
  const [teamA, setTeamA] = useState<string[]>([]);
  const [teamB, setTeamB] = useState<string[]>([]);
  const [sa, setSa] = useState("");
  const [sb, setSb] = useState("");
  const [note, setNote] = useState("");

  const reset = () => {
    setTeamA([]);
    setTeamB([]);
    setSa("");
    setSb("");
    setNote("");
  };

  const assign = (uid: string, side: "A" | "B") => {
    const inA = teamA.includes(uid);
    const inB = teamB.includes(uid);
    if (side === "A") {
      if (inA) setTeamA((t) => t.filter((x) => x !== uid));
      else {
        if (teamA.length >= 2) return;
        setTeamB((t) => t.filter((x) => x !== uid));
        setTeamA((t) => [...t, uid]);
      }
    } else {
      if (inB) setTeamB((t) => t.filter((x) => x !== uid));
      else {
        if (teamB.length >= 2) return;
        setTeamA((t) => t.filter((x) => x !== uid));
        setTeamB((t) => [...t, uid]);
      }
    }
  };

  const submit = async () => {
    if (!teamA.length || !teamB.length) {
      Alert.alert("Thiếu người", "Chọn người cho cả 2 bên.");
      return;
    }
    if (sa === "" || sb === "" || Number(sa) === Number(sb)) {
      Alert.alert("Tỉ số", "Nhập tỉ số hợp lệ (không hoà).");
      return;
    }
    try {
      await createMatch({ id: clubId, teamA, teamB, scoreA: Number(sa), scoreB: Number(sb), note }).unwrap();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      reset();
      onClose();
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };

  const scoreStyle = [field, { width: 86, textAlign: "center" as const, fontSize: 22, fontWeight: "800" as const }];

  return (
    <KSheet
      visible={visible}
      onClose={onClose}
      title="Ghi kết quả trận"
      footer={<KButton title="Ghi kết quả" variant="volt" size="lg" loading={isLoading} onPress={submit} />}
    >
      <Text style={{ color: K.sub, fontSize: 13 }}>Gán mỗi người vào Bên A hoặc B (tối đa 2 người mỗi bên).</Text>

      <KLabel>Tỉ số</KLabel>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
        <View style={{ alignItems: "center" }}>
          <Text style={{ color: K.accent, fontSize: 12.5, fontWeight: "800", marginBottom: 4 }}>BÊN A</Text>
          <TextInput
            style={scoreStyle}
            value={sa}
            onChangeText={(t) => setSa(t.replace(/[^\d]/g, ""))}
            keyboardType="numeric"
            placeholder="0"
            placeholderTextColor={K.muted}
          />
        </View>
        <Text style={{ color: K.sub, fontWeight: "900", fontSize: 22, marginHorizontal: 14, marginTop: 18 }}>–</Text>
        <View style={{ alignItems: "center" }}>
          <Text style={{ color: K.volt, fontSize: 12.5, fontWeight: "800", marginBottom: 4 }}>BÊN B</Text>
          <TextInput
            style={scoreStyle}
            value={sb}
            onChangeText={(t) => setSb(t.replace(/[^\d]/g, ""))}
            keyboardType="numeric"
            placeholder="0"
            placeholderTextColor={K.muted}
          />
        </View>
      </View>

      <KLabel>Ghi chú (tuỳ chọn)</KLabel>
      <TextInput style={field} value={note} onChangeText={setNote} placeholder="VD: Giao lưu tối thứ 7" placeholderTextColor={K.muted} />

      <KLabel>Người chơi</KLabel>
      {members.length === 0 ? <Text style={{ color: K.sub, fontSize: 13 }}>Chưa tải được danh sách thành viên.</Text> : null}
      {members.map((m: any) => {
        if (!m.user) return null;
        const uid = String(m.user._id);
        return (
          <View
            key={uid}
            style={{ flexDirection: "row", alignItems: "center", paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: K.border }}
          >
            <KAvatar uri={m.user.avatar} name={userLabel(m.user)} size={34} />
            <Text numberOfLines={1} style={{ flex: 1, color: K.text, fontSize: 14.5, fontWeight: "600", marginLeft: 10 }}>
              {userLabel(m.user)}
            </Text>
            <SideBtn label="A" tone="accent" on={teamA.includes(uid)} onPress={() => assign(uid, "A")} />
            <SideBtn label="B" tone="volt" on={teamB.includes(uid)} onPress={() => assign(uid, "B")} />
          </View>
        );
      })}
    </KSheet>
  );
}

/* ───────── Tab BXH ───────── */
export default function ClubMatchesRN({ club, canManage }: { club: any; canManage: boolean }) {
  const { K } = useClubKit();
  const id = club?._id;
  const isMember = !!club?._my?.isMember || canManage;
  const authUserId = useSelector((s: any) => s.auth?.userInfo?._id);
  const [periodPick, setPeriodPick] = useState<Period | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showAllMatches, setShowAllMatches] = useState(false);

  const { data: lb, isLoading: lbLoading } = useClubLeaderboardQuery({ id }, { skip: !id });
  const { data: matchData, isLoading: mLoading } = useListMatchesQuery({ id, limit: 100 }, { skip: !id });
  const [deleteMatch] = useDeleteMatchMutation();

  const matches: any[] = useMemo(() => matchData?.items || [], [matchData]);
  const totalMatches = Number(matchData?.total ?? matches.length);

  // Lọc theo kỳ ở phía máy (API bảng xếp hạng chưa nhận khoảng thời gian). Chỉ bật một kỳ khi danh sách
  // kèo đã tải phủ hết kỳ đó (đủ toàn bộ, hoặc kèo cũ nhất đã tải nằm trước mốc đầu kỳ) → không sai số.
  const { monthStart, seasonStart, coverMonth, coverSeason } = useMemo(() => {
    const ms = dayjs().startOf("month");
    const ss = dayjs().startOf("year");
    const complete = matches.length >= totalMatches;
    const oldest = matches.length ? dayjs(matches[matches.length - 1].playedAt) : null;
    return {
      monthStart: ms,
      seasonStart: ss,
      coverMonth: !!matchData && (complete || (!!oldest && oldest.isBefore(ms))),
      coverSeason: !!matchData && (complete || (!!oldest && oldest.isBefore(ss))),
    };
  }, [matches, totalMatches, matchData]);

  const monthMatches = useMemo(() => matches.filter((m) => !dayjs(m.playedAt).isBefore(monthStart)), [matches, monthStart]);
  const seasonMatches = useMemo(() => matches.filter((m) => !dayjs(m.playedAt).isBefore(seasonStart)), [matches, seasonStart]);

  const options = useMemo(() => {
    const o: { key: Period; label: string }[] = [];
    if (coverMonth) o.push({ key: "month", label: "Tháng này" });
    if (coverSeason) o.push({ key: "season", label: "Mùa giải" });
    o.push({ key: "all", label: "Tất cả" });
    return o;
  }, [coverMonth, coverSeason]);

  // Mặc định "Tháng này" nếu tháng này đã có kèo, không thì "Tất cả".
  const period: Period =
    periodPick && options.some((o) => o.key === periodPick) ? periodPick : coverMonth && monthMatches.length ? "month" : "all";

  const board: BoardRow[] = useMemo(() => {
    if (period === "month") return buildBoard(monthMatches);
    if (period === "season") return buildBoard(seasonMatches);
    return (lb?.items || []) as BoardRow[];
  }, [period, monthMatches, seasonMatches, lb]);

  const periodCount = period === "month" ? monthMatches.length : period === "season" ? seasonMatches.length : Number(lb?.totalMatches || 0);
  const periodNote =
    period === "month"
      ? `Tháng ${dayjs().format("MM/YYYY")}`
      : period === "season"
      ? `Mùa giải ${dayjs().format("YYYY")} (từ 01/01)`
      : "Từ trước tới nay";

  const removeMatch = (m: any) =>
    Alert.alert("Xoá trận", "Xoá trận này?", [
      { text: "Huỷ", style: "cancel" },
      {
        text: "Xoá",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteMatch({ id, matchId: m._id }).unwrap();
          } catch (e) {
            Alert.alert("Lỗi", getApiErrMsg(e));
          }
        },
      },
    ]);

  const rest = board.slice(3);
  const shownMatches = showAllMatches ? matches : matches.slice(0, 5);
  const boardLoading = period === "all" ? lbLoading : mLoading;

  return (
    <View style={{ paddingHorizontal: 16 }}>
      {options.length > 1 ? <KSegmented options={options} value={period} onChange={(k) => setPeriodPick(k)} style={{ marginBottom: 6 }} /> : null}
      <Text style={{ color: K.sub, fontSize: 12.5, marginBottom: 12, marginTop: 4 }}>
        {periodNote} · {periodCount} trận · 3 điểm/thắng
      </Text>

      {board.length === 0 ? (
        boardLoading ? null : (
          <KEmpty
            icon="trophy-outline"
            title={period === "all" ? "Chưa có dữ liệu xếp hạng" : "Kỳ này chưa có kèo nào"}
            subtitle="Ghi kết quả kèo giao lưu để lên bảng xếp hạng."
          />
        )
      ) : (
        <>
          <View style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 16 }}>
            <PodiumSpot row={board[1]} rank={2} />
            <PodiumSpot row={board[0]} rank={1} />
            <PodiumSpot row={board[2]} rank={3} />
          </View>

          {rest.length ? (
            <KCard pad={6} style={{ marginBottom: 6 }}>
              {rest.map((it, i) => {
                const me = String(it.user?._id) === String(authUserId);
                return (
                  <View
                    key={String(it.user?._id || i)}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      paddingVertical: 9,
                      paddingHorizontal: 10,
                      borderRadius: 14,
                      borderWidth: me ? 1.5 : 0,
                      borderColor: K.accent,
                      borderTopWidth: me ? 1.5 : i > 0 ? 1 : 0,
                      borderTopColor: me ? K.accent : K.border,
                    }}
                  >
                    <Text style={{ width: 26, textAlign: "center", color: K.text, fontSize: 16, fontWeight: "800" }}>{i + 4}</Text>
                    <KAvatar uri={it.user?.avatar} name={userLabel(it.user)} size={40} style={{ marginHorizontal: 10 }} />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ color: me ? K.accent : K.text, fontSize: 15.5, fontWeight: "700" }}>
                        {me ? "Bạn" : userLabel(it.user)}
                      </Text>
                      <Text style={{ color: K.sub, fontSize: 12.5, marginTop: 1 }}>
                        {it.won} thắng · {it.lost} thua
                      </Text>
                    </View>
                    <Text style={{ color: K.accent, fontSize: 17, fontWeight: "800", marginRight: 4 }}>{it.points}</Text>
                  </View>
                );
              })}
            </KCard>
          ) : null}
        </>
      )}

      <KSectionTitle title="Kèo giao lưu gần đây" style={{ marginTop: 16 }} />
      {!mLoading && matches.length === 0 ? (
        <KEmpty icon="tennisball-outline" title="Chưa có trận nào" />
      ) : (
        <>
          {shownMatches.map((m) => (
            <MatchCard
              key={m._id}
              match={m}
              meId={authUserId}
              canDelete={String(m.createdBy) === String(authUserId) || canManage}
              onDelete={removeMatch}
            />
          ))}
          {matches.length > 5 ? (
            <TouchableOpacity onPress={() => setShowAllMatches((v) => !v)} hitSlop={8} style={{ alignItems: "center", paddingVertical: 6 }}>
              <Text style={{ color: K.accent, fontSize: 14, fontWeight: "700" }}>
                {showAllMatches ? "Thu gọn" : `Xem tất cả (${matches.length}${totalMatches > matches.length ? "+" : ""})`}
              </Text>
            </TouchableOpacity>
          ) : null}
        </>
      )}

      {isMember ? (
        <KButton title="Ghi kết quả trận" variant="volt" size="lg" onPress={() => setShowForm(true)} style={{ marginTop: 12 }} />
      ) : null}

      <RecordSheet clubId={id} visible={showForm} onClose={() => setShowForm(false)} />
    </View>
  );
}
