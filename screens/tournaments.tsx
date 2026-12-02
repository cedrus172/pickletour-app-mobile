import { useFloatingTabBarPadding } from "@/hooks/useFloatingTabBarPadding";
import { useFeatureFlags } from "@/hooks/useFeatureFlags";
// app/(app)/tournaments/DashboardScreen.jsx
import {
  useGetTournamentsQuery } from "@/slices/tournamentsApiSlice";
import { router,
  useLocalSearchParams } from "expo-router";
import { useResponsive } from "@/hooks/useResponsive";
import React,
  { useCallback,
  useEffect,
  useMemo,
  useRef,
  useState } from "react";
import {
  Animated,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  useColorScheme,
  View,
  Modal,
} from "react-native";
import { Text } from "@/components/ui/i18nText";
import { SafeAreaView as EdgeSafeAreaView } from "react-native-safe-area-context";
import { useSelector } from "react-redux";
import { Image as ExpoImage } from "expo-image";
import { normalizeUrl } from "@/utils/normalizeUri";
import { groupTournaments, subLabelOf, groupStatus, groupItemsByDay, startTimeLabel } from "@/utils/groupTournaments";
import { useTheme } from "@react-navigation/native";
import ImageView from "@/components/ui/ResponsiveImageViewer";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { Calendar } from "react-native-calendars";
import AppleLiquidGlassView from "@/components/ui/AppleLiquidGlassView";
import { IOS_26_LIQUID_GLASS_ENABLED } from "@/utils/nativeTabs";
import {
  DateFilter,
  TournamentActions,
  TournamentCard as PremiumTournamentCard,
  TournamentCover,
  TournamentFilters,
  TournamentEventRow,
  TournamentDayHeader,
  TournamentHeader,
  TournamentInfo,
  TournamentKindSwitch,
  TournamentList,
  TournamentPage,
  TournamentSearch,
  TournamentTabsBar,
  ActiveFilterChips,
  TOURNAMENT_COLORS,
  ZaloButton,
  type TournamentAction,
  type TournamentFilterKey,
  type TournamentKind,
} from "@/components/tournaments/TournamentDesign";
import * as SecureStore from "expo-secure-store";
import TournamentFilterSheet, { TIME_LABEL, type TimePreset, type TournamentFilterValue } from "@/components/tournaments/TournamentFilterSheet";
import { provinceOf } from "@/utils/vnProvince";
import { IS_V3, IS_V3_LIGHT, sk } from "@/hooks/uiVersion";

// Lựa chọn Giải đấu / Minigame cuối cùng của người dùng (nhớ qua các lần mở app).
const KIND_PREF_KEY = "PREF_TOURNAMENT_KIND";
const isMinigame = (tt) => tt?.kind === "minigame";
// Giải có album ảnh (thư mục Google Drive BTC gắn vào) → hiện nút "Album".
// Admin tắt "Album ảnh giải" (Cài đặt hệ thống → Tính năng) → màn chính đặt lại cờ này mỗi lần render.
let albumFeatureOn = true;
const hasAlbum = (tt) => albumFeatureOn && Array.isArray(tt?.photoAlbums) && tt.photoAlbums.some((a) => a?.url);
// Giải đang diễn ra / đã kết thúc → có nút "Video" (các trận đã live, có video YouTube/Facebook/Drive).
const hasVideos = (tt) => tt?.status === "ongoing" || tt?.status === "finished";
// Khoá album của một giải (các id thư mục Drive) — để biết các nội dung trong nhóm có dùng CHUNG album không.
const albumKeyOf = (tt) =>
  (Array.isArray(tt?.photoAlbums) ? tt.photoAlbums : [])
    .map((a) => String(a?.url || "").match(/[-\w]{25,}/)?.[0] || String(a?.url || "").trim())
    .filter(Boolean)
    .sort()
    .join("|");

// Nhóm Zalo cộng đồng — fallback khi giải chưa đặt link Zalo riêng.
const DEFAULT_ZALO_GROUP = "https://zalo.me/g/yarnhm129";

const ViewerImage = (props) => {
  return (
    <ExpoImage {...props} cachePolicy="memory-disk" contentFit="contain" />
  );
};

const BANNER_RATIO = 16 / 9;
const SKELETON_COUNT = 4;

// --- Constants ---
const TABS = [
  { key: "upcoming", label: "Sắp diễn ra" },
  { key: "ongoing", label: "Đang diễn ra" },
  { key: "finished", label: "Đã kết thúc" },
];

function formatDate(d) {
  if (!d) return "--/--";
  try {
    const dt = new Date(d);
    if (!Number.isFinite(dt.getTime())) return "--/--";
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const day = String(dt.getDate()).padStart(2, "0");
    return `${day}/${m}/${y}`;
  } catch {
    return "--/--";
  }
}

function toDateId(d) {
  if (!d) return null;
  try {
    const dt = new Date(d);
    return dt.toISOString().slice(0, 10); // YYYY-MM-DD
  } catch {
    return null;
  }
}

function fromDateId(id) {
  if (!id) return null;
  return new Date(id + "T00:00:00");
}

