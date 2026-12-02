import TournamentSponsors from "@/components/tournament/TournamentSponsors";
import RefereeTrainingBanner from "@/components/referee/RefereeTrainingBanner";
import { useFeatureFlags } from "@/hooks/useFeatureFlags";
import { t } from "@/utils/i18n";
import { IS_V3, IS_V3_LIGHT, sk, useUiVersion } from "@/hooks/uiVersion";
/* eslint-disable react/prop-types */
// app/tournament/[id]/index.jsx
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  RefreshControl,
  useColorScheme,
  useWindowDimensions,
  Animated,
  Easing,
  Platform,
  Linking,
} from "react-native";
import { Text } from "@/components/ui/i18nText";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Image as ExpoImage } from "expo-image";
import { normalizeUrl } from "@/utils/normalizeUri";

// Banner đầu trang AI (tạo từ poster ở backend, xem tournament.heroBanner) + bảng màu chữ hợp ảnh.
const heroRgba = (hex: string, a: number) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
  if (!m) return `rgba(0,0,0,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSelector } from "react-redux";
import {
  Ionicons,
  MaterialCommunityIcons,
  MaterialIcons,
} from "@expo/vector-icons";

import ResponsiveMatchViewer from "@/components/match/ResponsiveMatchViewer";
import TournamentGroupScreen from "@/components/tournaments/TournamentGroupScreen";
import {
  useGetTournamentQuery,
  useListPublicMatchesByTournamentQuery,
  useListTournamentBracketsQuery,
  useGetRegistrationsQuery,
} from "@/slices/tournamentsApiSlice";
import { useListMlpDualsQuery } from "@/slices/mlpApiSlice";
import {
  useListMySubscriptionsQuery,
  useSubscribeTopicMutation,
  useUnsubscribeTopicMutation,
} from "@/slices/subscriptionApiSlice";
import { useGetReviewSummaryQuery } from "@/slices/reviewApiSlice";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import OverviewHeroArt, { overviewHeading } from "@/components/tournament/OverviewHeroArt";
import {
  getMatchCourtStationName,
  getPairDisplayName,
  normalizeMatchDisplay,
} from "@/utils/matchDisplay";
import { withTournamentKey } from "@/components/tournaments/withTournamentKey";

/* -------------------- helpers (nhẹ, đủ dùng cho overview) -------------------- */
// Nhóm Zalo cộng đồng — fallback khi giải chưa đặt link Zalo riêng.
const DEFAULT_ZALO_GROUP = "https://zalo.me/g/yarnhm129";

const clamp = (v, min, max) => Math.max(min, Math.min(max, v || 0));
const isLive = (m) =>
  ["live", "ongoing", "playing", "inprogress"].includes(
    String(m?.status || "").toLowerCase()
  );
const isFinished = (m) => String(m?.status || "").toLowerCase() === "finished";
// Giải đang diễn ra / đã kết thúc (theo status, không có thì theo ngày bắt đầu) → có lối tắt "Video giải đấu".
const tournamentHasStarted = (t) => {
  const s = String(t?.status || "").toLowerCase();
  if (s === "ongoing" || s === "finished") return true;
  if (s === "upcoming") return false;
  const st = t?.startDate ? new Date(t.startDate).getTime() : NaN;
  return Number.isFinite(st) && Date.now() >= st;
};
const isScheduled = (m) =>
  [
    "scheduled",
    "upcoming",
    "pending",
    "queued",
    "assigning",
    "assigned",
  ].includes(String(m?.status || "").toLowerCase());

function orderKey(m) {
  const bo = m?.bracket?.order ?? 9999;
  const r = m?.round ?? 9999;
  const o = m?.order ?? 9999;
  const codeNum =
    typeof m?.code === "string" ? Number(m.code.replace(/[^\d]/g, "")) : 9999;
  const ts = m?.createdAt ? new Date(m.createdAt).getTime() : 9e15;
  return [bo, r, o, codeNum, ts];
}
function pairToName(pair, source) {
  return getPairDisplayName(pair, source) || null;
}
function seedToName(seed) {
  return seed?.label || null;
}
function teamNameFrom(m, side) {
  if (!m) return "TBD";
  const pair = side === "A" ? m.pairA : m.pairB;
  const seed = side === "A" ? m.seedA : m.seedB;
  return pairToName(pair, m) || seedToName(seed) || "TBD";
}
function scoreText(m) {
  if (typeof m?.scoreText === "string" && m.scoreText.trim())
    return m.scoreText.trim();
  if (Array.isArray(m?.gameScores) && m.gameScores.length) {
    return m.gameScores.map((s) => `${s?.a ?? 0}-${s?.b ?? 0}`).join(", ");
  }
  return "";
}
function courtNameOf(m) {
  const stationName = getMatchCourtStationName(m);
  if (stationName) return stationName;
  return (
    (m?.courtName && m.courtName.trim()) ||
    m?.court?.name ||
    m?.courtLabel ||
    "Chưa phân sân"
  );
}

/* ----- quyền (copy logic nhẹ từ schedule để hiện nút Manage/Referee) ----- */
const _idsFromList = (list) => {
  if (!list) return [];
  const arr = Array.isArray(list) ? list : [list];
  return arr
    .map((x) => String(x?.user?._id ?? x?.user ?? x?._id ?? x?.id ?? x).trim())
    .filter(Boolean);
};
const _hasMe = (list, me) => {
  if (!me?._id) return false;
  const my = String(me._id);
  return _idsFromList(list).includes(my);
};
const isAdminUser = (me) =>
  !!(
    me?.isAdmin ||
    me?.role === "admin" ||
    (Array.isArray(me?.roles) && me.roles.includes("admin"))
  );
const isManagerOfTournament = (tour, me) => {
  if (!tour || !me?._id) return false;
  const my = String(me._id);
  const createdBy = String(tour?.createdBy?._id ?? tour?.createdBy ?? "");
  if (createdBy && createdBy === my) return true;
  if (tour?.isManager) return true;
  if (_hasMe(tour?.managers, me)) return true;
  if (_hasMe(tour?.admins, me)) return true;
  if (_hasMe(tour?.organizers, me)) return true;
  return false;
};
const isRefereeOfTournament = (tour, matches, me) => {
  if (!me?._id) return false;
  if (_hasMe(tour?.referees, me)) return true;
  if (_hasMe(tour?.judges, me)) return true;
  if (_hasMe(tour?.scorers, me)) return true;
  if (Array.isArray(matches)) {
    for (const m of matches) {
      const raw = m?.referees ?? m?.referee ?? m?.judges ?? [];
      const arr = Array.isArray(raw) ? raw : [raw];
      const ids = _idsFromList(arr);
      if (ids.includes(String(me._id))) return true;
    }
  }
  return false;
};

/* -------------------- theme tokens -------------------- */
function useTokens() {
  const scheme = useColorScheme() ?? "light";
  // V3 Fresh: bố cục của V2, bảng màu sáng.
  const v2 = useUiVersion() === "v2" || IS_V3;
  const dark = (v2 && !IS_V3_LIGHT) || scheme === "dark";
  return useMemo(
    () => ({
      scheme,
      dark, v2,
      bg: v2 ? sk("#041329", "#F2F6FC") : dark ? "#0b0d10" : "#f5f8fa",
      card: v2 ? sk("#082138", "#FFFFFF") : dark ? "#12151a" : "#ffffff",
      soft: v2 ? sk("#0C2945", "#F5F8FD") : dark ? "#1a1f26" : "#f1f5f9",
      border: v2 ? sk("#174A6C", "rgba(16,42,92,0.10)") : dark ? "#2a313a" : "#e2e8f0",
      text: v2 ? sk("#F0F6FF", "#0B1B3A") : dark ? "#eef2f7" : "#0f172a",
      sub: v2 ? sk("#A9C2D9", "#243450") : dark ? "#cbd5e1" : "#475569",
      muted: v2 ? sk("#94B3D0", "#5F6F8A") : dark ? "#94a3b8" : "#64748b",
      tint: v2 ? sk("#12C8EC", "#1466F2") : dark ? "#63b3ed" : "#2563eb",

      live: "#e65100",
      ok: dark ? "#4ade80" : "#16a34a",
      warn: dark ? "#facc15" : "#ca8a04",
      err: dark ? "#f87171" : "#dc2626",

      gradA: v2 ? sk("#093453", "#2F8BFF") : dark ? "#0b2a4a" : "#1d4ed8",
      gradB: v2 ? sk("#041329", "#1466F2") : dark ? "#0a1626" : "#0b3aa6",

      skel: dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
      shadow: {
        shadowColor: sk("#000", "#1B3A7A"),
        shadowOpacity: v2 ? sk(0, 0.09) : dark ? 0.32 : 0.08,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 6 },
        elevation: v2 ? sk(0, 3) : 3,
      },
    }),
    [scheme, v2]
  );
}

/* -------------------- UI bits -------------------- */
function Pill({ icon, text, color, bg, bd }) {
  return (
    <View style={[S.pill, { backgroundColor: bg, borderColor: bd }]}>
      {!!icon && <View style={{ marginRight: 6 }}>{icon}</View>}
      <Text style={[S.pillText, { color }]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

function StatCard({ icon, label, value, hint, tone, T }) {
  const toneMap = {
    blue: { c: T.tint, bg: T.dark ? "rgba(99,179,237,0.12)" : "#e6f0ff" },
    orange: { c: T.live, bg: T.dark ? "rgba(230,81,0,0.14)" : "#fff2e8" },
    green: { c: T.ok, bg: T.dark ? "rgba(74,222,128,0.12)" : "#ecfdf5" },
    gray: { c: T.muted, bg: T.soft },
  };
  const toneObj = toneMap[tone] || toneMap.gray;

  return (
    <View
      testID={`overview-stat-${label}`}
      style={[
        S.statCard,
        T.v2 && O.statCard,
        { backgroundColor: T.card, borderColor: T.border, ...T.shadow },
      ]}
    >
      <View style={[S.statIcon, { backgroundColor: toneObj.bg }, T.v2 && O.statIcon]}>
        {React.cloneElement(icon, { size: T.v2 ? 22 : 18, color: toneObj.c })}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[S.statLabel, { color: T.muted }, T.v2 && O.statLabel]} numberOfLines={T.v2 ? 2 : 1}>
          {label}
        </Text>
        <Text style={[S.statValue, { color: T.text }, T.v2 && O.statValue]} numberOfLines={1}>
          {String(value)}
        </Text>
        {!!hint && (
          <Text style={[S.statHint, { color: T.sub }, T.v2 && O.statHint]} numberOfLines={T.v2 ? 2 : 1}>
            {hint}
          </Text>
        )}
      </View>
    </View>
  );
}

function MiniMatchRow({ m, T, onOpen }) {
  const a = teamNameFrom(m, "A");
  const b = teamNameFrom(m, "B");
  const score = scoreText(m);
  const live = isLive(m);

  return (
    <Pressable
      onPress={() => onOpen?.(m._id)}
      style={({ pressed }) => [
        S.mRow,
        {
          backgroundColor: T.card,
          borderColor: T.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={[S.mCode, { color: T.muted }]} numberOfLines={1}>
            {m.code || "Trận"}
          </Text>
          {live ? (
            <Pill
              icon={
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: "#fff",
                  }}
                />
              }
              text="LIVE"
              color="#fff"
              bg={T.live}
              bd={T.live}
            />
          ) : isFinished(m) ? (
            <Pill
              icon={<MaterialIcons name="check" size={12} color={T.text} />}
              text="KẾT THÚC"
              color={T.text}
              bg={T.soft}
              bd={T.border}
            />
          ) : (
            <Pill
              icon={<MaterialIcons name="schedule" size={12} color={T.muted} />}
              text="SẮP DIỄN RA"
              color={T.muted}
              bg="transparent"
              bd={T.border}
            />
          )}
        </View>

        <Text style={[S.mTeam, { color: T.text }]} numberOfLines={1}>
          {a}
        </Text>
        <Text style={[S.mTeam, { color: T.text }]} numberOfLines={1}>
          {b}
        </Text>

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            marginTop: 6,
          }}
        >
          <MaterialCommunityIcons name="tennis" size={14} color={T.muted} />
          <Text style={[S.mMeta, { color: T.sub }]} numberOfLines={1}>
            {courtNameOf(m)}
          </Text>
        </View>
      </View>

      <View
        style={{ alignItems: "flex-end", justifyContent: "center", width: 92 }}
      >
        <Text
          style={[S.mScore, { color: live ? T.live : T.text }]}
          numberOfLines={2}
        >
          {score ? score.replace(/, /g, " - ") : "vs"}
        </Text>
        <Ionicons
          name="chevron-forward"
          size={18}
          color={T.muted}
          style={{ marginTop: 8 }}
        />
      </View>
    </Pressable>
  );
}

/* skeleton nhẹ */
function Pulse({ T, style }) {
  const op = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(op, {
          toValue: 0.9,
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(op, {
          toValue: 0.45,
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [op]);

  return (
    <Animated.View
      style={[
        { backgroundColor: T.skel, opacity: op, borderRadius: 12 },
        style,
      ]}
    />
  );
}

function OverviewSkeleton({ T, insets }) {
  return (
    <View style={{ flex: 1, backgroundColor: T.bg }}>
      <View
        style={{
          height: 190 + insets.top,
          paddingTop: insets.top + 12,
          paddingHorizontal: 16,
        }}
      >
        <Pulse T={T} style={{ height: 150, borderRadius: 18 }} />
      </View>
      <View style={{ paddingHorizontal: 16, marginTop: -34 }}>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pulse T={T} style={{ flex: 1, height: 74 }} />
          <Pulse T={T} style={{ flex: 1, height: 74 }} />
        </View>
        <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
          <Pulse T={T} style={{ flex: 1, height: 74 }} />
          <Pulse T={T} style={{ flex: 1, height: 74 }} />
        </View>
        <View style={{ marginTop: 14 }}>
          <Pulse T={T} style={{ height: 18, width: 180, borderRadius: 9 }} />
          <Pulse
            T={T}
            style={{ height: 120, marginTop: 10, borderRadius: 16 }}
          />
        </View>
      </View>
    </View>
  );
}

/* -------------------- main -------------------- */
// /tournament/<mã nhóm> (vd "thanhnamtour3", không phải id 24 hex) → trang nhóm giải.
const HEX24 = /^[0-9a-f]{24}$/i;
function TournamentOverviewScreen() {
  const { id } = useLocalSearchParams();
  const raw = String(Array.isArray(id) ? id[0] : id || "");
  if (raw && !HEX24.test(raw)) return <TournamentGroupScreen slug={raw.toLowerCase()} />;
  return <TournamentOverviewInner />;
}

function TournamentOverviewInner() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const T = useTokens();

  const me = useSelector((s) => s.auth?.userInfo || null);

  const {
    data: tournament,
    isLoading: tLoading,
    error: tError,
    refetch: refetchTournament,
  } = useGetTournamentQuery(id);

  const {
    data: matchesResp,
    isLoading: mLoading,
    error: mError,
    refetch: refetchMatches,
  } = useListPublicMatchesByTournamentQuery({
    tid: id,
  });

  const {
    data: brackets = [],
    isLoading: bLoading,
    error: bError,
    refetch: refetchBrackets,
  } = useListTournamentBracketsQuery(id, {
    refetchOnMountOrArgChange: false,
    refetchOnFocus: false,
    refetchOnReconnect: false,
  });

  const isMlpTour =
    String((tournament as any)?.tournamentMode || "").toLowerCase() === "mlp";
  const { data: mlpDualsResp } = useListMlpDualsQuery(
    { tourId: id },
    { skip: !isMlpTour || !id },
  );

  const {
    data: regs = [],
    error: rError,
    refetch: refetchRegs,
  } = useGetRegistrationsQuery(id);

  const loading = tLoading || mLoading || bLoading;
  const matches = useMemo(
    () =>
      (Array.isArray(matchesResp?.list) ? matchesResp.list : []).map((m) =>
        normalizeMatchDisplay(m, tournament)
      ),
    [matchesResp?.list, tournament]
  );

  const admin = useMemo(() => isAdminUser(me), [me]);
  const manager = useMemo(
    () => isManagerOfTournament(tournament, me) || admin,
    [tournament, me, admin]
  );
  const referee = useMemo(
    () => isRefereeOfTournament(tournament, matches, me),
    [tournament, matches, me]
  );

  const allSorted = useMemo(() => {
    const arr = [...matches];
    arr.sort((a, b) => {
      const ak = orderKey(a);
      const bk = orderKey(b);
      for (let i = 0; i < ak.length; i++)
        if (ak[i] !== bk[i]) return ak[i] - bk[i];
      return 0;
    });
    return arr;
  }, [matches]);

  const liveMatches = useMemo(
    () => allSorted.filter(isLive).slice(0, 4),
    [allSorted]
  );
  const nextMatches = useMemo(
    () => allSorted.filter((m) => !isLive(m) && !isFinished(m)).slice(0, 5),
    [allSorted]
  );

  // MLP không dùng collection `brackets` — dựng "virtual brackets" từ pools + knockout
  const mlpBrackets = useMemo(() => {
    if (!isMlpTour) return [];
    const items = Array.isArray((mlpDualsResp as any)?.items)
      ? (mlpDualsResp as any).items
      : [];
    const pools = new Set<string>();
    let hasKo = false;
    for (const d of items) {
      if (d?.phase === "group" && d?.poolKey) pools.add(String(d.poolKey));
      if (d?.phase === "knockout") hasKo = true;
    }
    const out = Array.from(pools)
      .sort()
      .map((k, i) => ({ id: `pool-${k}`, name: `Bảng ${k}`, order: i }));
    if (hasKo) out.push({ id: "ko", name: "Vòng knockout", order: 100 });
    return out;
  }, [isMlpTour, mlpDualsResp]);

  const bracketQuick = useMemo(() => {
    if (isMlpTour) return mlpBrackets.slice(0, 8);
    const list = Array.isArray(brackets) ? brackets : [];
    return list.slice(0, 8).map((b) => ({
      id: String(b?._id || ""),
      name: b?.name || "Bracket",
      order: b?.order ?? 9999,
    }));
  }, [isMlpTour, mlpBrackets, brackets]);

  // Tổng số bracket (dùng cho badge "N bracket")
  const bracketsCount = isMlpTour
    ? mlpBrackets.length
    : Array.isArray(brackets)
      ? brackets.length
      : 0;

  const stats = useMemo(() => {
    const total = allSorted.length;
    const live = allSorted.filter(isLive).length;
    const finished = allSorted.filter(isFinished).length;
    const upcoming = allSorted.filter(
      (m) => !isLive(m) && !isFinished(m)
    ).length;

    const courtsMap = new Map();
    allSorted.forEach((m) => {
      const c = courtNameOf(m);
      if (!courtsMap.has(c)) courtsMap.set(c, { name: c, live: 0, queued: 0 });
      const obj = courtsMap.get(c);
      if (isLive(m)) obj.live += 1;
      else if (!isFinished(m)) obj.queued += 1;
    });
    const courts = Array.from(courtsMap.values());
    const courtsTotal = courts.length;
    const courtsLive = courts.filter((x) => x.live > 0).length;

    const regTotal = Array.isArray(regs) ? regs.length : 0;
    const paidCount = Array.isArray(regs)
      ? regs.filter(
          (r) => String(r?.payment?.status || "").toLowerCase() === "paid"
        ).length
      : 0;

    const donePct = total > 0 ? Math.round((finished / total) * 100) : 0;

    return {
      total,
      live,
      finished,
      upcoming,
      courtsTotal,
      courtsLive,
      regTotal,
      paidCount,
      bracketCount: bracketsCount,
      donePct,
    };
  }, [allSorted, regs, bracketsCount]);

  const errorMsg =
    (tError && (tError.data?.message || tError.error)) ||
    (mError && (mError.data?.message || mError.error)) ||
    (bError && (bError.data?.message || bError.error)) ||
    (rError && (rError.data?.message || rError.error));

  const [viewerOpen, setViewerOpen] = useState(false);
  const [selectedMatchId, setSelectedMatchId] = useState(null);

  const openViewer = useCallback((mid) => {
    setSelectedMatchId(mid);
    setViewerOpen(true);
  }, []);
  const closeViewer = useCallback(() => {
    setViewerOpen(false);
    setSelectedMatchId(null);
  }, []);

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    try {
      setRefreshing(true);
      await Promise.all([
        refetchTournament(),
        refetchMatches(),
        refetchBrackets(),
        refetchRegs(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [refetchTournament, refetchMatches, refetchBrackets, refetchRegs]);

  const fmtDate = useCallback(
    (d) => (d ? new Date(d).toLocaleDateString("vi-VN") : "—"),
    []
  );
  const dateRange = useMemo(() => {
    const a = tournament?.startDate;
    const b = tournament?.endDate;
    if (a && b) return `${fmtDate(a)} – ${fmtDate(b)}`;
    return fmtDate(a) || fmtDate(b);
  }, [tournament, fmtDate]);

  // countdown (ưu tiên registrationDeadline, fallback startDate)
  const deadline = tournament?.registrationDeadline || tournament?.startDate;
  const [countdown, setCountdown] = useState("");
  useEffect(() => {
    if (!deadline) return;
    const target = new Date(deadline).getTime();
    if (!Number.isFinite(target)) return;

    const tick = () => {
      const now = Date.now();
      const diff = target - now;
      if (diff <= 0) {
        setCountdown("Đã tới hạn");
        return;
      }
      const d = Math.floor(diff / (1000 * 60 * 60 * 24));
      const h = Math.floor((diff / (1000 * 60 * 60)) % 24);
      const m = Math.floor((diff / (1000 * 60)) % 60);
      setCountdown(`${d}d ${h}h ${m}m`);
    };
    tick();
    const itv = setInterval(tick, 30 * 1000);
    return () => clearInterval(itv);
  }, [deadline]);

  const go = useCallback(
    (pathname) => router.push({ pathname, params: { id } }),
    [router, id]
  );

  // ── Theo dõi giải (subscription) + tổng hợp đánh giá ──
  const { data: mySubs } = useListMySubscriptionsQuery(undefined, { skip: !me });
  const [subscribeTopic] = useSubscribeTopicMutation();
  const [unsubscribeTopic] = useUnsubscribeTopicMutation();
  const isFollowing = useMemo(
    () =>
      Array.isArray(mySubs) &&
      mySubs.some(
        (s) =>
          s.topicType === "tournament" && String(s.topicId) === String(id)
      ),
    [mySubs, id]
  );
  const toggleFollow = useCallback(async () => {
    if (!me) {
      router.push("/login");
      return;
    }
    try {
      if (isFollowing) {
        await unsubscribeTopic({ topicType: "tournament", topicId: id }).unwrap();
      } else {
        await subscribeTopic({ topicType: "tournament", topicId: id }).unwrap();
      }
    } catch (_) {
      /* best effort */
    }
  }, [me, isFollowing, id, router, subscribeTopic, unsubscribeTopic]);

  const { data: reviewSummary } = useGetReviewSummaryQuery(
    { targetType: "tournament", targetId: id },
    { skip: !id }
  );

  const heading = useMemo(() => overviewHeading(tournament?.name), [tournament?.name]);
  const titleEnd = heading.title.match(/^(.*\s)(\d+)$/);
  const featureOn = useFeatureFlags();
  const heroBannerUri =
    featureOn("heroBanner") && (tournament as any)?.heroBanner?.url && (tournament as any)?.heroBanner?.palette
      ? normalizeUrl((tournament as any).heroBanner.url)
      : "";
  const hp: any = heroBannerUri ? (tournament as any).heroBanner.palette : null;
  const col2 = width >= 900;

  if (loading && !tournament) return <OverviewSkeleton T={T} insets={insets} />;

  return (
    <BottomSheetModalProvider>
      <Stack.Screen
        options={{
          title: t("Tổng quan giải đấu"),
          headerStyle: { backgroundColor: T.v2 ? sk("#061D33", "#FFFFFF") : T.card },
          headerTitleStyle: { color: T.text, ...(T.v2 ? { fontSize: 18, fontWeight: "800" } : {}) },
          ...(T.v2 ? { headerTitleAlign: "center", headerRight: () => null } : {}),
          headerShadowVisible: false,
          headerLeft: () => (
            <Pressable
              accessibilityRole="button" accessibilityLabel="Quay lại"
              onPress={() => router.back()}
              hitSlop={12}
              style={T.v2 ? O.headerBack : { paddingHorizontal: 6, paddingVertical: 4 }}
            >
              <Ionicons name="chevron-back" size={24} color={T.text} />
            </Pressable>
          ),
        }}
      />

      <View style={{ flex: 1, backgroundColor: T.bg }}>
        {!!errorMsg && !loading ? (
          <View style={{ padding: 12 }}>
            <View
              style={[
                S.alertErr,
                {
                  borderColor: T.err,
                  backgroundColor: T.dark
                    ? "rgba(248,113,113,0.12)"
                    : "#fee2e2",
                },
              ]}
            >
              <Text style={{ color: T.err, fontWeight: "700" }}>
                {String(errorMsg)}
              </Text>
            </View>
          </View>
        ) : null}

        <ScrollView
          testID="tournament-overview-scroll"
          contentContainerStyle={[{ paddingBottom: 24 }, T.v2 && { width: "100%", maxWidth: 1100, alignSelf: "center", paddingBottom: Math.max(insets.bottom, 12) + 16 }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
            />
          }
        >
          {/* HERO */}
          <LinearGradient
            colors={hp ? [hp.scrim, hp.scrim] : [T.gradA, T.gradB]}
            style={[S.hero, { paddingTop: insets.top + 12 }, T.v2 && O.hero, hp && { overflow: "hidden" }]}
          >
            {hp ? (
              <>
                <ExpoImage
                  source={{ uri: heroBannerUri }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  contentPosition="right"
                  transition={200}
                  cachePolicy="memory-disk"
                />
                <LinearGradient
                  pointerEvents="none"
                  colors={[heroRgba(hp.scrim, 0.35), heroRgba(hp.scrim, 0.75), heroRgba(hp.scrim, 0.92)]}
                  locations={[0, 0.45, 1]}
                  style={StyleSheet.absoluteFill}
                />
              </>
            ) : T.v2 ? <OverviewHeroArt /> : null}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <View style={[S.heroBadge, T.v2 && O.heroBadge, hp && { backgroundColor: hp.accent, borderColor: hp.accent }]}>
                <MaterialCommunityIcons
                  name="trophy-variant"
                  size={16}
                  color={hp ? hp.onAccent : "#fff"}
                />
                <Text style={[S.heroBadgeText, hp && { color: hp.onAccent }]} numberOfLines={1}>
                  {tournament?.eventType?.toLowerCase?.().includes("single")
                    ? "GIẢI ĐƠN"
                    : "GIẢI ĐÔI"}
                </Text>
              </View>

              {!!deadline && !!countdown && (
                <View
                  style={[
                    S.heroCountdown,
                    T.v2 && O.heroCountdown,
                    { borderColor: "rgba(255,255,255,0.25)" },
                  ]}
                >
                  <Ionicons name="time-outline" size={14} color="#fff" />
                  <Text style={S.heroCountdownText} numberOfLines={1}>
                    {countdown}
                  </Text>
                </View>
              )}
            </View>

            <Text testID="tournament-overview-title" style={[S.heroTitle, T.v2 && O.heroTitle, hp && { color: hp.text }]} numberOfLines={T.v2 ? undefined : 2}>
              {T.v2 ? titleEnd ? <>{titleEnd[1]}<Text style={{ color: hp ? hp.accent : sk(T.tint, "#C5F433") }}>{titleEnd[2]}</Text></> : heading.title : tournament?.name || "Giải đấu"}
            </Text>
            {T.v2 && !!heading.category ? <View style={[O.category, hp && { backgroundColor: hp.chipBg }]}><Text style={[O.categoryText, hp && { color: hp.text }]}>{heading.category}</Text></View> : null}

            <View style={{ marginTop: 10, gap: 8 }}>
              {T.v2 ? (<View
                style={{ flexDirection: "row", gap: 8, alignItems: "center" }}
              >
                <Ionicons name="calendar" size={14} color={hp ? hp.text : "#fff"} />
                <Text style={[S.heroMeta, T.v2 && O.heroDate, hp && { color: hp.text }]} numberOfLines={T.v2 ? undefined : 1}>
                  {dateRange}
                </Text>
              </View>) : null}
              {!!tournament?.location && (
                <View
                  style={{
                    flexDirection: "row",
                    gap: 8,
                    alignItems: "flex-start",
                  }}
                >
                  <Ionicons
                    name="location"
                    size={14}
                    color={hp ? hp.text : "#fff"}
                    style={{ marginTop: 2 }}
                  />
                  <Text style={[S.heroMeta, T.v2 && O.heroLocation, hp && { color: hp.textMuted }]} numberOfLines={T.v2 ? undefined : 2}>
                    {tournament.location}
                  </Text>
                </View>
              )}

              {!T.v2 ? (<View
                style={{ flexDirection: "row", gap: 8, alignItems: "center" }}
              >
                <Ionicons name="calendar" size={14} color={hp ? hp.text : "#fff"} />
                <Text style={[S.heroMeta, T.v2 && O.heroDate, hp && { color: hp.text }]} numberOfLines={T.v2 ? undefined : 1}>
                  {dateRange}
                </Text>
              </View>) : null}
            </View>

            {/* shortcuts */}
            <View testID="tournament-overview-shortcuts" style={[S.shortcutsWrap, { marginTop: 14 }, T.v2 && O.shortcutsWrap]}>
              <Pressable
                testID="overview-shortcut-schedule" accessibilityRole="button" accessibilityLabel="Lịch"
                onPress={() => go("/tournament/[id]/schedule")}
                style={({ pressed }) => [
                  S.shortcut,
                  T.v2 && O.shortcut,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <View style={[S.shortcutIcon, T.v2 && O.shortcutIcon]}>
                  <MaterialIcons name="event-note" size={T.v2 ? 23 : 18} color={sk("#fff", "#1466F2")} />
                </View>
                <Text numberOfLines={T.v2 ? undefined : 2} style={[S.shortcutText, T.v2 && O.shortcutText]}>Lịch</Text>
              </Pressable>

              <Pressable
                testID="overview-shortcut-bracket" accessibilityRole="button" accessibilityLabel="Sơ đồ"
                onPress={() => go("/tournament/[id]/bracket")}
                style={({ pressed }) => [
                  S.shortcut,
                  T.v2 && O.shortcut,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <View style={[S.shortcutIcon, T.v2 && O.shortcutIcon]}>
                  <MaterialCommunityIcons
                    name="tournament"
                    size={T.v2 ? 23 : 18}
                    color={sk("#fff", "#1466F2")}
                  />
                </View>
                <Text numberOfLines={T.v2 ? undefined : 2} style={[S.shortcutText, T.v2 && O.shortcutText]}>Sơ đồ</Text>
              </Pressable>

              {(tournament as any)?.tournamentMode === "mlp" && (
                <Pressable
                  onPress={() => go("/tournament/[id]/mlp/duals")}
                  style={({ pressed }) => [
                    S.shortcut,
                    T.v2 && O.shortcut,
                    { opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <View
                    style={[
                      S.shortcutIcon,
                      { backgroundColor: "#F59E0B" },
                      T.v2 && O.shortcutIcon,
                    ]}
                  >
                    <MaterialCommunityIcons
                      name="shield-star"
                      size={T.v2 ? 23 : 18}
                      color={sk("#fff", "#D97706")}
                    />
                  </View>
                  <Text numberOfLines={T.v2 ? undefined : 2} style={[S.shortcutText, T.v2 && O.shortcutText]}>MLP</Text>
                </Pressable>
              )}

              {/* NOTE: nếu route đăng ký của bạn khác, đổi pathname ở đây */}
              <Pressable
                testID="overview-shortcut-register" accessibilityRole="button" accessibilityLabel="Đăng ký"
                onPress={() => go("/tournament/[id]/register")}
                style={({ pressed }) => [
                  S.shortcut,
                  T.v2 && O.shortcut,
                  T.v2 && O.shortcutPrimary,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <View style={[S.shortcutIcon, T.v2 && O.shortcutIcon]}>
                  <Ionicons name="create-outline" size={T.v2 ? 23 : 18} color={T.v2 ? sk("#032139", "#12300A") : "#fff"} />
                </View>
                <Text numberOfLines={T.v2 ? undefined : 2} style={[S.shortcutText, T.v2 && O.shortcutText, T.v2 && { color: sk("#032139", "#12300A") }]}>Đăng ký</Text>
              </Pressable>

              <Pressable
                testID="overview-shortcut-zalo" accessibilityRole="button" accessibilityLabel="Nhóm Zalo"
                onPress={() =>
                  Linking.openURL(
                    String(
                      (tournament as any)?.zaloGroupUrl || DEFAULT_ZALO_GROUP
                    )
                  )
                }
                style={({ pressed }) => [
                  S.shortcut,
                  T.v2 && O.shortcut,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <View style={[S.shortcutIcon, { backgroundColor: "#0068FF" }, T.v2 && O.shortcutIcon]}>
                  <Ionicons name="chatbubbles" size={T.v2 ? 23 : 18} color={T.v2 ? "#168CFA" : "#fff"} />
                </View>
                <Text numberOfLines={T.v2 ? undefined : 2} style={[S.shortcutText, T.v2 && O.shortcutText]}>Nhóm Zalo</Text>
              </Pressable>

              {featureOn("photoAlbum") && Array.isArray((tournament as any)?.photoAlbums) &&
              (tournament as any).photoAlbums.some((a: any) => a?.url) ? (
                <Pressable
                  testID="overview-shortcut-album" accessibilityRole="button" accessibilityLabel="Album ảnh"
                  onPress={() => go("/tournament/[id]/album")}
                  style={({ pressed }) => [
                    S.shortcut,
                    T.v2 && O.shortcut,
                    { opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <View style={[S.shortcutIcon, { backgroundColor: "#EC4899" }, T.v2 && O.shortcutIcon]}>
                    <Ionicons name="images" size={T.v2 ? 23 : 18} color={T.v2 ? sk("#F472B6", "#DB2777") : "#fff"} />
                  </View>
                  <Text numberOfLines={T.v2 ? undefined : 2} style={[S.shortcutText, T.v2 && O.shortcutText]}>Album ảnh</Text>
                </Pressable>
              ) : null}

              {/* Video giải đấu: các trận đã live / có video — hiện khi giải đã bắt đầu */}
              {tournamentHasStarted(tournament) ? (
                <Pressable
                  testID="overview-shortcut-videos" accessibilityRole="button" accessibilityLabel="Video giải đấu"
                  onPress={() => go("/tournament/[id]/videos")}
                  style={({ pressed }) => [
                    S.shortcut,
                    T.v2 && O.shortcut,
                    { opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <View style={[S.shortcutIcon, { backgroundColor: "#E11D48" }, T.v2 && O.shortcutIcon]}>
                    <Ionicons name="videocam" size={T.v2 ? 23 : 18} color={T.v2 ? sk("#FB7185", "#E11D48") : "#fff"} />
                  </View>
                  <Text numberOfLines={T.v2 ? undefined : 2} style={[S.shortcutText, T.v2 && O.shortcutText]}>Video giải đấu</Text>
                </Pressable>
              ) : null}

              <Pressable
                testID="overview-shortcut-reviews" accessibilityRole="button" accessibilityLabel="Đánh giá"
                onPress={() => go("/tournament/[id]/reviews")}
                style={({ pressed }) => [
                  S.shortcut,
                  T.v2 && O.shortcut,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <View style={[S.shortcutIcon, { backgroundColor: "#F59E0B" }, T.v2 && O.shortcutIcon]}>
                  <Ionicons name="star" size={T.v2 ? 23 : 18} color={T.v2 ? sk("#FFBB15", "#F59E0B") : "#fff"} />
                </View>
                <Text numberOfLines={T.v2 ? undefined : 2} style={[S.shortcutText, T.v2 && O.shortcutText]}>
                  {reviewSummary?.summary?.count
                    ? `Đánh giá ${reviewSummary.summary.avg?.toFixed(1)}★`
                    : "Đánh giá"}
                </Text>
              </Pressable>

              <Pressable
                onPress={toggleFollow}
                testID="overview-shortcut-follow" accessibilityRole="button" accessibilityLabel={isFollowing ? "Đang theo dõi" : "Theo dõi"}
                style={({ pressed }) => [
                  S.shortcut,
                  T.v2 && O.shortcut,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <View
                  style={[
                    S.shortcutIcon,
                    { backgroundColor: isFollowing ? "#22c55e" : "#6366f1" },
                    T.v2 && O.shortcutIcon,
                  ]}
                >
                  <Ionicons
                    name={isFollowing ? "notifications" : "notifications-outline"}
                    size={T.v2 ? 23 : 18}
                    color={T.v2 ? isFollowing ? sk("#4ADE80", "#16A34A") : sk("#9C67FF", "#7C3AED") : "#fff"}
                  />
                </View>
                <Text numberOfLines={T.v2 ? undefined : 2} style={[S.shortcutText, T.v2 && O.shortcutText]}>
                  {isFollowing ? "Đang theo dõi" : "Theo dõi"}
                </Text>
              </Pressable>
            </View>
          </LinearGradient>

          {/* STATS (overlap) */}
          <View testID="tournament-overview-stats" style={{ paddingHorizontal: 16, marginTop: T.v2 ? sk(0, 14) : -28 }}>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <StatCard
                  T={T}
                  tone="orange"
                  icon={<Ionicons name="radio" />}
                  label="Đang live"
                  value={stats.live}
                  hint={`${stats.courtsLive}/${stats.courtsTotal} sân có live`}
                />
              </View>
              <View style={{ flex: 1 }}>
                <StatCard
                  T={T}
                  tone="blue"
                  icon={<Ionicons name="list" />}
                  label="Tổng trận"
                  value={stats.total}
                  hint={`${stats.upcoming} sắp tới`}
                />
              </View>
            </View>

            <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
              <View style={{ flex: 1 }}>
                <StatCard
                  T={T}
                  tone="green"
                  icon={<Ionicons name="checkmark-done" />}
                  label="Đã xong"
                  value={stats.finished}
                  hint={`${stats.donePct}% tiến độ`}
                />
              </View>
              <View style={{ flex: 1 }}>
                <StatCard
                  T={T}
                  tone="gray"
                  icon={<Ionicons name="people" />}
                  label="Đăng ký"
                  value={`${stats.paidCount}/${stats.regTotal}`}
                  hint="đã thanh toán / tổng"
                />
              </View>
            </View>

            <TournamentSponsors id={typeof id === "string" ? id : ""} colors={{
            card: T.card, border: T.border, title: T.text, muted: T.sub, accent: T.tint,
          }} />

          {/* progress bar */}
            <View
              style={[
                S.progressWrap,
                T.v2 && O.progressWrap,
                { backgroundColor: T.card, borderColor: T.border, ...T.shadow },
              ]}
            >
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <Text style={{ color: T.text, fontWeight: "800", fontSize: T.v2 ? 18 : undefined }}>
                  Tiến độ giải
                </Text>
                <Text style={{ color: T.sub, fontWeight: "700" }}>
                  {stats.donePct}%
                </Text>
              </View>
              <View
                style={[
                  S.progressTrack,
                  { backgroundColor: T.soft, borderColor: T.border },
                ]}
              >
                <View
                  testID="overview-progress-fill"
                  style={[
                    S.progressFill,
                    {
                      width: `${clamp(stats.donePct, 0, 100)}%`,
                      backgroundColor:
                        stats.donePct >= 90
                          ? T.ok
                          : stats.donePct >= 50
                          ? T.tint
                          : T.live,
                    },
                  ]}
                />
              </View>

              <View
                style={{
                  flexDirection: "row",
                  gap: 8,
                  flexWrap: "wrap",
                  marginTop: 10,
                }}
              >
                <Pill
                  icon={
                    <MaterialCommunityIcons
                      name="stadium"
                      size={14}
                      color={T.text}
                    />
                  }
                  text={`${stats.courtsTotal} sân`}
                  color={T.text}
                  bg={T.soft}
                  bd={T.border}
                />
                <Pill
                  icon={
                    <MaterialCommunityIcons
                      name="tournament"
                      size={14}
                      color={T.text}
                    />
                  }
                  text={T.v2 && !stats.bracketCount ? "Chưa có bracket" : `${stats.bracketCount} bracket`}
                  color={T.text}
                  bg={T.soft}
                  bd={T.border}
                />
                {!!tournament?.registrationDeadline && (
                  <Pill
                    icon={
                      <Ionicons name="time-outline" size={14} color={T.text} />
                    }
                    text={`Hạn ĐK: ${fmtDate(tournament.registrationDeadline)}`}
                    color={T.text}
                    bg={T.soft}
                    bd={T.border}
                  />
                )}
              </View>
            </View>
          </View>

          {/* Giải tập huấn trọng tài (chỉ giải bật refereeTraining) */}
          <RefereeTrainingBanner tournament={tournament} />

          {/* CONTENT GRID */}
          <View style={{ paddingHorizontal: 16, marginTop: 14 }}>
            <View style={[col2 ? { flexDirection: "row", gap: 12 } : null]}>
              {/* LEFT */}
              <View style={[col2 ? { flex: 1 } : null]}>
                {/* LIVE NOW */}
                <View
                  style={[
                    S.block,
                    T.v2 && O.block,
                    {
                      backgroundColor: T.card,
                      borderColor: T.border,
                      ...T.shadow,
                    },
                  ]}
                >
                  <View style={[S.blockHead, T.v2 && O.blockHead]}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <MaterialCommunityIcons
                        name="lightning-bolt"
                        size={18}
                        color={T.live}
                      />
                      <Text style={[S.blockTitle, { color: T.text }, T.v2 && O.blockTitle]}>
                        Đang diễn ra
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => go("/tournament/[id]/schedule")}
                      style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }]}
                    >
                      <Text style={{ color: T.tint, fontWeight: "800" }}>
                        Xem tất cả
                      </Text>
                    </Pressable>
                  </View>

                  {liveMatches.length === 0 ? (
                    <Text style={{ color: T.sub, fontStyle: "italic" }}>
                      Hiện chưa có trận live.
                    </Text>
                  ) : (
                    <View style={{ gap: 10 }}>
                      {liveMatches.map((m) => (
                        <MiniMatchRow
                          key={m._id}
                          m={m}
                          T={T}
                          onOpen={openViewer}
                        />
                      ))}
                    </View>
                  )}
                </View>

                {/* NEXT UP */}
                <View
                  style={[
                    S.block,
                    T.v2 && O.block,
                    {
                      backgroundColor: T.card,
                      borderColor: T.border,
                      ...T.shadow,
                      marginTop: 12,
                    },
                  ]}
                >
                  <View style={[S.blockHead, T.v2 && O.blockHead]}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <Ionicons name="play-forward" size={18} color={T.tint} />
                      <Text style={[S.blockTitle, { color: T.text }, T.v2 && O.blockTitle]}>
                        Sắp tới
                      </Text>
                    </View>
                    <Text style={{ color: T.sub, fontWeight: "700" }}>
                      {nextMatches.length} trận
                    </Text>
                  </View>

                  {nextMatches.length === 0 ? (
                    <Text style={{ color: T.sub, fontStyle: "italic" }}>
                      Không còn trận sắp tới.
                    </Text>
                  ) : (
                    <View style={{ gap: 10 }}>
                      {nextMatches.map((m) => (
                        <MiniMatchRow
                          key={m._id}
                          m={m}
                          T={T}
                          onOpen={openViewer}
                        />
                      ))}
                    </View>
                  )}
                </View>
              </View>

              {/* RIGHT */}
              <View style={[col2 ? { flex: 1 } : { marginTop: 12 }]}>
                {/* BRACKETS QUICK */}
                <View
                  style={[
                    S.block,
                    T.v2 && O.block,
                    {
                      backgroundColor: T.card,
                      borderColor: T.border,
                      ...T.shadow,
                    },
                  ]}
                >
                  <View style={[S.blockHead, T.v2 && O.blockHead]}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <MaterialCommunityIcons
                        name="tournament"
                        size={18}
                        color={T.tint}
                      />
                      <Text style={[S.blockTitle, { color: T.text }, T.v2 && O.blockTitle]}>
                        Bracket
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => go("/tournament/[id]/bracket")}
                      style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }]}
                    >
                      <Text style={{ color: T.tint, fontWeight: "800" }}>
                        Mở sơ đồ
                      </Text>
                    </Pressable>
                  </View>

                  {bracketQuick.length === 0 ? (
                    <Text style={{ color: T.sub, fontStyle: "italic" }}>
                      Chưa có bracket.
                    </Text>
                  ) : (
                    <View
                      style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                    >
                      {bracketQuick.map((b) => (
                        <View
                          key={b.id}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 6,
                            borderRadius: 999,
                            backgroundColor: T.soft,
                            borderWidth: 1,
                            borderColor: T.border,
                          }}
                        >
                          <Text
                            style={{ color: T.text, fontWeight: "700" }}
                            numberOfLines={1}
                          >
                            {b.name}
                          </Text>
                        </View>
                      ))}
                      {bracketsCount > bracketQuick.length ? (
                        <Text style={{ color: T.sub, marginTop: 6 }}>
                          +{brackets.length - bracketQuick.length} bracket nữa…
                        </Text>
                      ) : null}
                    </View>
                  )}
                </View>

                {/* QUICK ACTIONS (public-safe) */}
                <View
                  style={[
                    S.block,
                    T.v2 && O.block,
                    {
                      backgroundColor: T.card,
                      borderColor: T.border,
                      ...T.shadow,
                      marginTop: 12,
                    },
                  ]}
                >
                  <View style={[S.blockHead, T.v2 && O.blockHead]}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <Ionicons name="flash-outline" size={18} color={T.warn} />
                      <Text style={[S.blockTitle, { color: T.text }, T.v2 && O.blockTitle]}>
                        Thao tác nhanh
                      </Text>
                    </View>
                  </View>

                  <View style={[{ gap: 10 }, T.v2 && O.quickList]}>
                    <Pressable
                      onPress={() => go("/tournament/[id]/schedule")}
                      style={({ pressed }) => [
                        S.actionRow,
                        T.v2 && O.quickRow,
                        {
                          borderColor: T.border,
                          backgroundColor: T.soft,
                          opacity: pressed ? 0.88 : 1,
                        },
                      ]}
                    >
                      <MaterialIcons
                        name="event-note"
                        size={18}
                        color={T.text}
                      />
                      <Text
                        style={{ color: T.text, fontWeight: "800", flex: 1 }}
                      >
                        Lịch thi đấu
                      </Text>
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={T.muted}
                      />
                    </Pressable>

                    <Pressable
                      onPress={() => go("/tournament/[id]/bracket")}
                      style={({ pressed }) => [
                        S.actionRow,
                        T.v2 && O.quickRow,
                        {
                          borderColor: T.border,
                          backgroundColor: T.soft,
                          opacity: pressed ? 0.88 : 1,
                        },
                      ]}
                    >
                      <MaterialCommunityIcons
                        name="tournament"
                        size={18}
                        color={T.text}
                      />
                      <Text
                        style={{ color: T.text, fontWeight: "800", flex: 1 }}
                      >
                        Sơ đồ bracket
                      </Text>
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={T.muted}
                      />
                    </Pressable>

                    {/* NOTE: đổi pathname nếu route đăng ký khác */}
                    <Pressable
                      onPress={() => go("/tournament/[id]/register")}
                      style={({ pressed }) => [
                        S.actionRow,
                        T.v2 && O.quickRow,
                        T.v2 && { borderBottomWidth: 0 },
                        {
                          borderColor: T.border,
                          backgroundColor: T.soft,
                          opacity: pressed ? 0.88 : 1,
                        },
                      ]}
                    >
                      <Ionicons
                        name="create-outline"
                        size={18}
                        color={T.text}
                      />
                      <Text
                        style={{ color: T.text, fontWeight: "800", flex: 1 }}
                      >
                        Đăng ký / Danh sách
                      </Text>
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={T.muted}
                      />
                    </Pressable>
                  </View>
                </View>
              </View>
            </View>
          </View>
        </ScrollView>

        {/* viewer bottomsheet */}
        <ResponsiveMatchViewer
          open={viewerOpen}
          matchId={selectedMatchId}
          onClose={closeViewer}
        />
      </View>
    </BottomSheetModalProvider>
  );
}

const S = StyleSheet.create({
  headerBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderRadius: 999,
  },
  headerBtnText: { marginLeft: 5, fontSize: 13, fontWeight: "700" },

  hero: {
    paddingHorizontal: 16,
    paddingBottom: 48,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
  },
  heroBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
  },
  heroBadgeText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 12,
    maxWidth: 140,
  },

  heroCountdown: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.18)",
    borderWidth: 1,
  },
  heroCountdownText: { color: "#fff", fontWeight: "900", fontSize: 12 },

  heroTitle: {
    marginTop: 14,
    color: "#fff",
    fontWeight: "900",
    fontSize: 22,
    lineHeight: 30,
    textShadowColor: "rgba(0,0,0,0.25)",
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
  },
  heroMeta: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 12,
    lineHeight: 18,
    opacity: 0.95,
  },

  shortcutsWrap: { flexDirection: "row", gap: 8, alignItems: "stretch" },
  shortcut: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(146,197,255,0.28)",
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 4,
    minHeight: 90,
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 8,
  },
  shortcutIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: "rgba(0,0,0,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  shortcutText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 11.5,
    lineHeight: 15,
    textAlign: "center",
  },

  statCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  statIcon: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  statLabel: { fontSize: 10, fontWeight: "900", textTransform: "uppercase" },
  statValue: { fontSize: 16, fontWeight: "900", marginTop: 2 },
  statHint: { fontSize: 10, fontWeight: "700", marginTop: 2 },

  progressWrap: {
    marginTop: 12,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  progressTrack: {
    marginTop: 10,
    height: 10,
    borderRadius: 999,
    borderWidth: 1,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
  },

  block: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  blockHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  blockTitle: { fontSize: 16, fontWeight: "900" },

  mRow: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    flexDirection: "row",
    gap: 12,
  },
  mCode: { fontSize: 12, fontWeight: "800" },
  mTeam: { fontSize: 14, fontWeight: "800", marginTop: 2 },
  mMeta: { fontSize: 12, fontWeight: "700" },
  mScore: { fontSize: 16, fontWeight: "900", textAlign: "right" },

  pill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillText: { fontSize: 11, fontWeight: "900" },

  actionRow: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  alertErr: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
});

// Giao diện V2 theo ảnh duyệt; style V1 ở S được giữ nguyên.
const O = StyleSheet.create({
  headerBack: { width: 40, height: 40, borderWidth: 1, borderColor: sk("#21577A", "rgba(16,42,92,0.10)"), borderRadius: 20, backgroundColor: sk("#082239", "#F5F8FD"), alignItems: "center", justifyContent: "center" },
  hero: { paddingTop: 12, paddingBottom: 16, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: "hidden" },
  heroBadge: { backgroundColor: sk("#123A59", "rgba(255,255,255,0.18)"), borderColor: sk("#246389", "rgba(255,255,255,0.30)") },
  heroCountdown: { backgroundColor: sk("#061E33", "rgba(11,42,107,0.30)"), borderColor: sk("#246389", "rgba(255,255,255,0.30)") },
  heroTitle: { fontSize: 25, lineHeight: 32, marginTop: 12, textTransform: "uppercase", textShadowRadius: 0 },
  category: { alignSelf: "flex-start", marginTop: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 18, backgroundColor: sk("#1A3E63", "rgba(255,255,255,0.18)"), maxWidth: "100%" },
  categoryText: { color: sk("#B9D9F2", "#FFFFFF"), fontWeight: "800", fontSize: 13, lineHeight: 19 },
  heroLocation: { flex: 1, minWidth: 0, fontSize: 12, lineHeight: 19, color: sk("#B4CCE2", "rgba(255,255,255,0.90)"), fontWeight: "500" },
  heroDate: { flexShrink: 1, fontSize: 13, lineHeight: 20 },
  shortcutsWrap: { flexWrap: "wrap", gap: 10, marginTop: 18 },
  shortcut: { flexBasis: "30%", flexGrow: 1, flexShrink: 0, minWidth: 0, minHeight: 54, paddingVertical: 12, paddingHorizontal: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: sk("#07233B", "#FFFFFF"), borderColor: sk("#1A6086", "#FFFFFF"), borderRadius: 12, ...(IS_V3_LIGHT ? { shadowColor: "#0B2A6B", shadowOpacity: 0.14, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 } : null) },
  shortcutPrimary: { backgroundColor: sk("#12C8EC", "#C5F433"), borderColor: sk("#0AAAD4", "#C5F433") },
  shortcutIcon: { width: 24, height: 26, borderRadius: 0, backgroundColor: "transparent" },
  shortcutText: { fontSize: 12, lineHeight: 17, fontWeight: "800", flexShrink: 1, ...(IS_V3_LIGHT ? { color: "#0B1B3A" } : null) },
  statCard: { minHeight: 86, padding: 12, gap: 10 },
  statIcon: { width: 40, height: 44, borderRadius: 12 },
  statLabel: { fontSize: 10.5, lineHeight: 14 },
  statValue: { fontSize: 21, lineHeight: 27 },
  statHint: { fontSize: 10.5, lineHeight: 15, fontWeight: "500" },
  progressWrap: { padding: 14, marginTop: 12 },
  block: { padding: 14 },
  blockHead: { gap: 10, flexWrap: "wrap" },
  blockTitle: { fontSize: 18, lineHeight: 24 },
  quickList: { gap: 0, borderWidth: 1, borderColor: sk("#174A6C", "rgba(16,42,92,0.10)"), borderRadius: 12, overflow: "hidden" },
  quickRow: { minHeight: 48, borderWidth: 0, borderBottomWidth: 1, borderRadius: 0, paddingVertical: 13 },
});

// Link theo MÃ GIẢI (pickletour.vn/tournament/<mã>/…) mở bằng app: đổi mã thành id trước khi vào màn.
export default withTournamentKey(TournamentOverviewScreen);