/* ---------- Theme Tokens ---------- */
function useModernTheme() {
  const scheme = useColorScheme() || "light";
  const navTheme = useTheme() as any;
  // V3 Fresh đi theo bố cục V2 nhưng nền sáng.
  const v2 = navTheme?.version === "v2" || IS_V3;
  // V2 Modern luôn nền tối navy; nếu không, theo nav theme (dark/light).
  const isDark = (v2 && !IS_V3_LIGHT) || !!navTheme?.dark || scheme === "dark";
  const primaryColor = navTheme?.colors?.primary ?? "#3b82f6";

  return {
    isDark,
    colors: {
      bg: v2 ? TOURNAMENT_COLORS.background : isDark ? "#0f1115" : "#f8fafc",
      card: v2 ? TOURNAMENT_COLORS.surfaceStrong : isDark ? "#181a20" : "#ffffff",
      text: v2 ? TOURNAMENT_COLORS.text : isDark ? "#ffffff" : "#0f172a",
      textSec: v2 ? TOURNAMENT_COLORS.textMuted : isDark ? "#848E9C" : "#64748b",
      border: v2 ? TOURNAMENT_COLORS.border : isDark ? "#262932" : "#e2e8f0",
      primary: v2 ? TOURNAMENT_COLORS.primary : primaryColor,
      success: "#10b981",
      warning: "#f97316",
      inputBg: v2 ? sk("rgba(255,255,255,0.06)", "#EEF3FA") : isDark ? "#20232b" : "#f1f5f9",
    },
    cardShadow: {
      shadowColor: isDark ? "#000" : sk("#1e293b", "#1B3A7A"),
      shadowOffset: { width: 0, height: sk(8, 5) },
      shadowOpacity: isDark ? 0.5 : sk(0.15, 0.1),
      shadowRadius: sk(16, 14),
      elevation: sk(8, 3),
    },
    btnShadow: {
      shadowColor: primaryColor,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.25,
      shadowRadius: 8,
      elevation: 4,
    },
    successShadow: {
      shadowColor: "#10b981",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.25,
      shadowRadius: 8,
      elevation: 4,
    },
    warningShadow: {
      shadowColor: "#f97316",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.25,
      shadowRadius: 8,
      elevation: 4,
    },
  };
}

/* ---------- Skeleton ---------- */
function usePulse() {
  const v = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, {
          toValue: 1,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(v, {
          toValue: 0.5,
          duration: 800,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return v;
}

function SkeletonBlock({ style }) {
  const theme = useModernTheme();
  const opacity = usePulse();
  const bg = theme.isDark ? "#334155" : sk("#cbd5e1", "#E3EAF5");
  return (
    <Animated.View
      style={[{ backgroundColor: bg, opacity, borderRadius: 6 }, style]}
    />
  );
}

function SkeletonCard() {
  const theme = useModernTheme();
  return (
    <AppleLiquidGlassView
      fallback="view"
      glassColorScheme={theme.isDark ? "dark" : "light"}
      glassEffectStyle="regular"
      glassTintColor={
        theme.isDark ? "rgba(15, 23, 42, 0.58)" : "rgba(255, 255, 255, 0.58)"
      }
      style={[
        styles.cardContainer,
        { backgroundColor: theme.colors.card },
        IOS_26_LIQUID_GLASS_ENABLED && styles.glassCard,
        theme.cardShadow,
      ]}
    >
      <SkeletonBlock
        style={{
          width: "100%",
          aspectRatio: BANNER_RATIO,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          borderRadius: 0,
        }}
      />
      <View style={{ padding: 14, gap: 10 }}>
        <SkeletonBlock style={{ height: 22, width: "90%" }} />
        <SkeletonBlock style={{ height: 14, width: "60%" }} />
        <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
          <SkeletonBlock style={{ height: 40, width: 110, borderRadius: 20 }} />
          <SkeletonBlock style={{ height: 40, width: 90, borderRadius: 20 }} />
        </View>
      </View>
    </AppleLiquidGlassView>
  );
}

function TournamentListHeader({
  isBack,
  theme,
  keyword,
  setKeyword,
  tab,
  setTab,
  kind,
  setKind,
  minigameLive,
  showKindSwitch = true,
  openDateModal,
  hasDateFilter,
  fromDate,
  toDate,
  clearDateFilter,
  error,
  counts,
  noUpcoming,
  filterChips,
  openFilterSheet,
}) {
  return (
    <View style={styles.listHeader}>
      <TournamentHeader isBack={isBack} onBack={() => router.back()} onOrganize={() => router.push("/organize" as any)} />
      {showKindSwitch ? <TournamentKindSwitch active={kind} onChange={setKind} liveCount={minigameLive} /> : null}
      {/* Mockup docs/mockups/giai-dau-loc-1.png: tab gọn kèm số giải + 1 nút lọc (tìm kiếm nằm trong bảng lọc) */}
      <TournamentTabsBar
        active={tab as TournamentFilterKey}
        noUpcoming={noUpcoming}
        onChange={(nextTab) => setTab(nextTab)}
        counts={counts || {}}
        filterActive={(filterChips || []).length > 0}
        onFilter={openFilterSheet}
      />
      <ActiveFilterChips chips={filterChips || []} />

      {!!error && (
        <AppleLiquidGlassView
          fallback="view"
          glassColorScheme={theme.isDark ? "dark" : "light"}
          glassEffectStyle="regular"
          glassTintColor="rgba(254, 226, 226, 0.72)"
          style={[
            styles.errorBox,
            { backgroundColor: "#fef2f2", borderColor: "#fca5a5" },
            IOS_26_LIQUID_GLASS_ENABLED && styles.glassControl,
          ]}
        >
          <Ionicons name="alert-circle" size={20} color="#ef4444" />
          <Text style={{ color: "#b91c1c", flex: 1 }}>
            {error?.data?.message || error?.error || "Có lỗi xảy ra"}
          </Text>
        </AppleLiquidGlassView>
      )}
    </View>
  );
}

// Ảnh bìa ngang AI (cardCover) cho khung thẻ giải; chưa có thì dùng poster. Bấm ảnh vẫn mở poster gốc.
const cardImageOf = (t: any) => (t?.cardCover?.status === "ready" && t?.cardCover?.url ? t.cardCover.url : t?.image);

/* ---------- Card GOM NHÓM: nhiều nội dung cùng 1 sự kiện ---------- */
function GroupCard({ group, canManage, formatDate, onPreview }: any) {
  const [open, setOpen] = React.useState(true);
  const items: any[] = group?.items || [];
  const cover = items.find((x) => normalizeUrl(x?.image)) || items[0];
  const gstatus = groupStatus(items);
  const totalReg = items.reduce((sum, item) => sum + (Number(item?.registered) || 0), 0);
  const zalo = items.find((x) => x?.zaloGroupUrl)?.zaloGroupUrl || DEFAULT_ZALO_GROUP;
  // Mọi nội dung dùng CHUNG một album ảnh → thêm nút Album ảnh ngay cạnh nút Zalo của cả nhóm.
  const sharedAlbum = items.length > 0 && items.every(hasAlbum) && new Set(items.map(albumKeyOf)).size === 1;
  // Khoảng ngày của cả nhóm (bắt đầu sớm nhất → kết thúc muộn nhất), không chỉ của ảnh bìa.
  const msOf = (v: any) => { const n = v ? new Date(v).getTime() : NaN; return Number.isFinite(n) ? n : NaN; };
  const starts = items.map((x) => msOf(x?.startDate)).filter(Number.isFinite);
  const ends = items.map((x) => msOf(x?.endDate || x?.startDate)).filter(Number.isFinite);
  const groupStart = starts.length ? new Date(Math.min(...starts)).toISOString() : cover?.startDate;
  const groupEnd = ends.length ? new Date(Math.max(...ends)).toISOString() : cover?.endDate;
  // Xếp nội dung theo ngày + giờ bắt đầu; thu gọn = 3 nội dung sớm nhất, rồi chia lại theo ngày.
  const ordered = groupItemsByDay(items).flatMap((g) => g.items);
  const dayGroups = groupItemsByDay(open ? ordered : ordered.slice(0, 3));

  return (
    <PremiumTournamentCard>
      <TournamentCover
        image={cardImageOf(cover)}
        title={group?.title || "Giải đấu Pickletour"}
        status={gstatus}
        startDate={groupStart}
        endDate={groupEnd}
        onPress={() => setOpen((value) => !value)}
        onPressImage={() => {
          const uri = normalizeUrl(cover?.image);
          if (uri) onPreview?.(uri);
          else setOpen((value) => !value);
        }}
        // Có mã nhóm → chạm tên giải mở trang nhóm giải (thống kê mọi nội dung).
        onPressTitle={
          items.find((x) => x?.eventSlug)?.eventSlug
            ? () => router.push(`/tournament/${items.find((x) => x?.eventSlug).eventSlug}` as any)
            : undefined
        }
      />
      <TournamentInfo
        date={formatDate(groupStart)}
        startDate={groupStart}
        endDate={groupEnd}
        location={items[0]?.location || "Chưa cập nhật"}
        contentCount={items.length}
        registration={`${totalReg} đội`}
        onZalo={() => Linking.openURL(zalo)}
        onAlbum={sharedAlbum ? () => router.push(`/tournament/${items.find((x) => x?.eventSlug)?.eventSlug || items[0]?._id}/album` as any) : undefined}
        onVideo={
          gstatus !== "upcoming" && items[0]?._id
            ? () => {
                const slug = items.find((x) => x?.eventSlug)?.eventSlug;
                if (slug) return router.push(`/tournament/${slug}/videos` as any);
                router.push({ pathname: "/tournament/[id]/videos", params: { id: String(items[0]._id), ids: items.map((x) => String(x?._id)).join(",") } } as any);
              }
            : undefined
        }
      />
      {dayGroups.map((day) => (
        <React.Fragment key={day.key}>
          <TournamentDayHeader weekday={day.weekday} dateLabel={day.dateLabel} count={day.items.length} />
      {day.items.map((item) => {
        const id = String(item?._id);
        const sub = subLabelOf(item?.name, group?.title) ||
          (String(item?.eventType || "").toLowerCase() === "single" ? "Đấu đơn" : "Đấu đôi");
        // Giải đã hoàn tất: ẩn Đăng ký và Lịch đấu với mọi người (kể cả BTC)
        const done = item?.status === "finished";
        const canReg = !done && (canManage?.(item) || item?.status === "upcoming");
        const actions: TournamentAction[] = [];
        if (canReg) actions.push({ key: "register", label: "Đăng ký", icon: "person-add-outline", primary: true, onPress: () => router.push(`/tournament/${id}/register`) });
        if (!done && Number(item?.matchesTotal) > 0) actions.push({ key: "schedule", label: "Lịch đấu", icon: "calendar-outline", onPress: () => router.push(`/tournament/${id}/schedule`) });
        if (Number(item?.bracketsTotal) > 0) actions.push({ key: "bracket", label: "Sơ đồ", icon: "git-network-outline", onPress: () => router.push({ pathname: "/tournament/[id]/bracket", params: { id: item?._id } }) });
        if (hasAlbum(item)) actions.push({ key: "album", label: "Album", icon: "images-outline", onPress: () => router.push(`/tournament/${id}/album` as any) });
        if (hasVideos(item)) actions.push({ key: "videos", label: "Video", icon: "videocam-outline", onPress: () => router.push(`/tournament/${id}/videos` as any) });
        return (
          <TournamentEventRow
            key={id}
            id={id}
            title={sub}
            kind={String(item?.eventType || "").toLowerCase() === "single" ? "Đấu đơn" : "Đấu đôi"}
            registered={Number(item?.registered) || 0}
            capacity={Number(item?.maxPairs) || 0}
            actions={actions}
            onDetails={() => router.push(`/tournament/${id}`)}
            time={startTimeLabel(item)}
          />
        );
      })}
        </React.Fragment>
      ))}
      {items.length > 3 ? (
        <TouchableOpacity onPress={() => setOpen((value) => !value)} style={{ flexDirection: "row", alignItems: "center", gap: 5, marginHorizontal: 14, minHeight: 44 }}>
          <Text style={{ color: TOURNAMENT_COLORS.primary, fontSize: 12.5, fontWeight: "700" }}>{open ? "Thu gọn" : `Xem tất cả ${items.length} nội dung`}</Text>
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={14} color={TOURNAMENT_COLORS.primary} />
        </TouchableOpacity>
      ) : null}
    </PremiumTournamentCard>
  );
}

/* ---------- Main Screen ---------- */
export default function TournamentDashboardScreen({ isBack = false }) {
  const bottomPadding = useFloatingTabBarPadding(112);
  const theme = useModernTheme();
  const rsp = useResponsive();
  // iPhone Duo mở (~669pt) / iPad: lưới nhiều cột để hiện nhiều giải cùng lúc thay vì 1
  // cột. Dựa trực tiếp vào bề rộng (foldable mở < ngưỡng isLarge=720 nhưng vẫn đủ rộng).
  const twoPane = rsp.width >= 640 && rsp.height >= 500;
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const cols = twoPane ? 1 : rsp.width >= 1024 ? 3 : rsp.width >= 640 ? 2 : 1;
  const wideList: any =
    cols > 1
      ? { alignSelf: "center", width: "100%", maxWidth: cols >= 3 ? 1320 : 1040 }
      : rsp.isWide
      ? { maxWidth: rsp.contentMaxWidth, alignSelf: "center", width: "100%" }
      : null;
  const colWrap: any = cols > 1 ? { gap: 16 } : undefined;
  const scheme = useColorScheme() ?? "light";
  const isDark = scheme === "dark";

  const me = useSelector((s) => s.auth?.userInfo || null);
  const isAdmin = !!(
    me?.isAdmin ||
    me?.role === "admin" ||
    (Array.isArray(me?.roles) && me.roles.includes("admin"))
  );

  const isManagerOf = (tt) => {
    if (!me?._id) return false;
    if (String(tt?.createdBy) === String(me._id)) return true;
    if (Array.isArray(tt?.managers)) {
      return tt.managers.some((m) => String(m?.user ?? m) === String(me._id));
    }
    if (typeof tt?.isManager !== "undefined") return !!tt.isManager;
    return false;
  };
  const canManage = (tt) => isAdmin || isManagerOf(tt);

  // Trọng tài của giải: user.referee.tournaments[] chứa id giải này,
  // hoặc backend đã trả cờ tt.isReferee cho current user.
  const refereeTournamentIds = useMemo(() => {
    const set = new Set();
    const src = me?.referee?.tournaments;
    if (Array.isArray(src)) {
      for (const x of src) {
        const id = x?._id || x?.tournament?._id || x?.tournament || x;
        if (id) set.add(String(id));
      }
    }
    return set;
  }, [me?.referee?.tournaments]);

  const isRefereeOf = (tt) => {
    if (!me?._id) return false;
    if (typeof tt?.isReferee !== "undefined") return !!tt.isReferee;
    return refereeTournamentIds.has(String(tt?._id));
  };

  const { sportType = "2", groupId = "0", status, q, kind: kindParam } = useLocalSearchParams();

  const initialTab = TABS.some((t) => t.key === String(status))
    ? String(status)
    : "upcoming";
  const [tab, setTab] = useState(initialTab);
  const featureOn = useFeatureFlags();
  albumFeatureOn = featureOn("photoAlbum");
  const minigameOn = featureOn("minigame");
  const [kindRaw, setKindState] = useState<TournamentKind>(
    String(kindParam) === "minigame" ? "minigame" : "tournament"
  );
  // Admin tắt Minigame → chỉ hiện giải đấu, ẩn công tắc Giải đấu | Minigame.
  const kind: TournamentKind = minigameOn ? kindRaw : "tournament";
  const setKind = useCallback((next: TournamentKind) => {
    setKindState(next);
    SecureStore.setItemAsync(KIND_PREF_KEY, next).catch(() => {});
  }, []);
  // Mở bằng link có ?kind= (vd. ô Minigame ở trang chủ) thì theo link; không thì lấy lựa chọn đã lưu.
  useEffect(() => {
    if (kindParam === "minigame" || kindParam === "tournament") {
      setKind(kindParam);
      return;
    }
    SecureStore.getItemAsync(KIND_PREF_KEY)
      .then((v) => {
        if (v === "minigame" || v === "tournament") setKindState(v);
      })
      .catch(() => {});
  }, [kindParam, setKind]);
  const [keyword, setKeyword] = useState(q ? String(q) : "");
  const [search, setSearch] = useState(q ? String(q).toLowerCase() : "");

  useEffect(() => {
    const tt = setTimeout(() => setSearch(keyword.trim().toLowerCase()), 300);
    return () => clearTimeout(tt);
  }, [keyword]);

  const {
    data: tournaments,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useGetTournamentsQuery(
    { sportType, groupId },
    { refetchOnFocus: true, refetchOnReconnect: true }
  );

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => {
    try {
      setRefreshing(true);
      await refetch();
    } finally {
      setRefreshing(false);
    }
  };

  const [preview, setPreview] = useState(null);

  // --- Date range filter ---
  const [dateModalVisible, setDateModalVisible] = useState(false);
  const [fromDate, setFromDate] = useState(null); // Date | null
  const [toDate, setToDate] = useState(null); // Date | null
  const [rangeDraft, setRangeDraft] = useState({ start: null, end: null }); // 'YYYY-MM-DD'

  const hasDateFilter = !!(fromDate && toDate);
  const canApply = !!(rangeDraft.start && rangeDraft.end);
  const isPickingStart = !rangeDraft.start;
  const isPickingEnd = !!rangeDraft.start && !rangeDraft.end;

  const stepLabel = isPickingStart
    ? "Chọn ngày bắt đầu"
    : isPickingEnd
    ? "Chọn ngày kết thúc"
    : "Đã chọn xong khoảng ngày";

  const hintLabel = isPickingStart
    ? "Chạm vào một ngày trong lịch để chọn ngày bắt đầu."
    : isPickingEnd
    ? "Chọn ngày kết thúc, sau đó bấm nút Áp dụng để lọc."
    : "Kiểm tra lại khoảng ngày rồi bấm Áp dụng để lọc kết quả.";

  const applyLabel = isPickingStart
    ? "Chọn ngày bắt đầu"
    : isPickingEnd
    ? "Chọn ngày kết thúc"
    : "Áp dụng";

  const openDateModal = () => {
    setRangeDraft({
      start: toDateId(fromDate),
      end: toDateId(toDate),
    });
    setDateModalVisible(true);
  };

  const clearDateFilter = () => {
    setFromDate(null);
    setToDate(null);
  };

  // --- Bảng "Tìm & lọc": thời gian (preset / khoảng ngày) + khu vực ---
  const [sheetOpen, setSheetOpen] = useState(false);
  const [timePreset, setTimePreset] = useState<TimePreset>("all");
  const [province, setProvince] = useState("");
  const sheetDraftRef = React.useRef<TournamentFilterValue | null>(null);

  /** Khoảng ngày [from, to] theo preset; null = không lọc thời gian. */
  const rangeOf = (time: TimePreset, f: Date | null, t: Date | null): [Date, Date] | null => {
    const now = new Date();
    const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
    if (time === "today") return [d0, end(d0)];
    if (time === "week") {
      const mon = new Date(d0);
      mon.setDate(d0.getDate() - ((d0.getDay() + 6) % 7));
      const sun = new Date(mon);
      sun.setDate(mon.getDate() + 6);
      return [mon, end(sun)];
    }
    if (time === "month") return [new Date(d0.getFullYear(), d0.getMonth(), 1), end(new Date(d0.getFullYear(), d0.getMonth() + 1, 0))];
    if (time === "range" && f && t) return [f, end(t)];
    return null;
  };
  // Giải "dính" khoảng ngày: bắt đầu trước khi khoảng kết thúc và kết thúc sau khi khoảng bắt đầu.
  const inRange = (tt: any, r: [Date, Date] | null) => {
    if (!r) return true;
    const s = tt.startDate ? new Date(tt.startDate) : null;
    if (!s) return true;
    const e = tt.endDate ? new Date(tt.endDate) : s;
    return s <= r[1] && e >= r[0];
  };
  const baseMatch = (tt: any, v: TournamentFilterValue, f: Date | null, t: Date | null) => {
    const q = v.keyword.trim().toLowerCase();
    if (q && !String(tt.name || "").toLowerCase().includes(q)) return false;
    if (v.province && provinceOf(tt.location) !== v.province) return false;
    return inRange(tt, rangeOf(v.time, f, t));
  };
  const ofKind = useMemo(
    () => (Array.isArray(tournaments) ? tournaments : []).filter((tt) => (kind === "minigame" ? isMinigame(tt) : !isMinigame(tt))),
    [tournaments, kind]
  );
  const provinceOptions = useMemo(() => {
    const cnt: Record<string, number> = {};
    for (const tt of ofKind) {
      const p = provinceOf(tt.location);
      if (p) cnt[p] = (cnt[p] || 0) + 1;
    }
    return Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).slice(0, 12);
  }, [ofKind]);
  const filterValue: TournamentFilterValue = { keyword: search, time: timePreset, province };
  const matchAll = ofKind.filter((tt) => baseMatch(tt, filterValue, fromDate, toDate));
  const tabCounts = useMemo(() => {
    const c: Record<string, number> = { upcoming: 0, ongoing: 0, finished: 0, all: matchAll.length };
    for (const tt of matchAll) if (tt.status !== "all" && c[tt.status] != null) c[tt.status] += 1;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ofKind, search, timePreset, province, fromDate, toDate]);
  // Không có giải sắp diễn ra → tab "Sắp" thành "Tất cả": giải đang diễn ra trước, rồi giải vừa kết thúc gần nhất.
  const noUpcoming = !isLoading && tabCounts.upcoming === 0;
  const activeTab = noUpcoming ? (tab === "upcoming" ? "all" : tab) : tab === "all" ? "upcoming" : tab;
  const filtered = useMemo(() => {
    if (activeTab !== "all") return matchAll.filter((tt) => tt.status === activeTab);
    const ms = (v: any) => (v ? new Date(v).getTime() || 0 : 0);
    const of = (st: string) => matchAll.filter((tt) => tt.status === st);
    return [
      ...of("ongoing").sort((a, b) => ms(b.startDate) - ms(a.startDate)),
      ...of("upcoming").sort((a, b) => ms(a.startDate) - ms(b.startDate)),
      ...of("finished").sort((a, b) => ms(b.endDate || b.startDate) - ms(a.endDate || a.startDate)),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchAll.length, activeTab, ofKind, search, timePreset, province, fromDate, toDate]);
  const rangeLabel = fromDate && toDate ? `${formatDate(fromDate)} – ${formatDate(toDate)}` : "";
  const filterChips = [
    ...(search ? [{ key: "q", label: `“${keyword.trim()}”`, onRemove: () => setKeyword("") }] : []),
    ...(timePreset !== "all"
      ? [{ key: "t", label: timePreset === "range" ? rangeLabel || TIME_LABEL.range : TIME_LABEL[timePreset], onRemove: () => { setTimePreset("all"); clearDateFilter(); } }]
      : []),
    ...(province ? [{ key: "p", label: province, onRemove: () => setProvince("") }] : []),
  ];
  const applySheet = (v: TournamentFilterValue) => {
    setKeyword(v.keyword);
    setSearch(v.keyword.trim().toLowerCase());
    setTimePreset(v.time);
    if (v.time !== "range") clearDateFilter();
    setProvince(v.province);
    setSheetOpen(false);
    // tab đang xem không còn giải nào → chuyển sang tab có giải
    const hit = ofKind.filter((tt) => baseMatch(tt, v, fromDate, toDate));
    if (activeTab !== "all" && !hit.some((tt) => tt.status === tab)) {
      const next = (["ongoing", "upcoming", "finished"] as const).find((k) => hit.some((tt) => tt.status === k));
      if (next) setTab(next);
    }
  };
  const countForDraft = (v: TournamentFilterValue) =>
    ofKind.filter((tt) => baseMatch(tt, v, fromDate, toDate)).length;
  const minigameLive = useMemo(
    () =>
      (Array.isArray(tournaments) ? tournaments : []).filter(
        (tt) => isMinigame(tt) && tt.status === "ongoing"
      ).length,
    [tournaments]
  );

  const onPressCard = (tt) => router.push(`/tournament/${tt._id}`);

  // Gom nhóm giải cùng sự kiện (cùng tên gốc / cùng cụm sân ≤2 ngày)
  const groups = useMemo(() => groupTournaments(filtered), [filtered]);
  const selectedGroup = groups.find((group) => group.key === selectedGroupKey) || groups[0] || null;

  // Lưới nhiều cột: chèn ô trống cho hàng cuối lẻ để các thẻ giữ nửa/1-phần-ba bề rộng.
  const gridData = useMemo(() => {
    if (cols <= 1) return groups;
    const rem = groups.length % cols;
    if (rem === 0) return groups;
    const pad = Array.from({ length: cols - rem }, (_, i) => ({ __spacer: true, key: `__sp-${i}` }));
    return [...groups, ...pad];
  }, [groups, cols]);

  // === RENDER ITEM ===
  const renderItem = ({ item }) => {
    if (item?.__spacer) return <View style={{ flex: 1 }} />;
    if (twoPane) {
      const representative = item?.items?.[0] || {};
      const selected = selectedGroup?.key === item.key;
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected }}
          onPress={() => setSelectedGroupKey(item.key)}
          testID={`tournament-select-${item.key}`}
          style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: selected ? theme.colors.primary : theme.colors.border, backgroundColor: theme.colors.card }}
        >
          {representative.image ? <ExpoImage source={{ uri: normalizeUrl(representative.image) }} style={{ width: 72, height: 56, borderRadius: 8 }} contentFit="cover" /> : null}
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <Text numberOfLines={2} style={{ color: theme.colors.text, fontWeight: "700" }}>{item.title || representative.name}</Text>
            <Text numberOfLines={1} style={{ color: theme.colors.textSec, fontSize: 12 }}>{formatDate(representative.startDate)} · {representative.location || "Chưa cập nhật"}</Text>
          </View>
        </Pressable>
      );
    }
    const content = item?.isGroup ? (
      <GroupCard group={item} canManage={canManage} formatDate={formatDate} onPreview={setPreview} />
    ) : (
      renderSingle(item?.items ? item.items[0] : item)
    );
    return cols > 1 ? <View style={{ flex: 1 }}>{content}</View> : content;
  };

  const renderSingle = (tt) => {
    const onPressSchedule = () => router.push(`/tournament/${tt._id}/schedule`);
    const onPressRegister = () => router.push(`/tournament/${tt._id}/register`);
    const onPressBracket = () =>
      router.push({
        pathname: "/tournament/[id]/bracket",
        params: { id: tt._id },
      });
    const onPressReferee = () =>
      router.push(`/tournament/${tt._id}/referee`);

    const isRefereeOfThis = isRefereeOf(tt);
    // Trọng tài → thay nút Đăng ký bằng nút Chấm trận.
    const showRegister =
      !isRefereeOfThis && tt.status !== "finished" && (canManage(tt) || tt.status === "upcoming");

    const actions: TournamentAction[] = [];
    // Giải đã hoàn tất: ẩn Lịch đấu (và Đăng ký ở trên)
    if (tt.status !== "finished" && Number((tt as any)?.matchesTotal) > 0) {
      actions.push({
        key: "schedule",
        label: "Lịch đấu",
        icon: "calendar-outline",
        onPress: onPressSchedule,
      });
    }
    if (isRefereeOfThis) {
      actions.push({
        key: "referee",
        label: "Chấm trận",
        icon: "create-outline",
        onPress: onPressReferee,
        primary: true,
        warning: true,
      });
    } else if (showRegister) {
      actions.push({
        key: "register",
        label: "Đăng ký",
        icon: "person-add-outline",
        onPress: onPressRegister,
        primary: true,
      });
    }
    if (Number((tt as any)?.bracketsTotal) > 0) {
      actions.push({
        key: "bracket",
        label: tt.status === "finished" ? "Xem sơ đồ" : "Sơ đồ",
        icon: "git-network-outline",
        onPress: onPressBracket,
      });
    }
    if (hasAlbum(tt)) {
      actions.push({
        key: "album",
        label: "Album ảnh",
        icon: "images-outline",
        onPress: () => router.push(`/tournament/${tt._id}/album` as any),
      });
    }
    if (hasVideos(tt)) {
      actions.push({
        key: "videos",
        label: "Video giải đấu",
        icon: "videocam-outline",
        onPress: () => router.push(`/tournament/${tt._id}/videos` as any),
      });
    }

    return (
      <PremiumTournamentCard>
        <TournamentCover
          image={cardImageOf(tt)}
          title={tt.name || "Giải đấu Pickletour"}
          status={tt.status}
          mode={(tt as any)?.tournamentMode}
          startDate={tt.startDate}
          endDate={tt.endDate}
          onPress={() => onPressCard(tt)}
          onPressImage={() => {
            const uri = normalizeUrl(tt.image);
            if (uri) setPreview(uri);
            else onPressCard(tt);
          }}
        />
        <TournamentInfo
          date={`${formatDate(tt.startDate)}\n– ${formatDate(tt.endDate)}`}
          startDate={tt.startDate}
          endDate={tt.endDate}
          location={tt.location || "Chưa cập nhật"}
          registration={
            Number(tt.maxPairs) > 0
              ? `${tt.registered ?? 0}/${tt.maxPairs}`
              : `${tt.registered ?? 0}`
          }
        />
        <TournamentActions actions={actions} />
        <ZaloButton
          onPress={() =>
            Linking.openURL((tt as any)?.zaloGroupUrl || DEFAULT_ZALO_GROUP)
          }
        />
      </PremiumTournamentCard>
    );
  };

  const screenContent = (
    <TournamentPage>
      <View testID="tournament-responsive-layout" style={[styles.container, twoPane && { flexDirection: "row", gap: 16, paddingRight: 16 }]}>
        <View testID="tournament-list-pane" style={{ flex: 1, minWidth: 0 }}>
        {/* ✅ FlatList bọc tất cả (kể cả Header) */}
        {isLoading || isFetching ? (
          <TournamentList
            ListHeaderComponent={
              <TournamentListHeader
                isBack={isBack}
                theme={theme}
                keyword={keyword}
                setKeyword={setKeyword}
                tab={activeTab}
                setTab={setTab}
                kind={kind}
                setKind={setKind}
                minigameLive={minigameLive}
                showKindSwitch={minigameOn}
                openDateModal={openDateModal}
                hasDateFilter={hasDateFilter}
                fromDate={fromDate}
                toDate={toDate}
                clearDateFilter={clearDateFilter}
                error={error}
                counts={tabCounts}
                noUpcoming={noUpcoming}
                filterChips={filterChips}
                openFilterSheet={() => setSheetOpen(true)}
              />
            }
            data={Array.from({ length: cols > 1 ? Math.ceil(SKELETON_COUNT / cols) * cols : SKELETON_COUNT })}
            key={`sk-${cols}`}
            numColumns={cols}
            columnWrapperStyle={colWrap}
            keyExtractor={(_, i) => `sk-${i}`}
            renderItem={() => (cols > 1 ? <View style={{ flex: 1 }}><SkeletonCard /></View> : <SkeletonCard />)}
            ItemSeparatorComponent={() => <View style={{ height: 20 }} />}
            contentContainerStyle={[styles.listContent, wideList, { paddingBottom: bottomPadding }]}
            showsVerticalScrollIndicator={false}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
          />
        ) : (
          <TournamentList
            ListHeaderComponent={
              <TournamentListHeader
                isBack={isBack}
                theme={theme}
                keyword={keyword}
                setKeyword={setKeyword}
                tab={activeTab}
                setTab={setTab}
                kind={kind}
                setKind={setKind}
                minigameLive={minigameLive}
                showKindSwitch={minigameOn}
                openDateModal={openDateModal}
                hasDateFilter={hasDateFilter}
                fromDate={fromDate}
                toDate={toDate}
                clearDateFilter={clearDateFilter}
                error={error}
                counts={tabCounts}
                noUpcoming={noUpcoming}
                filterChips={filterChips}
                openFilterSheet={() => setSheetOpen(true)}
              />
            }
            data={gridData}
            key={`tl-${cols}`}
            numColumns={cols}
            columnWrapperStyle={colWrap}
            keyExtractor={(item) => String(item.key || item._id)}
            renderItem={renderItem}
            contentContainerStyle={[styles.listContent, wideList, { paddingBottom: bottomPadding }]}
            ItemSeparatorComponent={() => <View style={{ height: 20 }} />}
            refreshing={refreshing}
            onRefresh={onRefresh}
            showsVerticalScrollIndicator={false}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <View style={styles.emptyState}>
                <MaterialCommunityIcons
                  name="trophy-broken"
                  size={64}
                  color={theme.colors.border}
                />
                <Text
                  style={{
                    color: theme.colors.textSec,
                    marginTop: 12,
                    fontSize: 16,
                  }}
                >
                  {kind === "minigame" ? "Chưa có minigame nào." : "Không tìm thấy giải đấu nào."}
                </Text>
              </View>
            }
          />
        )}
        </View>
        {twoPane ? (
          <ScrollView testID="tournament-detail-pane" style={{ flex: 1, minWidth: 0 }} contentContainerStyle={{ paddingTop: 16, paddingBottom: bottomPadding }}>
            {selectedGroup ? selectedGroup.isGroup ? (
              <GroupCard key={selectedGroup.key} group={selectedGroup} canManage={canManage} formatDate={formatDate} onPreview={setPreview} />
            ) : renderSingle(selectedGroup.items[0]) : null}
          </ScrollView>
        ) : null}
      </View>

      <TournamentFilterSheet
        visible={sheetOpen}
        value={filterValue.keyword === keyword.trim().toLowerCase() ? { ...filterValue, keyword } : { ...filterValue, keyword }}
        provinces={provinceOptions}
        rangeLabel={rangeLabel}
        countFor={countForDraft}
        onClose={() => setSheetOpen(false)}
        onApply={applySheet}
        onPickRange={(draft) => {
          sheetDraftRef.current = draft;
          setSheetOpen(false);
          setTimeout(openDateModal, 350);
        }}
      />

      {/* Date range modal */}
      <Modal
        visible={dateModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setDateModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <AppleLiquidGlassView
            fallback="view"
            glassColorScheme={theme.isDark ? "dark" : "light"}
            glassEffectStyle="regular"
            glassTintColor={
              theme.isDark
                ? "rgba(15, 23, 42, 0.7)"
                : "rgba(255, 255, 255, 0.7)"
            }
            style={[
              styles.modalCard,
              { backgroundColor: theme.colors.card, borderColor: theme.colors.border },
              IOS_26_LIQUID_GLASS_ENABLED && styles.glassModal,
            ]}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: "600",
                color: theme.colors.primary,
                textAlign: "center",
                marginBottom: 2,
              }}
            >
              {stepLabel}
            </Text>

            <Text
              style={{
                fontSize: 11,
                color: theme.colors.textSec,
                textAlign: "center",
                marginBottom: 8,
              }}
            >
              {hintLabel}
            </Text>

            <Calendar
              markingType="period"
              onDayPress={(day) => {
                const date = day.dateString; // 'YYYY-MM-DD'
                setRangeDraft((prev) => {
                  if (!prev.start || (prev.start && prev.end)) {
                    return { start: date, end: null };
                  }
                  if (date < prev.start) {
                    return { start: date, end: prev.start };
                  }
                  if (date === prev.start) {
                    return { start: date, end: date };
                  }
                  return { start: prev.start, end: date };
                });
              }}
              markedDates={(() => {
                const { start, end } = rangeDraft;
                if (!start && !end) return {};

                const marked = {};
                if (start && !end) {
                  marked[start] = {
                    startingDay: true,
                    endingDay: true,
                    color: sk("#0ea5e9", "#1466F2"),
                    textColor: "#fff",
                  };
                  return marked;
                }
                if (start && end) {
                  if (start === end) {
                    marked[start] = {
                      startingDay: true,
                      endingDay: true,
                      color: sk("#0ea5e9", "#1466F2"),
                      textColor: "#fff",
                    };
                    return marked;
                  }
                  const startDate = new Date(start);
                  const endDate = new Date(end);
                  const dayMs = 24 * 60 * 60 * 1000;
                  for (
                    let d = new Date(startDate);
                    d <= endDate;
                    d = new Date(d.getTime() + dayMs)
                  ) {
                    const id = d.toISOString().slice(0, 10);
                    if (id === start) {
                      marked[id] = {
                        startingDay: true,
                        color: sk("#0ea5e9", "#1466F2"),
                        textColor: "#fff",
                      };
                    } else if (id === end) {
                      marked[id] = {
                        endingDay: true,
                        color: sk("#0ea5e9", "#1466F2"),
                        textColor: "#fff",
                      };
                    } else {
                      marked[id] = {
                        color: sk("#bae6fd", "rgba(20,102,242,0.14)"),
                        textColor: sk("#0f172a", "#0B1B3A"),
                      };
                    }
                  }
                }
                return marked;
              })()}
              theme={{
                backgroundColor: IOS_26_LIQUID_GLASS_ENABLED
                  ? "transparent"
                  : theme.colors.card,
                calendarBackground: IOS_26_LIQUID_GLASS_ENABLED
                  ? "transparent"
                  : theme.colors.card,
                textSectionTitleColor: theme.colors.textSec,
                dayTextColor: theme.colors.text,
                monthTextColor: theme.colors.text,
                arrowColor: theme.colors.text,
                todayTextColor: theme.colors.primary,
              }}
            />

            <View style={styles.modalBtnRow}>
              <Pressable
                onPress={() => setDateModalVisible(false)}
                style={styles.modalTextBtn}
              >
                <Text
                  style={{ color: theme.colors.textSec, fontWeight: "600" }}
                >
                  Đóng
                </Text>
              </Pressable>

              <Pressable
                disabled={!canApply}
                onPress={() => {
                  if (!canApply) return;
                  const { start, end } = rangeDraft;
                  setFromDate(start ? fromDateId(start) : null);
                  setToDate(end ? fromDateId(end) : null);
                  setDateModalVisible(false);
                  if (start && end) setTimePreset("range");
                  // mở lại bảng lọc (giữ chữ / khu vực đang chọn trong bảng)
                  if (sheetDraftRef.current) {
                    const d = sheetDraftRef.current;
                    sheetDraftRef.current = null;
                    setKeyword(d.keyword);
                    setSearch(d.keyword.trim().toLowerCase());
                    setProvince(d.province);
                    setTimeout(() => setSheetOpen(true), 350);
                  }
                }}
                style={[
                  styles.modalApplyBtn,
                  {
                    backgroundColor: canApply
                      ? theme.colors.primary
                      : theme.colors.text,
                    opacity: canApply ? 1 : 0.6,
                  },
                ]}
              >
                <Text
                  style={{ color: "#fff", fontWeight: "700", fontSize: 13 }}
                >
                  {applyLabel}
                </Text>
              </Pressable>
            </View>
          </AppleLiquidGlassView>
        </View>
      </Modal>

      <ImageView
        images={[{ uri: normalizeUrl(preview) }]}
        imageIndex={0}
        visible={!!preview}
        onRequestClose={() => setPreview(null)}
        swipeToCloseEnabled
        ImageComponent={ViewerImage}
        backgroundColor={isDark ? "#0b0b0c" : "#ffffff"}
      />
    </TournamentPage>
  );

  return (
    <EdgeSafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      {screenContent}
    </EdgeSafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 16,
  },
  listHeader: {
    marginBottom: 2,
  },
  listContent: {
    paddingBottom: 112,
  },
  cardContainer: {
    borderRadius: 20,
    marginBottom: 6,
    overflow: Platform.OS === "android" ? "hidden" : "visible",
  },
  glassCard: {
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
    marginTop: Platform.OS === "android" ? 10 : 0,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: 0,
  },
  backButtonGlassWrap: {
    marginRight: 10,
  },
  backButtonGlass: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    marginBottom: 16,
    gap: 8,
  },
  glassControl: {
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
  },
  actionGlassBtn: {
    borderWidth: 1,
    paddingVertical: 8.5,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    height: "100%",
    fontSize: 16,
  },
  filtersRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
    gap: 8,
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  tabsRow: {
    flexDirection: "row",
    gap: 8,
    flexShrink: 1,
  },
  tabPill: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
  },
  glassPill: {
    borderWidth: 1,
  },
  cardMediaWrap: {
    position: "relative",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: "hidden",
  },
  cardImage: {
    width: "100%",
    aspectRatio: BANNER_RATIO,
  },
  cardMediaScrim: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "72%",
  },
  cardTitleOnImage: {
    position: "absolute",
    left: 14,
    right: 14,
    bottom: 11,
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: -0.3,
    lineHeight: 25,
    textShadowColor: "rgba(0,0,0,0.55)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  /* ===== Meta 3 cột (theo mẫu) ===== */
  metaGrid: {
    flexDirection: "row",
    alignItems: "stretch",
    marginTop: 4,
    marginBottom: 14,
  },
  metaCol: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 2,
  },
  metaColLabel: {
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.2,
    marginBottom: 2,
    textTransform: "uppercase",
  },
  metaColValue: { fontSize: 12.5, fontWeight: "800", lineHeight: 16 },
  metaDividerV: { width: 1, alignSelf: "stretch", marginVertical: 4, opacity: 0.6 },
  /* ===== Nút hành động (theo mẫu) ===== */
  tBtnRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  tBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 14,
    minHeight: 48,
  },
  tBtnOutline: { borderWidth: 1.5, backgroundColor: "transparent" },
  tBtnSolid: {
    shadowOpacity: 0.42,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  tBtnText: { textAlign: "center", fontSize: 12.5, fontWeight: "800" },
  tBtnZalo: {
    flex: 0,
    alignSelf: "center",
    minWidth: 190,
    borderWidth: 1.5,
    borderColor: "rgba(10,132,255,0.45)",
    backgroundColor: "rgba(10,132,255,0.08)",
    paddingHorizontal: 22,
    marginTop: 2,
  },
  tBtnZaloText: { color: "#0A84FF" },
  statusBadgeOverlay: {
    position: "absolute",
    top: 12,
    left: 12,
    backgroundColor: "rgba(2,8,20,0.6)",
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    shadowOpacity: 0.9,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
    elevation: 3,
  },
  statusTextOverlay: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  formatBadgeMlp: {
    position: "absolute",
    top: 12,
    right: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#f59e0b",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.4)",
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  formatBadgeTeam: {
    position: "absolute",
    top: 12,
    right: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#6366f1",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.4)",
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  formatBadgeText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 11,
    letterSpacing: 0.8,
  },
  cardTitle: {
    fontSize: 19,
    fontWeight: "700",
    marginBottom: 4,
    lineHeight: 28,
  },
  btnTextWhite: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 13,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 60,
  },
  dateFilterPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: 240,
  },
  filterActiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginHorizontal: 4,
  },
  dateFilterLabel: {
    fontSize: 12,
    fontWeight: "600",
    flexShrink: 1,
  },
  transparentFill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalCard: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 16,
    padding: 12,
  },
  glassModal: {
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  modalBtnRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 12,
    gap: 8,
  },
  modalTextBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  modalApplyBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
});
