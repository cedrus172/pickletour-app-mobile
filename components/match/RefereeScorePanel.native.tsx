import { NotificationHeaderActions } from "@/components/GlobalNotificationShell";
// app/screens/PickleBall/match/RefereeJudgePanel.native.jsx
import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  memo,
} from "react";
import {
  ActivityIndicator,
  AppState,
  Animated,
  Easing,
  Modal,
  Platform,
  StyleSheet,
  View,
  useColorScheme,
  useWindowDimensions,
  Alert,
  Touchable,
  TouchableOpacity,
  ScrollView,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Text } from "@/components/ui/i18nText";
import Ripple from "react-native-material-ripple";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useSocket } from "@/context/SocketContext";
import * as ScreenOrientation from "expo-screen-orientation";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Image } from "expo-image";
import { normalizeUrl } from "@/utils/normalizeUri";
import {
  getMatchDisplayCode,
  getMatchSideDisplayName,
  getPlayerDisplayName,
  resolveDisplayMode,
} from "@/utils/matchDisplay";
import CCCDModal from "../CCCDModal.native";
import { useTheme } from "@react-navigation/native";
import { useUserMatchHeader } from "@/hooks/useUserMatchHeader";
import { LinearGradient } from "expo-linear-gradient"; // ✅ NEW
import MatchSettingsModal from "./MatchSettingsModal";
import { useVoiceCommands } from "@/hooks/useVoiceCommands";
import * as Speech from "expo-speech";
import { useLiveMatch } from "@/hooks/useLiveMatch";
import { useServeDrawSounds } from "@/hooks/useServeDrawSounds";
import { useMatchLiveActivity } from "@/hooks/useMatchLiveActivity";
import { BASE_URL } from "@/slices/apiSlice";
import { mergeRefereeMatchSnapshot } from "@/utils/refereeMatchRoute";
import { getRefereeBoardLayout, type RefereeBoardLayout } from "@/utils/refereeLayout";
import RefereePortraitHeader from "./RefereePortraitHeader.native";
import RefereeModalSurface, { RefereeCourtIcon, RefereeSideSwitchPrompt, modalStyles, refereeModalColors as M } from "./RefereeModalSurface";
import RefereePortraitScore from "./RefereePortraitScore.native";
import { formatMatchElapsed, matchTimestamp } from "@/utils/refereeElapsedTime";
import { CoinFace, DrawCard, DrawColorPair, TwoTeamWheel, DRAW_BLUE, DRAW_RED, DRAW_GOLD } from "./ServeDrawVisuals.native";

import AppModal from "@/components/ui/AppModal";
import RefereeTrainingCoach from "@/components/referee/RefereeTrainingCoach";
import { AppV2NavTheme, IS_V3, IS_V3_LIGHT } from "@/hooks/uiVersion";
const VOICE_API_URL = `${BASE_URL}/api/voice/parse`;
/* ---------- Theme tokens ---------- */
function useTokens() {
  const liveNavTheme = useTheme?.() || {};
  // V3 Fresh: bảng chấm điểm giữ nguyên giao diện tối như V2 (không theo nav theme sáng).
  const navTheme: typeof liveNavTheme = IS_V3_LIGHT ? AppV2NavTheme : liveNavTheme;
  const scheme = useColorScheme?.() || "light";
  const dark =
    typeof navTheme.dark === "boolean" ? navTheme.dark : scheme === "dark";

  const primary = navTheme?.colors?.primary ?? (dark ? "#7cc0ff" : "#0a84ff");
  const text = navTheme?.colors?.text ?? (dark ? "#f7f7f7" : "#111");
  const card = navTheme?.colors?.card ?? (dark ? "#16181c" : "#ffffff");
  const border = navTheme?.colors?.border ?? (dark ? "#2e2f33" : "#e4e8ef");
  const background =
    navTheme?.colors?.background ?? (dark ? "#0b0d10" : "#f5f7fb");

  return {
    dark,
    colors: { primary, text, card, border, background },

    muted: dark ? "#9aa0a6" : "#6b7280",
    subtext: dark ? "#c9c9c9" : "#555",
    skeletonBase: dark ? "#22262c" : "#e9eef5",
    headerBg: dark ? "#101418" : "#f1f5f9",
    divider: dark ? "#2a2e33" : "#e5e7eb",

    chipInfoBg: dark ? "#1f2937" : "#eef2f7",
    chipInfoFg: dark ? "#e5e7eb" : "#263238",
    chipInfoBd: dark ? "#334155" : "#e2e8f0",

    chipErrBg: dark ? "#3b0d0d" : "#fee2e2",
    chipErrFg: dark ? "#fecaca" : "#991b1b",
    chipErrBd: dark ? "#7f1d1d" : "#fecaca",

    chipInfo2Bg: dark ? "#0f2536" : "#e0f2fe",
    chipInfo2Fg: dark ? "#93c5fd" : "#075985",
    chipInfo2Bd: dark ? "#1e3a5f" : "#bae6fd",

    success: dark ? "#22c55e" : "#16a34a",

    status: {
      upcoming: dark ? "#0b5fad" : "#0288d1",
      ongoing: dark ? "#1c6b2a" : "#2e7d32",
      finished: dark ? "#5f6368" : "#9e9e9e",
    },
  };
}

/* ========== helpers ========== */

const textOf = (v) => {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean")
    return String(v);
  if (typeof v === "object")
    return v.name || v.label || v.title || v.message || v.error || "";
  return "";
};
const firstRejectedLiveSyncEvent = (result) =>
  Array.isArray(result?.rejectedEvents) && result.rejectedEvents.length
    ? result.rejectedEvents[0]
    : null;
const liveSyncRejectedMessage = (
  rejection,
  fallback = "Không thể đồng bộ thao tác"
) => {
  const code = String(rejection?.code || "").toLowerCase();
  const message = textOf(rejection?.message);
  const lower = message.toLowerCase();
  if (code === "ownership_conflict" || lower.includes("another referee")) {
    return "Trận này đang do trọng tài khác điều khiển.";
  }
  if (code === "break_active") {
    return "Trận đang trong thời gian nghỉ, hãy tiếp tục trận trước khi thao tác.";
  }
  if (lower.includes("score is not finished")) {
    return "Tỉ số hiện tại chưa đủ điều kiện kết thúc trận.";
  }
  if (lower.includes("winner does not match")) {
    return "Đội thắng không khớp với tỉ số hiện tại.";
  }
  if (lower.includes("already finished")) {
    return "Trận này đã được kết thúc trước đó.";
  }
  return message || fallback;
};
const userIdOf = (u) => {
  return playerIdCandidatesOf(u)[0] || "";
};
const safeIdentityTextOf = (value) => {
  const text = textOf(value);
  return text === "[object Object]" ? "" : text;
};
const identityTextOf = (value) => {
  if (value == null) return "";
  if (typeof value === "object") {
    return (
      identityTextOf(value?._id) ||
      identityTextOf(value?.id) ||
      identityTextOf(value?.uid) ||
      identityTextOf(value?.fullName) ||
      identityTextOf(value?.name) ||
      identityTextOf(value?.displayName) ||
      identityTextOf(value?.shortName) ||
      identityTextOf(value?.nickName) ||
      identityTextOf(value?.nickname) ||
      safeIdentityTextOf(value)
    );
  }
  return safeIdentityTextOf(value);
};
const playerIdCandidatesOf = (player) => {
  if (player == null) return [];
  if (typeof player !== "object") return [identityTextOf(player)].filter(Boolean);

  const nestedUser = player?.user;
  const nestedProfile = player?.profile;
  const candidates = [
    nestedUser?._id,
    nestedUser?.id,
    nestedUser?.uid,
    nestedUser,
    player?._id,
    player?.id,
    player?.uid,
    nestedProfile?._id,
    nestedProfile?.id,
    nestedProfile?.uid,
    player?.fullName,
    player?.name,
    player?.displayName,
    player?.shortName,
    player?.nickName,
    player?.nickname,
    nestedUser?.fullName,
    nestedUser?.name,
    nestedUser?.displayName,
    nestedUser?.shortName,
    nestedUser?.nickName,
    nestedUser?.nickname,
    nestedProfile?.fullName,
    nestedProfile?.name,
    nestedProfile?.displayName,
    nestedProfile?.shortName,
    nestedProfile?.nickName,
    nestedProfile?.nickname,
  ]
    .map((value) => identityTextOf(value))
    .filter(Boolean);

  return [...new Set(candidates)];
};
const playerMatchesId = (player, value) => {
  const target = textOf(value);
  if (!target) return false;
  return playerIdCandidatesOf(player).some((candidate) => candidate === target);
};
const playersOf = (reg, eventType = "double") => {
  const et = (eventType || "double").toLowerCase();
  if (!reg) return [];
  if (Array.isArray(reg)) return reg.filter(Boolean);
  if (et === "single") {
    const u =
      reg.player1 ||
      reg.p1 ||
      (Array.isArray(reg.players) ? reg.players[0] : null) ||
      reg.user ||
      reg;
    return u ? [u] : [];
  }
  const p1 =
    reg.player1 ||
    reg.p1 ||
    (Array.isArray(reg.players) ? reg.players[0] : null);
  const p2 =
    reg.player2 ||
    reg.p2 ||
    (Array.isArray(reg.players) ? reg.players[1] : null);
  return [p1, p2].filter(Boolean);
};

const sideKeyOf = (side) => (String(side).toUpperCase() === "B" ? "B" : "A");

const _playerHasIdentity = (p) => {
  if (!p || typeof p !== "object") return false;
  return !!(
    p._id ||
    p.id ||
    p.user ||
    (typeof p.name === "string" && p.name.trim()) ||
    (typeof p.nickname === "string" && p.nickname.trim()) ||
    (typeof p.fullName === "string" && p.fullName.trim())
  );
};

const hasPairPlayerData = (obj) => {
  if (!obj || typeof obj !== "object") return false;
  if (_playerHasIdentity(obj.player1) || _playerHasIdentity(obj.player2)) return true;
  if (_playerHasIdentity(obj.p1) || _playerHasIdentity(obj.p2)) return true;
  if (Array.isArray(obj.players) && obj.players.some(_playerHasIdentity)) return true;
  return false;
};

const sideSourceOf = (match, side) => {
  const key = sideKeyOf(side);
  const candidates = [
    match?.[`pair${key}`],
    match?.teams?.[key],
    match?.[`team${key}`],
    match?.[`side${key}`],
    match?.meta?.mlp?.[`pair${key}`],
  ];
  // Ưu tiên source có player1/player2 thật (User doc với avatar/cccd)
  // để tránh rơi vào syntheticPlayersFromLabel — trường hợp MLP hydrate
  // set teams.A = {name, displayName} nhưng không có players.
  const withPlayers = candidates.find(hasPairPlayerData);
  if (withPlayers) return withPlayers;
  return candidates.find(Boolean) || null;
};

const isReferenceSideLabel = (value) => {
  const label = textOf(value).trim();
  if (!label) return false;
  return /^(?:[WL]\s*-|V\d+(?:-|$))/i.test(label);
};

const isGenericSideLabel = (value) => {
  const label = textOf(value).trim();
  if (!label) return true;
  return /^(?:TBD|Registration|\u0110\u1ed9i [AB]|Doi [AB]|-|\u2014)$/i.test(
    label,
  );
};

const isUsefulSideLabel = (value) =>
  !isGenericSideLabel(value) && !isReferenceSideLabel(value);

const syntheticPlayerFromName = (name, side, index = 0) => {
  const label = textOf(name).trim();
  if (!label) return null;
  const id = `side-${sideKeyOf(side)}:${index}:${label}`;
  return {
    _id: id,
    id,
    uid: id,
    nickname: label,
    nickName: label,
    fullName: label,
    name: label,
    displayName: label,
  };
};

const syntheticPlayersFromLabel = (name, side, eventType = "double") => {
  const label = textOf(name).trim();
  if (!label) return [];
  const parts =
    String(eventType || "").toLowerCase() === "single"
      ? [label]
      : label
          .split(/\s*\/\s*/g)
          .map((part) => part.trim())
          .filter(Boolean)
          .slice(0, 2);
  const source = parts.length ? parts : [label];
  return source
    .map((part, index) => syntheticPlayerFromName(part, side, index))
    .filter(Boolean);
};

const playerDisplayLabel = (player, source) =>
  getPlayerDisplayName(player, source) ||
  textOf(player?.displayName) ||
  textOf(player?.nickname) ||
  textOf(player?.nickName) ||
  textOf(player?.fullName) ||
  textOf(player?.name);

const playersForSide = (match, side, eventType = "double") => {
  const key = sideKeyOf(side);

  // MLP hard-preference: nếu match.meta.mlp có pairA/pairB với player User
  // đầy đủ, dùng ngay để đảm bảo avatar/cccd đi đúng chỗ. Guard bằng
  // player._id/name để không đụng non-MLP.
  const mlpPair = match?.meta?.mlp?.[`pair${key}`];
  if (mlpPair && typeof mlpPair === "object") {
    const mlpPlayers = [mlpPair.player1, mlpPair.player2].filter(
      (p) => p && (p._id || p.id || p.nickname || p.name),
    );
    if (mlpPlayers.length) return mlpPlayers;
  }

  const source = sideSourceOf(match, key);
  const players = playersOf(source, eventType);
  const namedPlayers = players.filter((player) =>
    isUsefulSideLabel(playerDisplayLabel(player, match)),
  );
  if (namedPlayers.length) {
    if (
      String(eventType || "").toLowerCase() !== "single" &&
      namedPlayers.length === 1
    ) {
      const onlyName = playerDisplayLabel(namedPlayers[0], match);
      if (onlyName.includes("/")) {
        return syntheticPlayersFromLabel(onlyName, key, eventType);
      }
    }
    return namedPlayers;
  }

  const candidates = [
    getMatchSideDisplayName(match, key, ""),
    textOf(match?.[`__side${key}`]),
    textOf(match?.[`resolvedSideName${key}`]),
    textOf(match?.[`team${key}Name`]),
    textOf(match?.[`pair${key}Name`]),
    textOf(match?.[`side${key}Name`]),
    textOf(source?.displayName),
    textOf(source?.teamName),
    textOf(source?.label),
    textOf(source?.name),
  ];
  const resolvedName = candidates.find(isUsefulSideLabel);
  if (resolvedName) {
    return syntheticPlayersFromLabel(resolvedName, key, eventType);
  }

  const fallbackName =
    candidates.find((value) => textOf(value).trim()) ||
    (key === "B" ? "\u0110\u1ed9i B" : "\u0110\u1ed9i A");
  return syntheticPlayersFromLabel(fallbackName, key, eventType);
};

const needWins = (bestOf = 3) => Math.floor(bestOf / 2) + 1;
const SCORE_TAP_GUARD_MS = 120;
const isGameWin = (a = 0, b = 0, ptw = 11, wbt = true) => {
  const max = Math.max(a, b),
    min = Math.min(a, b);
  if (max < ptw) return false;
  return wbt ? max - min >= 2 : max - min >= 1;
};
const currentSlotFromBase = (base, teamScore) =>
  Number(teamScore) % 2 === 0 ? base : base === 1 ? 2 : 1;

const resolveBaseSlotForPlayer = (player, teamBase = {}) => {
  const keys = playerIdCandidatesOf(player);
  for (const key of keys) {
    const slot = Number(teamBase?.[key]);
    if (slot === 1 || slot === 2) return slot;
  }
  return null;
};

const normalizeSlotsBaseForPlayers = (players, rawTeamBase = {}) => {
  const teamBase =
    rawTeamBase && typeof rawTeamBase === "object" ? { ...rawTeamBase } : {};
  (Array.isArray(players) ? players : [])
    .filter(Boolean)
    .slice(0, 2)
    .forEach((player, index) => {
      const existingSlot = resolveBaseSlotForPlayer(player, teamBase);
      if (existingSlot === 1 || existingSlot === 2) return;
      const fallbackKey = playerIdCandidatesOf(player)[0] || userIdOf(player);
      if (!fallbackKey) return;
      teamBase[fallbackKey] = index === 0 ? 1 : 2;
    });
  return teamBase;
};

const breakTypeFromNote = (note) => {
  const prefix = textOf(note).split(":")[0].trim().toLowerCase();
  return prefix === "medical" || prefix === "timeout" ? prefix : "";
};

const normalizeBreakState = (rawBreak) => {
  if (!rawBreak) return null;
  if (typeof rawBreak === "object") {
    const note = textOf(rawBreak.note);
    return {
      active:
        rawBreak.active === true ||
        rawBreak.isActive === true ||
        rawBreak.enabled === true,
      afterGame:
        typeof rawBreak.afterGame === "number" ? rawBreak.afterGame : null,
      note,
      startedAt: rawBreak.startedAt || rawBreak.startAt || null,
      expectedResumeAt:
        rawBreak.expectedResumeAt || rawBreak.resumeAt || rawBreak.endTime || null,
      type: textOf(rawBreak.type).toLowerCase() || breakTypeFromNote(note),
    };
  }
  const normalized = String(rawBreak).toLowerCase();
  if (normalized === "1" || normalized === "true") {
    return { active: true, note: "", expectedResumeAt: null, type: "timeout" };
  }
  return null;
};

const getCurrentSlotOfUser = ({
  user,
  teamKey,
  baseA = {},
  baseB = {},
  scoreA = 0,
  scoreB = 0,
}) => {
  const teamBase = teamKey === "A" ? baseA : baseB;
  const base = resolveBaseSlotForPlayer(user, teamBase);
  if (!base) return null;
  const ts = teamKey === "A" ? Number(scoreA || 0) : Number(scoreB || 0);
  return currentSlotFromBase(Number(base), ts);
};

// Ô GIAO khai cuộc = SÂN GIAO BÊN PHẢI (điểm chẵn) = slot 1 với CẢ 2 panel
// (trái: slot1 ở dưới; phải: slot1 ở trên). Người phát khai cuộc luôn ở slot 1.
const preStartRightSlotForSide = (/* side, leftSide */) => 1;
const oppositeSlot = (slot) => (Number(slot) === 1 ? 2 : 1);
const OPENING_DOUBLES_SERVER = 2;
const sameSlotBase = (left = {}, right = {}) => {
  const leftKeys = Object.keys(left || {});
  const rightKeys = Object.keys(right || {});
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((key) => Number(left?.[key]) === Number(right?.[key]));
};
const sameSlotsBase = (left = {}, right = {}) =>
  sameSlotBase(left?.A, right?.A) && sameSlotBase(left?.B, right?.B);

/* ✅ Luôn ưu tiên theo USER (serverId / lastServerUid)
   ✅ Chỉ fallback theo slot khi chưa có gì */
const computeServerUid = ({
  serve,
  isStartOfGame,
  activeServerNum,
  activeSide,
  leftSide,
  getUidAtSlotNow,
  lastServerUid,
}) => {
  const sId = serve?.serverId ? String(serve.serverId) : "";
  if (sId) return sId;

  // ✅ nếu đã nhớ người giao gần nhất → bám theo người
  if (lastServerUid) return lastServerUid;

  // ✅ fallback cuối cùng: chỉ dùng khi opening serve 0-0-2 và chưa biết serverId
  if (
    isStartOfGame &&
    Boolean(serve?.opening) &&
    activeServerNum === OPENING_DOUBLES_SERVER
  ) {
    const rightSlot = preStartRightSlotForSide(activeSide, leftSide);
    return (
      getUidAtSlotNow?.(activeSide, rightSlot) ||
      getUidAtSlotNow?.(activeSide, oppositeSlot(rightSlot)) ||
      ""
    );
  }

  return "";
};

/* ======= memo child components ======= */
const NameBadge = memo(
  function NameBadge({
    user,
    isServer,
    onPressAvatar,
    source,
    compact = false,
    accent,
    layout = getRefereeBoardLayout(900, 300),
  }) {
    const t = useTokens();
    const [imgError, setImgError] = useState(false);
    const mode = resolveDisplayMode(source, user);
    const primaryName = getPlayerDisplayName(user, source) || "—";
    const secondaryName =
      mode === "fullName"
        ? user?.nickname || user?.nick || user?.shortName || ""
        : user?.fullName ||
          user?.name ||
          [user?.lastName, user?.firstName].filter(Boolean).join(" ") ||
          "";

    const avatarUri = normalizeUrl(
      user?.avatar || user?.avatarURL || user?.photoURL || user?.picture || "",
    );

    const showIcon = !avatarUri || imgError;
    const AV_SIZE = layout.avatarSize;
    const badgeLabel = primaryName;

    return (
      <View testID={`referee-player-${userIdOf(user)}`} style={{ alignItems: "center", ...(layout.portrait ? { flex: 1, minWidth: 0 } : { width: "100%", flexShrink: 0 }) }}>
        <View
          style={{
            position: "relative",
            width: "100%",
            alignItems: "center",
          }}
        >
          <View
            style={[
              s.badgeName,
              compact && s.badgeNameCompact,
              s.refereePlayerBadge,
              {
                height: layout.badgeHeight,
                minHeight: layout.badgeHeight,
                paddingVertical: 0,
                paddingRight: isServer ? layout.avatarSize : 8,
                backgroundColor: accent ? `${accent}16` : t.chipInfoBg,
                borderColor: isServer && accent ? accent : `${accent}55`,
                borderWidth: isServer ? 2 : 1,
                shadowColor: isServer ? accent : "transparent",
                shadowOpacity: isServer ? 0.7 : 0,
                shadowRadius: isServer ? 9 : 0,
              },
            ]}
          >
            {showIcon ? (
              <Ripple
                onPress={() => onPressAvatar?.(user)}
                rippleContainerBorderRadius={AV_SIZE / 2}
                style={{
                  width: AV_SIZE,
                  height: AV_SIZE,
                  borderRadius: AV_SIZE / 2,
                  backgroundColor: t.dark ? "#061a31" : t.colors.card,
                  alignItems: "center",
                  justifyContent: "center",
                  marginRight: 6,
                }}
              >
                <MaterialIcons name="person" size={Math.round(AV_SIZE * 0.66)} color={t.muted} />
              </Ripple>
            ) : (
              <Ripple
                onPress={() => onPressAvatar?.(user)}
                rippleContainerBorderRadius={AV_SIZE / 2}
                style={{ marginRight: 6, borderRadius: AV_SIZE / 2 }}
              >
                <Image
                  source={{ uri: normalizeUrl(avatarUri) }}
                  style={{
                    width: AV_SIZE,
                    height: AV_SIZE,
                    borderRadius: AV_SIZE / 2,
                  }}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={0}
                  onError={() => setImgError(true)}
                />
              </Ripple>
            )}

            <Text
              style={[
                s.nickText,
                compact && s.nickTextCompact,
                { color: t.colors.text, flex: 1, minWidth: 0, fontSize: layout.playerFont },
              ]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
            >
              {badgeLabel}
            </Text>
          </View>

          {isServer ? (
            <View
              style={[
                s.serveIconBadge,
                s.refereeServeIconBadge,
                {
                  backgroundColor: accent || "#0bbef0",
                  borderColor: accent || "#34dcff",
                  right: 5,
                  width: layout.avatarSize - 2,
                  height: layout.avatarSize - 2,
                  transform: [{ translateY: -(layout.avatarSize - 2) / 2 }],
                },
              ]}
            >
              <MaterialIcons name="sports-tennis" size={Math.round(AV_SIZE * 0.5)} color="#fff" />
            </View>
          ) : null}
        </View>
      </View>
    );
  },
  (prev, next) => {
    const pu = prev.user || {};
    const nu = next.user || {};
    return (
      userIdOf(pu) === userIdOf(nu) &&
      (pu.avatar || pu.avatarURL || pu.photoURL || pu.picture) ===
        (nu.avatar || nu.avatarURL || nu.photoURL || nu.picture) &&
      (pu.nickname || pu.nick) === (nu.nickname || nu.nick) &&
      (pu.fullName || pu.name) === (nu.fullName || nu.name) &&
      prev.isServer === next.isServer &&
      prev.compact === next.compact &&
      prev.layout === next.layout &&
      prev.accent === next.accent
    );
  },
);

const TeamSimple = memo(
  function TeamSimple({
    teamKey,
    players = [],
    slotsNow,
    onSwap,
    source,
    isServing,
    activeSide,
    serverUidShow,
    onPressAvatar,
    compact = false,
    airy = false,
    airyWide = false,
    teamName = "",
    panelSide = "left",
    timeoutRemaining = 0,
    medicalRemaining = 0,
    timeoutLimit = 0,
    medicalLimit = 0,
    onTimeout,
    onMedical,
    breakDisabled = false,
    preStart = false,
    layout = getRefereeBoardLayout(900, 300),
  }) {
    const t = useTokens();
    const accent = panelSide === "left" ? "#08c9f7" : "#9fe92f";
    const panelBg = t.dark
      ? panelSide === "left" ? "#03253aa0" : "#06271baa"
      : panelSide === "left" ? "#eaf9ff" : "#f3fce4";

    const ordered = useMemo(() => {
      const withSlot = players.map((u) => ({
        u,
        uid: userIdOf(u),
        // Vị trí sân giao HIỆN TẠI (đổi ô theo điểm chẵn/lẻ) — người giao di
        // chuyển giữa 2 ô mỗi điểm, vẫn đúng người cho tới khi đổi tay.
        slot: Number(slotsNow?.[userIdOf(u)] ?? 99),
      }));
      withSlot.sort((a, b) => a.slot - b.slot);
      // Ô 1 = sân giao bên phải (điểm CHẴN, slot 1) = DƯỚI với đội bên TRÁI /
      // TRÊN với đội bên PHẢI. Panel phải giữ slot tăng (slot1 trên); panel
      // trái đảo lại (slot1 xuống dưới).
      if (panelSide === "left") withSlot.reverse();
      return withSlot.map((x) => x.u);
    }, [players, slotsNow, panelSide]);

    const p1 = ordered[0];
    const p2 = ordered[1];

    const isServerP1 =
      teamKey === activeSide && playerMatchesId(p1, serverUidShow);
    const isServerP2 =
      teamKey === activeSide && playerMatchesId(p2, serverUidShow);

    const swapPlayersButton = (ordered.length > 1 && (
            <Ripple
              onPress={onSwap}
              style={[
                s.refereeSwapPlayers,
                { height: layout.swapHeight, minHeight: layout.swapHeight, paddingVertical: 0, borderColor: `${accent}99`, backgroundColor: `${accent}1c` },
              ]}
              rippleContainerBorderRadius={10}
              accessibilityLabel={`Đổi vị trí hai vận động viên đội ${panelSide === "left" ? "bên trái" : "bên phải"}`}
            >
              <MaterialIcons name="swap-vert" size={Math.round(18 * layout.scale)} color={accent} />
              <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ color: accent, fontSize: Math.max(11, Math.round(13 * layout.scale)), fontWeight: "800" }}>Đổi vị trí</Text>
            </Ripple>
          ));

    return (
      <View
        testID={`referee-team-${panelSide}`}
        style={[
          s.teamBox,
          compact && s.teamBoxCompact,
          airy && s.teamBoxAiry,
          airyWide && s.teamBoxAiryWide,
          s.refereeTeamBox,
          {
            padding: layout.padding,
            gap: layout.gap,
            ...(layout.portrait ? { flex: 1, minHeight: layout.teamMinHeight } : {}),
            backgroundColor: panelBg,
            borderColor: accent,
            borderWidth: isServing ? 4 : 3,
            shadowColor: accent,
            shadowOpacity: t.dark ? 0.55 : 0,
            shadowRadius: 12,
          },
        ]}
      >
        {layout.portrait ? <View style={{ width: "100%", minWidth: 0, flexDirection: "row", alignItems: "center", gap: layout.gap, height: layout.headerHeight }}>
          <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={{ flex: 1, minWidth: 0, fontSize: layout.titleFont, fontWeight: "900", color: accent }}>
            ĐỘI {teamKey}{isServing && !preStart ? " · ĐANG GIAO" : ""}{teamName && source?.meta?.mlp?.dualId ? ` · ${teamName}` : ""}
          </Text>
          {swapPlayersButton}
        </View> : (<View
            style={{
              width: "100%",
              height: layout.headerHeight,
              flexShrink: 0,
              justifyContent: "center",
              paddingHorizontal: 2,
              paddingVertical: 0,
              borderBottomWidth: 1,
              borderBottomColor: `${accent}66`,
              marginBottom: 0,
              alignItems: "center",
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                fontSize: layout.titleFont,
                lineHeight: layout.titleLine,
                fontWeight: "900",
                color: t.colors.text,
                textAlign: "center",
              }}
              maxFontSizeMultiplier={1.3}
            >
              {teamName || (panelSide === "left" ? "Đội bên trái" : "Đội bên phải")}
            </Text>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[s.refereeTeamSide, { color: accent, fontSize: layout.sideFont, lineHeight: layout.sideLine, marginTop: 1 }]}>
              {isServing && !preStart ? "ĐANG GIAO" : panelSide === "left" ? "ĐỘI BÊN TRÁI" : "ĐỘI BÊN PHẢI"}
            </Text>
        </View>)}
        <View
          testID={`referee-players-${panelSide}`}
          style={[
            s.teamStack,
            compact && s.teamStackCompact,
            airy && s.teamStackAiry,
            airyWide && s.teamStackAiryWide,
            s.refereeTeamStack,
            { minHeight: ordered.length > 1 ? layout.stackHeight : layout.badgeHeight, gap: layout.gap, paddingVertical: 0 },
            layout.portrait && { flex: 0, flexDirection: "row", alignItems: "center", justifyContent: "flex-start" },
          ]}
        >
          {p1 ? (
            <NameBadge
              user={p1}
              source={source}
              isServer={!!isServerP1}
              onPressAvatar={onPressAvatar}
              compact={compact}
              accent={accent}
              layout={layout}
            />
          ) : null}

          {!layout.portrait && swapPlayersButton}

          {p2 ? (
            <NameBadge
              user={p2}
              source={source}
              isServer={!!isServerP2}
              onPressAvatar={onPressAvatar}
              compact={compact}
              accent={accent}
              layout={layout}
            />
          ) : null}
        </View>
        <View testID={`referee-breaks-${panelSide}`} style={[s.refereeBreakRow, { gap: layout.gap, flexShrink: 0 }, layout.breakStacked && { flexDirection: "column", alignItems: "stretch" }]}>
          <Ripple
            onPress={() => onTimeout?.(panelSide)}
            disabled={breakDisabled || timeoutRemaining <= 0}
            rippleContainerBorderRadius={10}
            accessibilityLabel={`Timeout đội ${panelSide === "left" ? "bên trái" : "bên phải"}, còn ${timeoutRemaining} trên ${timeoutLimit} quyền`}
            style={[
              s.refereeBreakButton,
              { height: layout.breakHeight, minHeight: layout.breakHeight, gap: Math.max(3, Math.round(5 * layout.scale)) },
              { backgroundColor: preStart ? "#26384f" : "#9a5a0b", borderColor: preStart ? "#62758a" : "#ffc238" },
              (breakDisabled || timeoutRemaining <= 0) && s.btnDisabled,
              preStart && { opacity: 0.9 },
            ]}
          >
            {!preStart ? <LinearGradient colors={["#b8730b", "#805012"]} style={StyleSheet.absoluteFill} pointerEvents="none" /> : null}
            <MaterialIcons name="timer" size={Math.round(21 * layout.scale)} color={preStart ? "#becbdb" : "#fff"} />
            <View style={{ alignItems: "center" }}>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[s.refereeBreakText, { fontSize: layout.breakFont, lineHeight: layout.breakLine }, preStart && s.refereeBreakPreStartText]}>Timeout</Text>
              <Text maxFontSizeMultiplier={1.3} style={[s.refereeBreakCount, { fontSize: layout.breakCountFont, lineHeight: layout.breakCountLine }, preStart && s.refereeBreakPreStartText]}>{timeoutRemaining}/{timeoutLimit}</Text>
            </View>
          </Ripple>
          <Ripple
            onPress={() => onMedical?.(panelSide)}
            disabled={breakDisabled || medicalRemaining <= 0}
            rippleContainerBorderRadius={10}
            accessibilityLabel={`Nghỉ y tế đội ${panelSide === "left" ? "bên trái" : "bên phải"}, còn ${medicalRemaining} trên ${medicalLimit} quyền`}
            style={[
              s.refereeBreakButton,
              { height: layout.breakHeight, minHeight: layout.breakHeight, gap: Math.max(3, Math.round(5 * layout.scale)) },
              { backgroundColor: preStart ? "#26384f" : "#a52b3a", borderColor: preStart ? "#62758a" : "#f04b5b" },
              (breakDisabled || medicalRemaining <= 0) && s.btnDisabled,
              preStart && { opacity: 0.9 },
            ]}
          >
            {!preStart ? <LinearGradient colors={["#c33948", "#8e2637"]} style={StyleSheet.absoluteFill} pointerEvents="none" /> : null}
            <MaterialIcons name="medical-services" size={Math.round(21 * layout.scale)} color={preStart ? "#becbdb" : "#fff"} />
            <View style={{ alignItems: "center" }}>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[s.refereeBreakText, { fontSize: layout.breakFont, lineHeight: layout.breakLine }, preStart && s.refereeBreakPreStartText]}>Y tế</Text>
              <Text maxFontSizeMultiplier={1.3} style={[s.refereeBreakCount, { fontSize: layout.breakCountFont, lineHeight: layout.breakCountLine }, preStart && s.refereeBreakPreStartText]}>{medicalRemaining}/{medicalLimit}</Text>
            </View>
          </Ripple>
        </View>
      </View>
    );
  },
  (prev, next) => {
    return (
      prev.teamKey === next.teamKey &&
      prev.isServing === next.isServing &&
      prev.activeSide === next.activeSide &&
      prev.serverUidShow === next.serverUidShow &&
      prev.players === next.players &&
      prev.slotsNow === next.slotsNow &&
      prev.compact === next.compact &&
      prev.airy === next.airy &&
      prev.airyWide === next.airyWide &&
      prev.teamName === next.teamName &&
      prev.panelSide === next.panelSide &&
      prev.timeoutRemaining === next.timeoutRemaining &&
      prev.medicalRemaining === next.medicalRemaining &&
      prev.timeoutLimit === next.timeoutLimit &&
      prev.medicalLimit === next.medicalLimit &&
      prev.breakDisabled === next.breakDisabled &&
      prev.preStart === next.preStart &&
      prev.layout === next.layout &&
      prev.onTimeout === next.onTimeout &&
      prev.onMedical === next.onMedical
    );
  },
);

function RefereeScoreActions({ portrait, children, style }) {
  const [left, middle, right] = React.Children.toArray(children);
  if (!portrait) return <View style={style}>{children}</View>;
  const fitButton = (button) => {
    if (!React.isValidElement(button)) return button;
    const element = button as React.ReactElement<{ style?: StyleProp<ViewStyle> }>;
    return React.cloneElement(element, {
      style: [element.props.style, { width: "100%", minWidth: 0, flex: 0, flexBasis: "auto", flexGrow: 0, flexShrink: 0 }],
    });
  };
  return <View testID="referee-portrait-actions" style={[style, { flexDirection: "column", flex: 0, flexBasis: "auto", width: "100%", minWidth: 0, alignItems: "stretch" }]}>
    <View style={{ flexDirection: "row", gap: 8, width: "100%", minWidth: 0 }}>
      <View style={{ flex: 1, flexBasis: 0, width: 0, minWidth: 0 }}>{fitButton(left)}</View>
      <View style={{ flex: 1, flexBasis: 0, width: 0, minWidth: 0 }}>{fitButton(right)}</View>
    </View>
    {fitButton(middle)}
  </View>;
}

function RefereeBoardRow({ layout, style, children }: {
  layout: RefereeBoardLayout;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const [left, center, right] = React.Children.toArray(children);
  if (!layout.stacked) return <View testID="referee-landscape-columns" style={[style, { width: "100%", minWidth: 0 }]}>
    {[left, center, right].map((child, index) => <View key={index} testID={`referee-column-${index}`} style={{ flex: 1, flexBasis: 0, width: 0, minWidth: 0, alignItems: "stretch" }}>{child}</View>)}
  </View>;
  if (layout.portrait) return <View style={[style, { flexDirection: "column" }]}>
    <View style={{ height: layout.centerMinHeight, flexShrink: 0 }}>{center}</View>
    {left}{right}
  </View>;
  return (
    <View style={[style, { flexDirection: "column" }]}>
      <View style={{ height: layout.centerMinHeight }}>{center}</View>
      <View style={{ flex: 1, minHeight: layout.teamMinHeight, flexDirection: "row", gap: layout.gap }}>{left}{right}</View>
    </View>
  );
}

function WinTargetTuner({ value, base, onToggle }) {
  const boosted = Number(value) > Number(base);
  const padded = String(value).padStart(2, "0");
  const tens = padded[0];
  const ones = padded[1];

  return (
    <View style={s.winRowAbsolute}>
      <View style={s.winPairRow}>
        <View style={s.winDigitBubble}>
          <Text style={s.winDigitText}>{tens}</Text>
        </View>
        <View style={s.winDigitBubble}>
          <Text style={s.winDigitText}>{ones}</Text>
        </View>
      </View>

      <View style={s.winCenterRow}>
        <Ripple
          onPress={onToggle}
          rippleContainerBorderRadius={999}
          style={[
            s.winAdjustBubble,
            boosted ? s.winAdjustMinus : s.winAdjustPlus,
          ]}
        >
          <MaterialIcons
            name={boosted ? "remove" : "add"}
            size={14}
            color="#fff"
          />
        </Ripple>
        <Ripple
          onPress={onToggle}
          rippleContainerBorderRadius={999}
          style={[
            s.winAdjustBubble,
            boosted ? s.winAdjustMinus : s.winAdjustPlus,
          ]}
        >
          <MaterialIcons
            name={boosted ? "remove" : "add"}
            size={14}
            color="#fff"
          />
        </Ripple>
      </View>

      <View style={s.winPairRow}>
        <View style={s.winDigitBubble}>
          <Text style={s.winDigitText}>{tens}</Text>
        </View>
        <View style={s.winDigitBubble}>
          <Text style={s.winDigitText}>{ones}</Text>
        </View>
      </View>
    </View>
  );
}

const MatchElapsedClock = memo(function MatchElapsedClock({ startedAt, finishedAt, running, style }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    if (!running) return;
    const interval = setInterval(tick, 1000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") tick();
    });
    return () => { clearInterval(interval); subscription.remove(); };
  }, [startedAt, finishedAt, running]);
  return <Text testID="referee-elapsed-time" accessibilityLabel="Thời gian trận đấu" maxFontSizeMultiplier={1.2} style={style}>
    {formatMatchElapsed(startedAt, finishedAt || now)}
  </Text>;
});

// Đặt cái này ở bên ngoài RefereeJudgePanel
const BreakTimer = memo(function BreakTimer({ endTime, style }) {
  const [display, setDisplay] = useState("00:00");

  useEffect(() => {
    if (!endTime) return;

    const tick = () => {
      const remaining = endTime - Date.now();
      if (remaining <= 0) {
        setDisplay("00:00");
      } else {
        const m = Math.floor(remaining / 60000)
          .toString()
          .padStart(2, "0");
        const s = Math.floor((remaining % 60000) / 1000)
          .toString()
          .padStart(2, "0");
        setDisplay(`${m}:${s}`);
      }
    };

    tick(); // chạy ngay lập tức
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [endTime]);

  return <Text style={style}>{display}</Text>;
});

/* ✅ COMPONENT: TIMEOUT HEADER (Fix: Right Team Gray Direction) */
const TimeoutHeader = memo(function TimeoutHeader({
  leftTO,
  leftMed,
  rightTO,
  rightMed,
  limitTO,
  limitMed,
  timeoutMinutes,
  onTimeout,
  onMedical,
  disabled,
  compact = false,
}) {
  const t = useTokens();
  const isDisabled = disabled;
  const usedBubbleTone = t.dark
    ? { backgroundColor: "#1f2937", borderColor: "#334155", foreground: "#94a3b8" }
    : { backgroundColor: "#e2e8f0", borderColor: "#cbd5e1", foreground: "#475569" };
  const timeoutBubbleTone = t.dark
    ? { backgroundColor: "#92400e", borderColor: "#f59e0b", foreground: "#fef3c7" }
    : { backgroundColor: "#fbbf24", borderColor: "#f59e0b", foreground: "#111827" };
  const medicalBubbleTone = t.dark
    ? { backgroundColor: "#7f1d1d", borderColor: "#ef4444", foreground: "#fee2e2" }
    : { backgroundColor: "#ef4444", borderColor: "#dc2626", foreground: "#ffffff" };

  const leftScrollRef = useRef(null);
  const rightScrollRef = useRef(null);

  // --- Helper: Render Button ---
  const renderBtn = (type, remaining, totalLimit, teamSideUI) => {
    let buttons = [];
    const limit = totalLimit || (type === "med" ? 1 : 2);

    for (let i = 0; i < limit; i++) {
      // Logic: i chạy từ 0 -> limit.
      // Nếu còn 2, limit 3: i=0(Active), i=1(Active), i=2(Used)
      const isUsed = i >= remaining;
      const isMed = type === "med";

      const tone = isUsed
        ? usedBubbleTone
        : isMed
          ? medicalBubbleTone
          : timeoutBubbleTone;

      buttons.push(
        <Ripple
          key={`${type}-${teamSideUI}-${i}`}
          onPress={() =>
            !isUsed && (isMed ? onMedical(teamSideUI) : onTimeout(teamSideUI))
          }
          disabled={isDisabled || isUsed}
          rippleContainerBorderRadius={999}
          style={{ marginHorizontal: compact ? 1.5 : 3 }}
        >
          <View
            style={[
              isMed ? s.winAdjustBubble : s.winDigitBubble,
              compact && (isMed ? s.winAdjustBubbleCompact : s.winDigitBubbleCompact),
              {
                backgroundColor: tone.backgroundColor,
                borderColor: tone.borderColor,
              },
              isDisabled && !isUsed && { opacity: 0.5 },
            ]}
          >
            {isMed ? (
              <MaterialIcons
                name="add"
                size={compact ? 12 : 14}
                color={tone.foreground}
              />
            ) : (
              <Text
                style={[
                  s.winDigitText,
                  compact && s.winDigitTextCompact,
                  { color: tone.foreground },
                ]}
              >
                {timeoutMinutes || 1}
              </Text>
            )}
          </View>
        </Ripple>,
      );
    }

    // 🔥 FIX QUAN TRỌNG Ở ĐÂY:
    // Với đội PHẢI (right): Đảo ngược mảng để các nút "Used" (Xám) nằm bên Trái, "Active" nằm bên Phải.
    // Kết quả: [Used] [Used] [Active] -> Đúng ý "xám từ trái qua phải"
    if (teamSideUI === "right") {
      return buttons.reverse();
    }

    return buttons;
  };

  // --- Scroll Hint Arrow ---
  const ScrollBtn = ({ dir, onPress }) => (
    <Ripple
      onPress={onPress}
      rippleContainerBorderRadius={999}
      style={[
        s.timeoutScrollBtn,
        compact && s.timeoutScrollBtnCompact,
      ]}
    >
      <MaterialIcons
        name={dir === "left" ? "chevron-left" : "chevron-right"}
        size={compact ? 18 : 22}
        color={t.muted}
      />
    </Ripple>
  );

  return (
    <View style={[s.winRowAbsolute, compact && s.winRowInlineCompact]}>
      {/* ================= TRÁI (LEFT TEAM) ================= */}
      <View
        style={{
          flex: 1,
          marginRight: compact ? 4 : 8,
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <ScrollBtn
          dir="left"
          onPress={() =>
            leftScrollRef.current?.scrollTo({ x: 0, animated: true })
          }
        />

        <ScrollView
          ref={leftScrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          onContentSizeChange={() =>
            leftScrollRef.current?.scrollToEnd({ animated: false })
          }
          contentContainerStyle={{
            alignItems: "center",
            paddingHorizontal: compact ? 0 : 2,
            justifyContent: "flex-end",
            flexGrow: 1,
          }}
        >
          {renderBtn("to", leftTO, limitTO, "left")}
          {renderBtn("med", leftMed, limitMed, "left")}
        </ScrollView>
      </View>

      {/* ================= PHẢI (RIGHT TEAM) ================= */}
      <View
        style={{
          flex: 1,
          marginLeft: compact ? 4 : 8,
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <ScrollView
          ref={rightScrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            alignItems: "center",
            paddingHorizontal: compact ? 0 : 2,
            justifyContent: "flex-start",
            flexGrow: 1,
          }}
        >
          {/* Thứ tự gọi hàm renderBtn vẫn giữ nguyên, logic đảo nằm bên trong hàm */}
          {renderBtn("med", rightMed, limitMed, "right")}
          {renderBtn("to", rightTO, limitTO, "right")}
        </ScrollView>

        <ScrollBtn
          dir="right"
          onPress={() =>
            rightScrollRef.current?.scrollToEnd({ animated: true })
          }
        />
      </View>
    </View>
  );
});

const ColorCoinToss = memo(function ColorCoinToss({ disabled, onClose }) {
  const t = useTokens();
  const [phase, setPhase] = useState("idle"); // idle|running|done
  const [active, setActive] = useState("blue");
  const [result, setResult] = useState(null);

  const flipRef = useRef(null);
  const stopRef = useRef(null);
  const startAtRef = useRef(0);
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  const clearTimers = useCallback(() => {
    if (flipRef.current) {
      clearTimeout(flipRef.current);
      flipRef.current = null;
    }
    if (stopRef.current) {
      clearTimeout(stopRef.current);
      stopRef.current = null;
    }
  }, []);
  useEffect(() => () => clearTimers(), [clearTimers]);

  const tickFlip = useCallback(() => {
    const elapsed = Date.now() - startAtRef.current;
    const delay = Math.round(90 + 700 * Math.min(1, elapsed / 5000));
    setActive((p) => (p === "blue" ? "red" : "blue"));
    flipRef.current = setTimeout(tickFlip, delay);
  }, []);

  const start = useCallback(() => {
    if (disabled || phase === "running") return;
    clearTimers();
    setResult(null);
    setPhase("running");
    setActive(Math.random() < 0.5 ? "blue" : "red");
    startAtRef.current = Date.now();
    tickFlip();
    stopRef.current = setTimeout(() => {
      if (flipRef.current) clearTimeout(flipRef.current);
      const finalColor = activeRef.current;
      setPhase("done");
      setResult(finalColor);
      setActive(finalColor);
    }, 5000);
  }, [disabled, phase, clearTimers, tickFlip]);

  const reset = useCallback(() => {
    clearTimers();
    setPhase("idle");
    setActive("blue");
    setResult(null);
  }, [clearTimers]);

  const barColor =
    phase === "idle"
      ? t.colors.border
      : active === "blue"
        ? "#0a84ff"
        : "#ef4444";

  const Panel = ({ kind }) => {
    const label = kind === "blue" ? "ĐỘI XANH" : "ĐỘI ĐỎ";
    const isWin = phase === "done" && result === kind;
    const borderColor = isWin
      ? kind === "blue"
        ? "#0a84ff"
        : "#ef4444"
      : t.colors.border;
    const pulse =
      phase === "running" && active === kind
        ? { shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 8 }
        : null;
    return (
      <View
        style={[
          s.coinPanel,
          { borderColor, backgroundColor: t.colors.card },
          pulse,
        ]}
      >
        <Text style={[s.coinTitle, { color: t.colors.text }]}>{label}</Text>
        <View
          style={[
            s.chip,
            {
              backgroundColor: (kind === "blue" ? "#0a84ff" : "#ef4444") + "22",
            },
          ]}
        >
          <Text
            style={{
              color: kind === "blue" ? "#0a84ff" : "#ef4444",
              fontWeight: "700",
            }}
          >
            {label}
          </Text>
        </View>
        {isWin && (
          <View
            style={[
              s.badge,
              { backgroundColor: kind === "blue" ? "#0a84ff" : "#ef4444" },
            ]}
          >
            <Text style={{ color: "#fff", fontSize: 10, fontWeight: "800" }}>
              KẾT QUẢ
            </Text>
          </View>
        )}
      </View>
    );
  };

  return (
    <View
      style={[
        s.card,
        { backgroundColor: t.colors.card, borderColor: t.colors.border },
      ]}
    >
      <View style={[s.rowBetween, { marginBottom: 8 }]}>
        <View
          style={[
            s.topBar,
            { backgroundColor: barColor, flex: 1, marginRight: 10 },
          ]}
        />
      </View>

      <View style={[s.row, { justifyContent: "center", marginBottom: 8 }]}>
        {phase === "running" && (
          <View
            style={[
              s.chip,
              {
                backgroundColor: "#0a84ff11",
                borderWidth: 0,
                paddingVertical: 6,
                paddingHorizontal: 10,
              },
            ]}
          >
            <Text style={{ color: "#0a84ff" }}>
              Đang bốc thăm: {active === "blue" ? "Đội Xanh" : "Đội Đỏ"}
            </Text>
          </View>
        )}
        {phase === "done" && result && (
          <View
            style={[
              s.chip,
              {
                backgroundColor:
                  (result === "blue" ? "#0a84ff" : "#ef4444") + "22",
                borderWidth: 0,
                paddingVertical: 6,
                paddingHorizontal: 10,
              },
            ]}
          >
            <Text
              style={{
                color: result === "blue" ? "#0a84ff" : "#ef4444",
                fontWeight: "700",
              }}
            >
              KẾT QUẢ: {result === "blue" ? "Đội Xanh" : "Đội Đỏ"}
            </Text>
          </View>
        )}
      </View>

      <View style={[s.rowBetween, { marginBottom: 8 }]}>
        <Text style={[s.h6, { color: t.colors.text }]}>Bốc thăm màu (5s)</Text>
        <View style={s.row}>
          <Ripple
            onPress={start}
            disabled={disabled || phase === "running"}
            style={[
              s.btnPrimary,
              { backgroundColor: disabled ? "#9ca3af" : "#0a84ff" },
              disabled && s.btnDisabled,
            ]}
          >
            <MaterialIcons name="casino" size={16} color="#fff" />
            <Text style={s.btnPrimaryText}>Bắt đầu</Text>
          </Ripple>
          <Ripple
            onPress={reset}
            disabled={phase === "running"}
            style={[
              s.btnOutline,
              {
                marginLeft: 8,
                borderColor: t.colors.border,
                backgroundColor: t.colors.card,
              },
            ]}
          >
            <MaterialIcons name="restart-alt" size={16} color={t.colors.text} />
            <Text style={[s.btnOutlineText, { color: t.colors.text }]}>
              Reset
            </Text>
          </Ripple>
        </View>
      </View>

      <View style={[s.row, { gap: 12 }]}>
        <Panel kind="blue" />
        <Panel kind="red" />
      </View>
    </View>
  );
});

const ServeDrawPanel = memo(function ServeDrawPanel({ visible, leftName, rightName, leftCode = "A", rightCode = "B", soundEnabled = false, onApply }: {
  visible: boolean;
  leftName: string;
  rightName: string;
  leftCode?: string;
  rightCode?: string;
  soundEnabled?: boolean;
  onApply: (side: "left" | "right") => void;
}) {
  const drawSounds = useServeDrawSounds(visible, soundEnabled);
  const { width, height } = useWindowDimensions();
  const small = width < 760 || height < 380;
  const tiny = width < 650;
  const narrow = width < 540;
  const [mode, setMode] = useState<"color" | "coin" | "wheel">("coin");
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const [result, setResult] = useState<"left" | "right" | null>(null);
  const [previewSide, setPreviewSide] = useState<"left" | "right">("left");
  const drawProgress = useRef(new Animated.Value(0)).current;
  const spinAngle = useRef(new Animated.Value(0)).current;
  const resultReveal = useRef(new Animated.Value(1)).current;
  const drawAnimationRef = useRef<Animated.CompositeAnimation | null>(null);
  const resultAnimationRef = useRef<Animated.CompositeAnimation | null>(null);
  const drawingRef = useRef(false);
  const drawGenerationRef = useRef(0);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const clearDraw = useCallback(() => {
    drawSounds.stop();
    drawGenerationRef.current += 1;
    if (tickRef.current) clearInterval(tickRef.current);
    drawAnimationRef.current?.stop();
    resultAnimationRef.current?.stop();
    drawAnimationRef.current = null;
    resultAnimationRef.current = null;
    drawingRef.current = false;
    tickRef.current = null;
  }, [drawSounds]);
  useEffect(() => () => clearDraw(), [clearDraw]);
  useEffect(() => {
    if (!visible) {
      clearDraw();
      drawProgress.setValue(0);
      spinAngle.setValue(0);
      resultReveal.setValue(1);
      setPhase("idle");
      setResult(null);
    }
  }, [visible, clearDraw, drawProgress, spinAngle, resultReveal]);

  const chooseMode = (nextMode: "color" | "coin" | "wheel") => {
    if (drawingRef.current) return;
    clearDraw();
    drawProgress.setValue(0);
    spinAngle.setValue(0);
    resultReveal.setValue(1);
    setMode(nextMode);
    setPhase("idle");
    setResult(null);
    setPreviewSide("left");
  };
  const startDraw = () => {
    if (drawingRef.current) return;
    clearDraw();
    drawingRef.current = true;
    const generation = drawGenerationRef.current;
    drawProgress.setValue(0);
    spinAngle.setValue(0);
    resultReveal.setValue(1);
    const winner = Math.random() < 0.5 ? "left" : "right";
    setResult(null);
    setPreviewSide("left");
    setPhase("running");
    drawSounds.start(mode);
    const finishAngle = mode === "coin"
      ? 1800 + (winner === "right" ? 180 : 0)
      : 2160 + (winner === "right" ? 270 : 90);
    const startedAt = Date.now();
    tickRef.current = setInterval(() => {
      const progress = Math.min(1, (Date.now() - startedAt) / 2200);
      const angle = finishAngle * (1 - Math.pow(1 - progress, 3));
      const choice = mode === "color" ? Math.floor(progress * 14) : Math.floor((angle + (mode === "coin" ? 90 : 0)) / 180);
      setPreviewSide(mode === "color" && progress > 0.86 ? winner : choice % 2 === 0 ? "left" : "right");
    }, 80);
    const animation = Animated.parallel([
      Animated.timing(drawProgress, { toValue: 1, duration: 2200, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(spinAngle, { toValue: finishAngle, duration: 2200, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    drawAnimationRef.current = animation;
    animation.start(({ finished }) => {
      if (!finished || generation !== drawGenerationRef.current) return;
      drawAnimationRef.current = null;
      clearDraw();
      setPreviewSide(winner);
      setResult(winner);
      setPhase("done");
      drawSounds.finish();
      resultReveal.setValue(0);
      const reveal = Animated.timing(resultReveal, { toValue: 1, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true });
      resultAnimationRef.current = reveal;
      const revealGeneration = drawGenerationRef.current;
      reveal.start(({ finished: revealed }) => { if (revealed && revealGeneration === drawGenerationRef.current) resultAnimationRef.current = null; });
    });
  };
  const modes = [
    { key: "color", label: "Bốc màu", hint: "Chọn 1 trong 2 màu" },
    { key: "coin", label: "Tung đồng xu", hint: "Ngửa hoặc Sấp" },
    { key: "wheel", label: "Vòng quay đội", hint: "Chọn ngẫu nhiên 1 đội" },
  ] as const;
  const shownSide = result || previewSide;
  const highlightedSide = phase === "idle" ? null : shownSide;
  const rotation = useMemo(() => spinAngle.interpolate({ inputRange: [0, 360], outputRange: ["0deg", "360deg"] }), [spinAngle]);
  const backRotation = useMemo(() => spinAngle.interpolate({ inputRange: [0, 360], outputRange: ["180deg", "540deg"] }), [spinAngle]);
  const counterRotation = useMemo(() => spinAngle.interpolate({ inputRange: [0, 360], outputRange: ["0deg", "-360deg"] }), [spinAngle]);
  const tokenTransform = useMemo<Animated.WithAnimatedValue<ViewStyle["transform"]>>(() => mode === "coin" ? [
    { translateY: drawProgress.interpolate({ inputRange: [0, 0.15, 0.48, 0.78, 1], outputRange: [0, small ? -10 : -18, small ? -14 : -24, -5, 0] }) },
    { rotateZ: drawProgress.interpolate({ inputRange: [0, 0.35, 0.7, 1], outputRange: ["0deg", "-12deg", "8deg", "0deg"] }) },
  ] : mode === "wheel" ? [{ rotate: rotation }] : [
    { scale: drawProgress.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [1, 0.9, 1.04, 0.94, 1] }) },
  ], [mode, small, rotation, drawProgress]);
  const tokenSize = mode === "wheel" ? small ? tiny ? 92 : 110 : 144 : small ? tiny ? 70 : 90 : 122;
  const shuffleTransforms = useMemo(() => {
    const travel = tokenSize * 0.24;
    const inputRange = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1];
    const left: Animated.WithAnimatedValue<ViewStyle["transform"]> = [
      { translateX: drawProgress.interpolate({ inputRange, outputRange: [0, travel, 0, travel, 0, travel, 0, 0] }) },
      { rotate: drawProgress.interpolate({ inputRange: [0, 0.3, 0.6, 1], outputRange: ["-8deg", "8deg", "-8deg", "-8deg"] }) },
    ];
    const right: Animated.WithAnimatedValue<ViewStyle["transform"]> = [
      { translateX: drawProgress.interpolate({ inputRange, outputRange: [0, -travel, 0, -travel, 0, -travel, 0, 0] }) },
      { rotate: drawProgress.interpolate({ inputRange: [0, 0.3, 0.6, 1], outputRange: ["8deg", "-8deg", "8deg", "8deg"] }) },
    ];
    return { left, right };
  }, [drawProgress, tokenSize]);
  const resultAnimatedStyle = useMemo(() => ({
    opacity: resultReveal.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
    transform: [{ scale: resultReveal.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }],
  }), [resultReveal]);
  const leftChoice = mode === "coin" ? "Ngửa" : mode === "color" ? "Xanh dương" : `Đội ${leftCode}`;
  const rightChoice = mode === "coin" ? "Sấp" : mode === "color" ? "Đỏ" : `Đội ${rightCode}`;
  const rightAccent = mode === "coin" ? DRAW_GOLD : DRAW_RED;
  const resultLabel = result === "left" ? `Đội ${leftCode}` : `Đội ${rightCode}`;

  return (
    <View style={s.serveDrawWrap}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, minHeight: narrow ? 440 : small ? 204 : 260 }} bounces={false}>
      <View style={[s.serveDrawBody, narrow && { flexDirection: "column" }]}>
        <View style={[s.serveDrawModes, small && { padding: 5, gap: 6 }, narrow && { width: "100%", flexDirection: "row", minHeight: 158 }]}>
          {modes.map((option) => {
            const selected = mode === option.key;
            return (
              <Ripple
                key={option.key}
                onPress={() => chooseMode(option.key)}
                disabled={phase === "running"}
                rippleContainerBorderRadius={14}
                style={[s.serveDrawMode, small && { paddingHorizontal: 5, gap: 5 }, narrow && { flexDirection: "column", justifyContent: "center", paddingVertical: 6 }, selected && s.serveDrawModeSelected]}
              >
                <View style={[s.serveDrawModeIcon, small && { width: 28 }]}>
                  {option.key === "color" ? <DrawColorPair size={small ? 28 : 44} /> : option.key === "wheel" ? <TwoTeamWheel size={small ? 28 : 44} /> : <Image source={require("@/assets/images/serve-draw-toss.png")} style={{ width: small ? 28 : 44, height: small ? 28 : 44 }} contentFit="contain" />}
                </View>
                <View style={[{ flex: 1, minWidth: 0 }, narrow && { flex: 0, flexBasis: "auto", flexShrink: 0, width: "100%" }]}>
                  <Text numberOfLines={2} maxFontSizeMultiplier={1.3} style={{ color: selected ? "#12c8f8" : "#f0f5ff", fontWeight: "900", fontSize: small ? 12 : 17 }}>{option.label}</Text>
                  <Text numberOfLines={2} maxFontSizeMultiplier={1.3} style={{ color: "#91a9c4", fontSize: small ? 10 : 12 }}>{option.hint}</Text>
                </View>
                <MaterialIcons name={selected ? "radio-button-checked" : "radio-button-unchecked"} size={small ? 18 : 25} color={selected ? "#12c8f8" : "#8da6c0"} />
              </Ripple>
            );
          })}
        </View>
        <LinearGradient colors={["#082441", "#061b32", "#04182f"]} style={[s.serveDrawStage, small && { padding: 7 }]}>
          <View style={s.serveDrawTeams}>
            <View style={s.serveDrawTeam}>
              <Text maxFontSizeMultiplier={1.3} style={[s.serveDrawTeamCaption, small && { fontSize: 10 }]}>{`Đội ${leftCode}${width > height ? " · Bên trái" : ""}`}</Text>
              <Text maxFontSizeMultiplier={1.3} style={[s.serveDrawTeamName, { color: "#10c6f6", fontSize: small ? 11 : 14 }]} numberOfLines={2}>{leftName || "Đội bên trái"}</Text>
              <View style={[s.serveDrawChoice, small && { height: 44, marginTop: 5 }, { borderColor: highlightedSide === "left" ? "#10c6f6" : "#0878a7", borderWidth: highlightedSide === "left" ? 2 : 1, backgroundColor: highlightedSide === "left" ? "#075779" : "#073451", shadowColor: "#10c6f6", shadowOpacity: highlightedSide === "left" ? 0.6 : 0, shadowRadius: 8 }]}>
                <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={[s.serveDrawChoiceText, small && { fontSize: 14 }]}>{leftChoice}</Text>
                <View style={[s.serveDrawChoiceLine, { backgroundColor: "#10c6f6" }]} />
              </View>
            </View>
            <View testID="serve-draw-token" style={[s.serveDrawToken, { width: tokenSize, height: tokenSize }]}>
              <Animated.View testID="serve-draw-motion" style={{ width: "100%", height: "100%", transform: tokenTransform }}>
                {mode === "color" && phase === "running" ? <>
                  <Animated.View testID="serve-draw-card-left" style={[s.serveDrawShuffleCard, { left: "12%", zIndex: previewSide === "left" ? 2 : 1, borderWidth: 0, transform: shuffleTransforms.left }]}>
                    <DrawCard side="left" code={leftCode} />
                  </Animated.View>
                  <Animated.View testID="serve-draw-card-right" style={[s.serveDrawShuffleCard, { left: "36%", zIndex: previewSide === "right" ? 2 : 1, borderWidth: 0, transform: shuffleTransforms.right }]}>
                    <DrawCard side="right" code={rightCode} />
                  </Animated.View>
                </> : mode === "color" ? phase === "done" && result ? <DrawCard side={result} code={result === "left" ? leftCode : rightCode} size={tokenSize} /> : <DrawColorPair size={tokenSize} /> : mode === "wheel" ? <TwoTeamWheel size={tokenSize} leftCode={leftCode} rightCode={rightCode} counterRotation={counterRotation} /> : phase === "running" ? <>
                  <Animated.View testID="serve-coin-front-motion" style={{ position: "absolute", backfaceVisibility: "hidden", transform: [{ perspective: 700 }, { rotateY: rotation }] }}><CoinFace side="left" size={tokenSize} /></Animated.View>
                  <Animated.View testID="serve-coin-back-motion" style={{ position: "absolute", backfaceVisibility: "hidden", transform: [{ perspective: 700 }, { rotateY: backRotation }] }}><CoinFace side="right" size={tokenSize} /></Animated.View>
                </> : <CoinFace side={result || "left"} size={tokenSize} />}
              </Animated.View>
              {mode === "wheel" ? <View pointerEvents="none" style={{ position: "absolute", top: -4, alignSelf: "center", borderLeftWidth: 7, borderRightWidth: 7, borderTopWidth: 12, borderLeftColor: "transparent", borderRightColor: "transparent", borderTopColor: "#f0f5ff" }} /> : null}
            </View>
            <View style={s.serveDrawTeam}>
              <Text maxFontSizeMultiplier={1.3} style={[s.serveDrawTeamCaption, small && { fontSize: 10 }]}>{`Đội ${rightCode}${width > height ? " · Bên phải" : ""}`}</Text>
              <Text maxFontSizeMultiplier={1.3} style={[s.serveDrawTeamName, { color: "#eaf3ff", fontSize: small ? 11 : 14 }]} numberOfLines={2}>{rightName || "Đội bên phải"}</Text>
              <View style={[s.serveDrawChoice, small && { height: 44, marginTop: 5 }, { borderColor: highlightedSide === "right" ? rightAccent : "#405570", borderWidth: highlightedSide === "right" ? 2 : 1, backgroundColor: highlightedSide === "right" ? `${rightAccent}35` : "#182c44", shadowColor: rightAccent, shadowOpacity: highlightedSide === "right" ? 0.6 : 0, shadowRadius: 8 }]}>
                <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={[s.serveDrawChoiceText, small && { fontSize: 14 }]}>{rightChoice}</Text>
                <View style={[s.serveDrawChoiceLine, { backgroundColor: rightAccent }]} />
              </View>
            </View>
          </View>
          <Animated.View testID="serve-draw-result" style={[s.serveDrawResult, small && { minHeight: 55 }, resultAnimatedStyle, { borderColor: phase === "done" ? (result === "left" ? DRAW_BLUE : rightAccent) : "#0b78a8" }]}>
            <Text maxFontSizeMultiplier={1.3} style={{ color: "#91a9c4", fontSize: small ? 11 : 14 }}>Kết quả:</Text>
            <Text numberOfLines={2} maxFontSizeMultiplier={1.3} style={{ color: phase === "done" ? (result === "left" ? DRAW_BLUE : rightAccent) : "#f0f5ff", fontWeight: "900", fontSize: small ? 15 : 21, textAlign: "center" }}>
              {phase === "done" ? `${resultLabel} giao trước` : phase === "running" ? "Đang bốc thăm..." : "Chạm bắt đầu để bốc thăm"}
            </Text>
          </Animated.View>
        </LinearGradient>
      </View>
      </ScrollView>
      <View style={[s.serveDrawFooter, { flexWrap: "wrap", paddingVertical: 6 }, small && { paddingHorizontal: 7 }]}>
        <View style={[s.serveDrawFooterNote, { minWidth: 135 }]}><MaterialIcons name="info-outline" size={small ? 16 : 19} color="#8da6c0" /><Text maxFontSizeMultiplier={1.3} style={{ color: "#91a9c4", fontSize: small ? 10 : 12, flex: 1 }}>Kết quả chỉ áp dụng sau khi xác nhận</Text></View>
        <Ripple onPress={startDraw} disabled={phase === "running"} style={[s.serveDrawFooterButton, s.serveDrawRetry, small && { paddingHorizontal: 10, minHeight: 44 }]}>
          <MaterialIcons name={phase === "idle" ? "casino" : "refresh"} size={21} color="#f0f5ff" />
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ color: "#f0f5ff", fontWeight: "900", fontSize: small ? 12 : 15 }}>{phase === "idle" ? "Bắt đầu" : "Tung lại"}</Text>
        </Ripple>
        <Ripple onPress={() => result && onApply?.(result)} disabled={phase !== "done"} style={[s.serveDrawFooterButton, s.serveDrawApply, { opacity: phase === "done" ? 1 : 0.45 }, small && { paddingHorizontal: 10, minHeight: 44 }]}>
          <MaterialIcons name="check-circle" size={21} color="#042033" />
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ color: "#042033", fontWeight: "900", fontSize: small ? 12 : 15 }}>Áp dụng đội giao trước</Text>
        </Ripple>
      </View>
    </View>
  );
});

/* ========= FULLSCREEN COURT PICKER ========= */
function CourtAssignModalFull({
  visible,
  onClose,
  matchId,
  currentCourtId,
  onAssigned,
  onLoadCourts,
  onAssignCourt,
  onUnassignCourt,
}) {
  const t = useTokens();
  const sport = (useTheme() as any).version === "v2" || IS_V3;
  const ModalRoot = sport ? View : SafeAreaView;
  const [courts, setCourts] = useState([]);
  const [courtsLoaded, setCourtsLoaded] = useState(false);
  const [courtsLoading, setCourtsLoading] = useState(false);
  const [courtsRefreshing, setCourtsRefreshing] = useState(false);
  const [courtsError, setCourtsError] = useState(null);
  const [assigning, setAssigning] = useState(false);
  const [unassigning, setUnassigning] = useState(false);

  const loadCourts = useCallback(
    async ({ refresh = false } = {}) => {
      if (!matchId || !onLoadCourts) return null;

      if (refresh) {
        setCourtsRefreshing(true);
      } else {
        setCourtsLoading(true);
      }

      try {
        const result = await Promise.resolve(
          onLoadCourts({ includeBusy: false }),
        );
        setCourts(Array.isArray(result?.items) ? result.items.filter(Boolean) : []);
        setCourtsError(null);
        setCourtsLoaded(true);
        return result;
      } catch (error) {
        setCourtsError(error);
        return null;
      } finally {
        setCourtsLoading(false);
        setCourtsRefreshing(false);
      }
    },
    [matchId, onLoadCourts],
  );

  useEffect(() => {
    setCourts([]);
    setCourtsLoaded(false);
    setCourtsLoading(false);
    setCourtsRefreshing(false);
    setCourtsError(null);
  }, [matchId]);

  useEffect(() => {
    if (!visible || !matchId || courtsLoaded) return;
    loadCourts();
  }, [visible, matchId, courtsLoaded, loadCourts]);

  const doAssign = async (courtId) => {
    try {
      setAssigning(true);
      await onAssignCourt?.({ courtId });
      const courtName =
        textOf(
          (courts.find((x) => (x?._id || x?.id) === courtId) || {}).name,
        ) || "";
      Alert.alert(
        "Đã gán sân",
        courtName ? `Sân: ${courtName}` : "Gán sân thành công",
      );
      onAssigned?.({ courtId });
      setCourtsLoaded(false);
      onClose?.();
    } catch (e) {
      const msg =
        textOf(e?.data?.message) || textOf(e?.error) || "Không thể gán sân";
      Alert.alert("Lỗi", msg);
      onAssigned?.({ error: msg });
    } finally {
      setAssigning(false);
    }
  };

  const clearAssign = async () => {
    try {
      setUnassigning(true);
      await onUnassignCourt?.();
      Alert.alert("Đã bỏ gán sân", "Trận đã được bỏ gán sân.");
      onAssigned?.({ courtId: null });
      setCourtsLoaded(false);
      onClose?.();
    } catch (e) {
      const msg =
        textOf(e?.data?.message) || textOf(e?.error) || "Không thể bỏ gán sân";
      Alert.alert("Lỗi", msg);
      onAssigned?.({ error: msg });
    } finally {
      setUnassigning(false);
    }
  };

  return (
    <AppModal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      supportedOrientations={[
        "portrait",
        "landscape-left",
        "landscape-right",
        "landscape",
      ]}
    >
      <RefereeModalSurface enabled={sport}>
      <ModalRoot
        testID="referee-court-modal"
        style={[s.fullModalWrap, { backgroundColor: sport ? M.surface : t.colors.background }]}
      >
        <View style={[s.rowBetween, { padding: 12 }, sport && modalStyles.header]}>
          <Text style={[s.h6, { color: t.colors.text }, sport && modalStyles.title]}>Gán sân</Text>
          <View style={[s.row, { gap: sport ? 8 : 6 }]}>
            <Ripple
              accessibilityRole="button" accessibilityLabel="Tải lại danh sách sân"
              onPress={() => loadCourts({ refresh: true })}
              disabled={courtsLoading || courtsRefreshing}
              style={[s.iconBtn, { backgroundColor: t.colors.card }, sport && modalStyles.headerIcon]}
              rippleContainerBorderRadius={8}
            >
              {courtsRefreshing ? (
                <ActivityIndicator size="small" color={sport ? M.primary : t.colors.primary} />
              ) : (
                <MaterialIcons name="refresh" size={18} color={sport ? M.text : t.colors.text} />
              )}
            </Ripple>
            <Ripple
              accessibilityRole="button" accessibilityLabel="Đóng gán sân"
              onPress={onClose}
              style={[s.iconBtn, { backgroundColor: t.colors.card }, sport && modalStyles.headerIcon]}
              rippleContainerBorderRadius={8}
            >
              <MaterialIcons name="close" size={18} color={sport ? M.text : t.colors.text} />
            </Ripple>
          </View>
        </View>

        <View style={{ flex: 1, paddingHorizontal: sport ? 16 : 12 }}>
          {courtsLoading ? (
            <View style={[s.center, { flex: 1 }]}>
              <ActivityIndicator />
            </View>
          ) : courtsError ? (
            <View
              style={[
                s.alertError,
                { backgroundColor: t.chipErrBg, borderColor: t.chipErrBd },
              ]}
            >
              <Text style={[s.alertText, { color: t.chipErrFg }]}>
                {textOf(courtsError?.data?.message) ||
                  textOf(courtsError?.error) ||
                  "Lỗi tải danh sách sân"}
              </Text>
            </View>
          ) : !courts.length ? (
            <View style={[s.center, { flex: 1 }]}>
              <Text style={{ color: t.colors.text }}>
                Không có sân khả dụng.
              </Text>
            </View>
          ) : (
            <ScrollView testID="referee-courts-scroll" style={{ flex: 1 }} contentContainerStyle={sport ? { gap: 12, paddingTop: 8, paddingBottom: 12 } : undefined}>
              {courts.map((c, idx) => {
                const id = c?._id || c?.id;
                const selected = String(currentCourtId || "") === String(id);
                return (
                  <Ripple
                    key={id || idx}
                    accessibilityRole="button" accessibilityLabel={textOf(c?.name)} accessibilityState={{ selected, disabled: assigning || unassigning }}
                    onPress={() => !(assigning || unassigning) && doAssign(id)}
                    style={[{
                      paddingVertical: 12,
                      borderBottomWidth: 1,
                      borderBottomColor: t.colors.border,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }, sport && { minHeight: 84, padding: 16, gap: 12, borderWidth: selected ? 2 : 1, borderBottomWidth: selected ? 2 : 1, borderColor: selected ? M.primary : M.border, backgroundColor: M.card, borderRadius: 16 }]}
                    rippleContainerBorderRadius={8}
                  >
                    <View style={[s.row, { gap: sport ? 18 : 8, flex: 1, minWidth: 0 }]}>
                      {sport ? <RefereeCourtIcon /> : <MaterialIcons name="stadium" size={18} color={t.colors.text} />}
                      <Text
                        style={{
                          fontWeight: "700",
                          color: sport ? M.text : t.colors.text,
                          flexShrink: 1, fontSize: sport ? 19 : undefined,
                        }}
                      >
                        {textOf(c?.name)}
                      </Text>
                    </View>
                    {selected ? (
                      <MaterialIcons
                        name="check-circle"
                        size={sport ? 30 : 18}
                        color={sport ? M.primary : "#10b981"}
                      />
                    ) : (
                      <MaterialIcons
                        name="chevron-right"
                        size={20}
                        color={sport ? M.muted : t.muted}
                      />
                    )}
                  </Ripple>
                );
              })}
            </ScrollView>
          )}
        </View>

        <View style={[{ padding: 12, borderTopWidth: 1, borderTopColor: t.colors.border }, sport && { padding: 16, borderTopWidth: 0 }]}>
          <View style={[s.rowBetween, sport && { gap: 10 }]}>
            <Ripple
              accessibilityRole="button" accessibilityLabel="Bỏ gán sân"
              onPress={clearAssign}
              style={[
                s.btnOutline,
                {
                  backgroundColor: t.colors.card,
                  borderColor: t.colors.border,
                },
                sport && modalStyles.button, sport && modalStyles.outlineButton,
              ]}
              rippleContainerBorderRadius={10}
            >
              {!sport ? <MaterialIcons name="block" size={16} color={t.colors.text} /> : null}
              <Text style={[s.btnOutlineText, { color: t.colors.text }, sport && modalStyles.buttonText]}>
                Bỏ gán sân
              </Text>
            </Ripple>
            <Ripple
              onPress={onClose}
              style={[s.btnPrimary, { backgroundColor: t.colors.primary }, sport && modalStyles.button, sport && modalStyles.primaryButton]}
              rippleContainerBorderRadius={10}
            >
              <Text style={[s.btnPrimaryText, sport && modalStyles.buttonText, sport && { color: M.primaryText }]}>Đóng</Text>
            </Ripple>
          </View>
        </View>
      </ModalRoot>
      </RefereeModalSurface>
    </AppModal>
  );
}

function SkeletonBlock({
  width = "100%",
  height = 16,
  radius = 10,
  color = "#e5e7eb",
  style,
}) {
  return (
    <View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: color,
        },
        style,
      ]}
    />
  );
}

function RefereeJudgeSkeleton({
  tokens,
  insets,
  pageSafeEdges,
  pageBottomInset,
  compact = false,
}) {
  const topCircle = compact ? 34 : 40;
  const utilityCircle = compact ? 36 : 40;
  const chipHeight = compact ? 34 : 40;
  const actionHeight = compact ? 34 : 40;
  const centerColumnWidth = compact ? "34%" : "32%";

  return (
    <SafeAreaView
      edges={pageSafeEdges}
      style={[s.page, { backgroundColor: tokens.colors.background }]}
    >
      <View
        style={[
          s.skeletonPageInner,
          {
            paddingLeft: insets.left,
            paddingRight: insets.right,
            paddingBottom: pageBottomInset,
          },
        ]}
      >
        <View
          style={[
            s.card,
            s.topCard,
            compact && s.topCardCompact,
            {
              backgroundColor: tokens.colors.card,
              borderColor: tokens.colors.border,
            },
          ]}
        >
          <View style={[s.topHeaderRow, compact && s.topHeaderRowCompact]}>
            <View
              style={[
                s.topPrimaryControls,
                compact && s.topPrimaryControlsCompact,
              ]}
            >
              <SkeletonBlock
                width={topCircle}
                height={topCircle}
                radius={topCircle / 2}
                color={tokens.skeletonBase}
              />
              <SkeletonBlock
                width={compact ? 132 : 172}
                height={chipHeight}
                radius={12}
                color={tokens.skeletonBase}
              />
              <SkeletonBlock
                width={compact ? 36 : 94}
                height={actionHeight}
                radius={actionHeight / 2}
                color={tokens.skeletonBase}
              />
              <SkeletonBlock
                width={compact ? 36 : 92}
                height={actionHeight}
                radius={actionHeight / 2}
                color={tokens.skeletonBase}
              />
              <SkeletonBlock
                width={compact ? 38 : 54}
                height={compact ? 34 : 36}
                radius={18}
                color={tokens.skeletonBase}
              />
            </View>

            <View
              style={[
                s.topUtilityControls,
                compact && s.topUtilityControlsCompact,
              ]}
            >
              {[0, 1, 2].map((item) => (
                <SkeletonBlock
                  key={item}
                  width={utilityCircle}
                  height={utilityCircle}
                  radius={utilityCircle / 2}
                  color={tokens.skeletonBase}
                />
              ))}
            </View>
          </View>
        </View>

        <SkeletonBlock
          width={compact ? 112 : 148}
          height={compact ? 28 : 30}
          radius={999}
          color={tokens.skeletonBase}
          style={s.skeletonCourtPill}
        />

        <View
          style={[
            s.card,
            s.scoreboardCard,
            compact && s.scoreboardCardCompact,
            {
              backgroundColor: tokens.colors.card,
              borderColor: tokens.colors.border,
            },
          ]}
        >
          <View style={s.scoreboardBody}>
            <View
              style={[
                s.scoreboardRow,
                compact && s.scoreboardRowCompact,
              ]}
            >
              <View
                style={[
                  s.teamBox,
                  compact && s.teamBoxCompact,
                  {
                    backgroundColor: tokens.colors.card,
                    borderColor: tokens.colors.border,
                  },
                ]}
              >
                <View style={s.skeletonTeamStack}>
                  <SkeletonBlock
                    width="68%"
                    height={compact ? 34 : 38}
                    radius={999}
                    color={tokens.skeletonBase}
                  />
                  <SkeletonBlock
                    width={compact ? 34 : 38}
                    height={compact ? 34 : 38}
                    radius={12}
                    color={tokens.skeletonBase}
                  />
                  <SkeletonBlock
                    width="60%"
                    height={compact ? 34 : 38}
                    radius={999}
                    color={tokens.skeletonBase}
                  />
                </View>
              </View>

              <View
                style={[
                  s.centerCol,
                  compact && s.centerColCompact,
                  {
                    width: centerColumnWidth,
                    backgroundColor: tokens.colors.card,
                    borderColor: tokens.colors.border,
                  },
                ]}
              >
                <View style={s.skeletonCenterTop}>
                  <SkeletonBlock
                    width="72%"
                    height={compact ? 18 : 20}
                    radius={999}
                    color={tokens.skeletonBase}
                  />
                </View>
                <SkeletonBlock
                  width="46%"
                  height={compact ? 24 : 30}
                  radius={8}
                  color={tokens.skeletonBase}
                />
                <View style={s.skeletonScoreRow}>
                  <SkeletonBlock
                    width={compact ? 28 : 34}
                    height={compact ? 28 : 34}
                    radius={8}
                    color={tokens.skeletonBase}
                  />
                  <SkeletonBlock
                    width={compact ? 62 : 74}
                    height={compact ? 16 : 18}
                    radius={8}
                    color={tokens.skeletonBase}
                  />
                  <SkeletonBlock
                    width={compact ? 28 : 34}
                    height={compact ? 28 : 34}
                    radius={8}
                    color={tokens.skeletonBase}
                  />
                </View>
                <View style={s.skeletonScoreRow}>
                  <SkeletonBlock
                    width={compact ? 24 : 30}
                    height={compact ? 24 : 30}
                    radius={8}
                    color={tokens.skeletonBase}
                  />
                  <SkeletonBlock
                    width={compact ? 54 : 64}
                    height={compact ? 14 : 16}
                    radius={8}
                    color={tokens.skeletonBase}
                  />
                  <SkeletonBlock
                    width={compact ? 24 : 30}
                    height={compact ? 24 : 30}
                    radius={8}
                    color={tokens.skeletonBase}
                  />
                </View>
              </View>

              <View
                style={[
                  s.teamBox,
                  compact && s.teamBoxCompact,
                  {
                    backgroundColor: tokens.colors.card,
                    borderColor: tokens.colors.border,
                  },
                ]}
              >
                <View style={s.skeletonTeamStack}>
                  <SkeletonBlock
                    width="62%"
                    height={compact ? 34 : 38}
                    radius={999}
                    color={tokens.skeletonBase}
                  />
                  <SkeletonBlock
                    width={compact ? 14 : 16}
                    height={compact ? 14 : 16}
                    radius={8}
                    color={tokens.skeletonBase}
                  />
                  <SkeletonBlock
                    width="72%"
                    height={compact ? 34 : 38}
                    radius={999}
                    color={tokens.skeletonBase}
                  />
                </View>
              </View>
            </View>
          </View>
        </View>

        <View
          style={[
            s.card,
            s.bottomCard,
            compact && s.bottomCardCompact,
            {
              backgroundColor: tokens.colors.card,
              borderColor: tokens.colors.border,
            },
          ]}
        >
          <View style={[s.bottomBar, compact && s.bottomBarCompact]}>
            <SkeletonBlock
              width={compact ? 76 : 92}
              height={18}
              radius={6}
              color={tokens.skeletonBase}
              style={s.skeletonClock}
            />
            <View style={[s.row, s.bottomActions, compact && s.bottomActionsCompact]}>
              <SkeletonBlock
                width={compact ? 120 : 154}
                height={compact ? 38 : 42}
                radius={12}
                color={tokens.skeletonBase}
              />
              <SkeletonBlock
                width={compact ? 92 : 104}
                height={compact ? 38 : 42}
                radius={12}
                color={tokens.skeletonBase}
              />
              <SkeletonBlock
                width={compact ? 120 : 154}
                height={compact ? 38 : 42}
                radius={12}
                color={tokens.skeletonBase}
              />
            </View>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

/* ========== main component ========== */
const PTW_KEY = (matchId) => `PT_REF_PTWIN_BOOST_${String(matchId || "")}`;
const normalizeRefereeLayout = (layout) =>
  layout?.left === "B" || layout?.right === "A"
    ? { left: "B", right: "A" }
    : { left: "A", right: "B" };

export default function RefereeJudgePanel({ matchId, initialMatch = null, onToggleOrientation = null }) {
  const params = useLocalSearchParams();
  const modalSport = (useTheme() as any).version === "v2" || IS_V3;
  const { userMatch } = params;
  useUserMatchHeader(userMatch && "user");
  const isUserMatch = String(userMatch) === "true";
  const t = useTokens();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const useGlobalAndroidSafeArea = Platform.OS === "android";
  const pageSafeEdges = (useGlobalAndroidSafeArea ? [] : ["top"]) as const;
  // Referee screen KHÔNG phải tab screen — cần pad bottom bằng insets.bottom
  // để nút "Cài đặt trận" (gear) + các control ở đáy không bị 3-button nav
  // Android che (trước đây pageBottomInset=0 trên Android là dành cho tab
  // screens, không phù hợp fullscreen page này).
  const pageBottomInset = insets.bottom;
  const { width, height, fontScale } = useWindowDimensions();
  const [boardViewport, setBoardViewport] = useState({ width: 0, height: 0 });
  const isLandscape = width > height;
  const useDuoUtilityRail = Platform.OS === "ios" && isLandscape && insets.right >= 70 && insets.left < 70;
  const useDuoLeftRail = Platform.OS === "ios" && isLandscape && insets.left >= 70;
  const isDuoScoringLayout = Platform.OS === "ios" && (Math.min(width, height) >= 640 || Math.max(insets.left, insets.right) >= 70);
  const useWideBoard = isLandscape || (width >= 640 && height >= 500);
  const [orientationBusy, setOrientationBusy] = useState(false);
  const orientationBusyRef = useRef(false);
  const rotateScreen = useCallback(async () => {
    if (orientationBusyRef.current) return;
    orientationBusyRef.current = true;
    setOrientationBusy(true);
    try {
      if (onToggleOrientation) await onToggleOrientation();
      else await ScreenOrientation.lockAsync(isLandscape ? ScreenOrientation.OrientationLock.PORTRAIT_UP : ScreenOrientation.OrientationLock.LANDSCAPE);
    } catch {
      Toast.show({ type: "error", text1: "Không thể xoay màn hình", text2: "Vui lòng thử lại." });
    } finally {
      orientationBusyRef.current = false;
      setOrientationBusy(false);
    }
  }, [isLandscape, onToggleOrientation]);
  const [localClockStart, setLocalClockStart] = useState({ matchId: "", at: 0 });
  const shortEdge = Math.min(width, height);
  const longEdge = Math.max(width, height);
  const isCompactLandscape = isLandscape && (shortEdge < 520 || longEdge < 920);
  const isTightLandscape = isLandscape && (shortEdge < 460 || longEdge < 820);
  const isUltraTightLandscape = isLandscape && (shortEdge < 400 || longEdge < 740);
  const topToolbarMode = width < 740
    ? "iconCompact"
    : !isLandscape
    ? "regular"
    : shortEdge >= 440 && longEdge >= 1024
      ? "regular"
      : shortEdge >= 390 && longEdge >= 900
        ? "labelledCompact"
        : "iconCompact";
  const useCompactTopChrome = topToolbarMode !== "regular";
  const useCompactTopActions = topToolbarMode !== "regular";
  const showTopActionLabels = topToolbarMode !== "iconCompact";
  const showCourtActionLabel = topToolbarMode === "regular";
  const scoreboardMode = !isLandscape
    ? "regular"
    : shortEdge >= 460 && longEdge >= 1080
      ? "airyWide"
      : shortEdge >= 400 && longEdge >= 820 && !isUltraTightLandscape
        ? "airy"
        : "compact";
  const useAiryScoreboard =
    scoreboardMode === "airy" || scoreboardMode === "airyWide";
  const useWideAiryScoreboard = scoreboardMode === "airyWide";

  const {
    data: liveMatch,
    loading: isLoading,
    error,
    refetch,
    api: liveApi,
    sync: liveSync,
  } = useLiveMatch(matchId, null, {
    offlineSync: true,
    // "server" = theo công tắc admin "Chấm điểm trên máy trước" (referee.optimisticScoringEnabled):
    // bật → bấm là điểm nhảy ngay, đồng bộ ở nền; tắt → bản cũ, chờ server trả kết quả.
    optimisticUpdates: "server",
    persistCache: false,
  });
  const match = useMemo(
    () => mergeRefereeMatchSnapshot(liveMatch, initialMatch),
    [liveMatch, initialMatch],
  );
  const socket = useSocket();

  // ===== NEW: court modal state =====
  const [courtOpen, setCourtOpen] = useState(false);
  const loadAvailableCourts = useCallback(
    (options = {}) => liveApi.listCourts(options),
    [liveApi],
  );

  // ===== NEW: “chờ bấm Bắt đầu” sau khi bấm BẮT GAME TIẾP =====
  const [waitingStart, setWaitingStart] = useState(false);

  // override luật local (từ modal cấu hình)
  const [bestOfOverride, setBestOfOverride] = useState(null);
  const [winByTwoOverride, setWinByTwoOverride] = useState(null);

  // ====== derive ======
  // ====== derive ======
  const matchRules = match?.rules || {};
  const rules = {
    bestOf: Number(
      bestOfOverride != null
        ? bestOfOverride
        : matchRules.bestOf != null
          ? matchRules.bestOf
          : 1,
    ),
    pointsToWin: Number(
      matchRules.pointsToWin != null ? matchRules.pointsToWin : 11,
    ),
    winByTwo:
      winByTwoOverride != null
        ? !!winByTwoOverride
        : matchRules.winByTwo != null
          ? !!matchRules.winByTwo
          : true,
  };

  const basePointsToWin = Number(rules.pointsToWin || 11);
  const [ptw, setPtw] = useState(basePointsToWin);
  const [ptwBoost, setPtwBoost] = useState(false);
  const eventType = (match?.tournament?.eventType || "double").toLowerCase();
  const gs = Array.isArray(match?.gameScores) ? match.gameScores : [];
  const matchStatus = String(match?.status || "").toLowerCase();
  // "Chưa bắt đầu" = XÉT THEO STATUS giống web (status != live/finished), KHÔNG xét
  // theo đã-có-điểm. Trước đây mobile coi "đã có điểm" là đang đá dở → ẩn nút Bắt đầu
  // nhưng chấm điểm lại cần status=live → kẹt (chỉ đổi giao chạy). Nay trận chưa live
  // (dù đã có điểm do rút sân/reset/đổi status) luôn hiện "Bắt đầu"; bấm → live, GIỮ
  // nguyên tỉ số để đá tiếp.
  const isPreMatch =
    matchStatus !== "live" &&
    matchStatus !== "finished" &&
    !String(match?.winner || "").trim();
  const [leftRight, setLeftRight] = useState({ left: "A", right: "B" });
  const leftSide = leftRight.left;
  const rightSide = leftRight.right;
  const theCurIdx = Math.max(0, gs.length - 1);
  const curIdx = theCurIdx;
  const serverA = Number(gs[curIdx]?.a ?? 0);
  const serverB = Number(gs[curIdx]?.b ?? 0);
  const scoreGuardRef = useRef({ a: null, b: null, until: 0 });

  const g = scoreGuardRef.current;
  const guardOn = g && Date.now() < g.until;
  const refereeLayoutLeft = match?.meta?.refereeLayout?.left;
  const refereeLayoutRight = match?.meta?.refereeLayout?.right;

  useEffect(() => {
    const nextLayout = normalizeRefereeLayout({
      left: refereeLayoutLeft,
      right: refereeLayoutRight,
    });
    setLeftRight((prev) =>
      prev.left === nextLayout.left && prev.right === nextLayout.right
        ? prev
        : nextLayout
    );
  }, [refereeLayoutLeft, refereeLayoutRight]);

  // nếu đang guard, không cho điểm hiển thị "tụt" xuống
  const curA =
    guardOn && typeof g.a === "number" ? Math.max(serverA, g.a) : serverA;

  const curB =
    guardOn && typeof g.b === "number" ? Math.max(serverB, g.b) : serverB;

  const breakState = useMemo(
    () => normalizeBreakState(match?.isBreak || match?.break || match?.pause),
    [match?.break, match?.isBreak, match?.pause],
  );
  const syncedWaitingStart = useMemo(() => {
    if (!breakState?.active) return false;
    if (!Number.isInteger(breakState?.afterGame)) return false;
    if (Number(breakState.afterGame) >= Number(curIdx)) return false;
    return Number(curA) === 0 && Number(curB) === 0;
  }, [breakState?.active, breakState?.afterGame, curA, curB, curIdx]);
  const waitingStartActive = waitingStart || syncedWaitingStart;
  const needsStartAction = isPreMatch || waitingStartActive;
  const boardLayout = useMemo(
    () => getRefereeBoardLayout(boardViewport.width || width - 20, boardViewport.height || height * 0.65, fontScale, !useWideBoard, needsStartAction),
    [boardViewport.width, boardViewport.height, width, height, fontScale, useWideBoard, needsStartAction],
  );
  const firstStartLog = match?.liveLog?.find?.((entry) => entry?.type === "start");
  const optimisticStartedAt = localClockStart.matchId === String(matchId) ? localClockStart.at : 0;
  const matchStartedAt = (!isPreMatch || optimisticStartedAt)
    ? matchTimestamp(match?.startedAt) || matchTimestamp(firstStartLog?.at) || optimisticStartedAt
    : 0;
  const matchFinishedAt = matchStatus === "finished" ? matchTimestamp(match?.finishedAt) : 0;

  const playersA = useMemo(
    () => playersForSide(match, "A", eventType),
    [match, eventType],
  );
  const playersB = useMemo(
    () => playersForSide(match, "B", eventType),
    [match, eventType],
  );

  // Tên đội hiển thị trên header mỗi side.
  // MLP: CHỈ dùng meta.mlp.teamXName. KHÔNG fallback về resolvedSideName /
  //   pairName / sideName vì các field đó thường bị upstream gán = "Tung /
  //   Có cháu đây" (tên VĐV concat) → header nhấp nháy sang tên VĐV mỗi
  //   khi realtime refetch. Với MLP nếu thiếu meta.mlp.teamXName → để rỗng.
  // Không MLP: dùng fallback cũ để không đổi hành vi giải thường.
  const isMlpMatch = !!match?.meta?.mlp?.dualId;
  const resolveTeamName = (key) => {
    const mlpName = match?.meta?.mlp?.[`team${key}Name`];
    if (mlpName && String(mlpName).trim()) return String(mlpName).trim();
    if (isMlpMatch) return "";
    const candidates = [
      match?.[`resolvedSideName${key}`],
      match?.[`__side${key}`],
      match?.[`team${key}Name`],
      match?.[`pair${key}Name`],
      match?.[`side${key}Name`],
    ];
    for (const c of candidates) {
      const s = c == null ? "" : String(c).trim();
      if (s && !/^team\s*[ab]$/i.test(s)) return s;
    }
    return "";
  };
  const teamNameA = useMemo(
    () => resolveTeamName("A"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [match?.meta?.mlp?.teamAName, isMlpMatch, match?.resolvedSideNameA, match?.__sideA, match?.teamAName, match?.pairAName, match?.sideAName],
  );
  const teamNameB = useMemo(
    () => resolveTeamName("B"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [match?.meta?.mlp?.teamBName, isMlpMatch, match?.resolvedSideNameB, match?.__sideB, match?.teamBName, match?.pairBName, match?.sideBName],
  );

  const slotsBase = useMemo(
    () => match?.slots?.base || match?.meta?.slots?.base || {},
    [match?.meta?.slots?.base, match?.slots?.base],
  );
  // Optimistic override: vị trí ô được cập nhật ngay khi đổi bên, không chờ server
  const [localBaseOverride, setLocalBaseOverride] = useState<{
    A: Record<string, number>;
    B: Record<string, number>;
  } | null>(null);
  const [localServeOverride, setLocalServeOverride] = useState<{
    side: string;
    server: number;
    serverId: string;
    opening?: boolean;
  } | null>(null);

  // Clear override khi server data mới về (slotsBase thay đổi)
  useEffect(() => {
    if (!localBaseOverride) return;
    if (sameSlotsBase(localBaseOverride, slotsBase)) {
      setLocalBaseOverride(null);
    }
  }, [slotsBase, localBaseOverride]);

  useEffect(() => {
    if (!localBaseOverride) return undefined;
    const timeoutId = setTimeout(() => {
      setLocalBaseOverride(null);
    }, 8000);
    return () => clearTimeout(timeoutId);
  }, [localBaseOverride]);

  useEffect(() => {
    if (!localServeOverride) return;
    const serverSide = match?.serve?.side === "B" ? "B" : "A";
    const serverNum =
      Number(match?.serve?.order ?? match?.serve?.server ?? 1) === 2 ? 2 : 1;
    const serverId = String(match?.serve?.serverId || "");
    const serverOpening = Boolean(match?.serve?.opening);
    if (
      serverSide === localServeOverride.side &&
      serverNum === localServeOverride.server &&
      serverId === String(localServeOverride.serverId || "") &&
      serverOpening === Boolean(localServeOverride.opening)
    ) {
      setLocalServeOverride(null);
    }
  }, [
    localServeOverride,
    match?.serve?.side,
    match?.serve?.server,
    match?.serve?.order,
    match?.serve?.serverId,
    match?.serve?.opening,
  ]);

  useEffect(() => {
    if (!localServeOverride) return undefined;
    const timeoutId = setTimeout(() => {
      setLocalServeOverride(null);
    }, 8000);
    return () => clearTimeout(timeoutId);
  }, [localServeOverride]);

  const baseA = useMemo(() => {
    const raw = localBaseOverride?.A || slotsBase?.A || {};
    return normalizeSlotsBaseForPlayers(playersA, raw);
  }, [slotsBase?.A, localBaseOverride?.A, playersA]);
  const baseB = useMemo(() => {
    const raw = localBaseOverride?.B || slotsBase?.B || {};
    return normalizeSlotsBaseForPlayers(playersB, raw);
  }, [slotsBase?.B, localBaseOverride?.B, playersB]);

  const slotsNowA = useMemo(() => {
    const o = {};
    playersA.forEach((u) => {
      o[userIdOf(u)] = getCurrentSlotOfUser({
        user: u,
        teamKey: "A",
        baseA,
        baseB,
        scoreA: curA,
        scoreB: curB,
      });
    });
    return o;
  }, [playersA, baseA, baseB, curA, curB]);
  const slotsNowB = useMemo(() => {
    const o = {};
    playersB.forEach((u) => {
      o[userIdOf(u)] = getCurrentSlotOfUser({
        user: u,
        teamKey: "B",
        baseA,
        baseB,
        scoreA: curA,
        scoreB: curB,
      });
    });
    return o;
  }, [playersB, baseA, baseB, curA, curB]);

  const getUidAtSlotNow = useCallback(
    (teamKey, slotNum) => {
      const map = teamKey === "A" ? slotsNowA : slotsNowB;
      const entry = Object.entries(map || {}).find(
        ([, v]) => Number(v) === Number(slotNum),
      );
      return entry ? entry[0] : null;
    },
    [slotsNowA, slotsNowB],
  );

  // ==== Serve state
  const serve = localServeOverride || match?.serve || {
    side: "A",
    server: eventType !== "single" ? OPENING_DOUBLES_SERVER : 1,
    serverId: "",
    opening: eventType !== "single",
  };
  const activeSide = serve?.side === "B" ? "B" : "A";
  const rawActiveServerNum =
    Number(serve?.order ?? serve?.server ?? 1) === 2 ? 2 : 1;
  const activeServerNum =
    needsStartAction && eventType !== "single"
      ? OPENING_DOUBLES_SERVER
      : rawActiveServerNum;
  const isOpeningServe = Boolean(serve?.opening);
  const isPreStartOrOpening =
    needsStartAction ||
    (Number(curA) === 0 && Number(curB) === 0 && isOpeningServe);
  const isOpeningServeLocked =
    eventType !== "single" &&
    Number(curA) === 0 &&
    Number(curB) === 0 &&
    (waitingStartActive ||
      match?.status !== "live" ||
      isOpeningServe ||
      activeServerNum === OPENING_DOUBLES_SERVER);

  // Nhớ người giao gần nhất để icon không “nhảy theo ô”
  const lastServerUidRef = useRef("");
  const openingServerRef = useRef({ gameIndex: -1, side: "", uid: "" });

  // ✅ Pin tạm thời serverUid để tránh icon nhảy 2 lần do refetch/socket lệch nhịp
  const forcedServerRef = useRef({
    uid: "",
    until: 0,
    gameIndex: -1,
    side: "",
    serverNum: 0,
  }); // ✅ Chặn score render bị "lùi" gây nhảy slot trong 1-1.5s

  // ✅ Snapshot để chống "serverId nhảy" sau khi đội đang giao ghi điểm
  const prevServeSnapRef = useRef({
    gameIndex: -1,
    curA: 0,
    curB: 0,
    activeSide: "A",
    activeServerNum: 1,
    serverUidShow: "",
  });

  const uidBelongsToSide = useCallback(
    (uid, side) => {
      const value = textOf(uid).trim();
      if (!value) return false;
      const list = sideKeyOf(side) === "B" ? playersB : playersA;
      return list.some((player) => playerMatchesId(player, value));
    },
    [playersA, playersB],
  );

  // Đầu game opening serve (0-0-2) icon phải nằm ở ô phải/even
  const firstPlayerIdOfSide = useCallback(
    (side) => {
      const list = sideKeyOf(side) === "B" ? playersB : playersA;
      return userIdOf(list?.[0]) || "";
    },
    [playersA, playersB],
  );

  const openingRightServerUid = useMemo(() => {
    if (eventType === "single" || !isPreStartOrOpening) return "";
    const rightSlot = preStartRightSlotForSide(activeSide, leftSide);
    return (
      getUidAtSlotNow(activeSide, rightSlot) ||
      getUidAtSlotNow(activeSide, oppositeSlot(rightSlot)) ||
      firstPlayerIdOfSide(activeSide) ||
      ""
    );
  }, [
    activeSide,
    eventType,
    firstPlayerIdOfSide,
    getUidAtSlotNow,
    isPreStartOrOpening,
    leftSide,
  ]);

  const pinnedOpeningServer =
    openingServerRef.current.gameIndex === curIdx &&
    openingServerRef.current.side === activeSide
      ? openingServerRef.current.uid
      : "";

  // raw từ server (có thể "nhảy" sau khi inc điểm)
  const rawServerUidValue = serve?.serverId ? String(serve.serverId) : "";
  const rawServerUid = uidBelongsToSide(rawServerUidValue, activeSide)
    ? rawServerUidValue
    : "";

  // ✅ forced uid còn hiệu lực thì ưu tiên tuyệt đối
  const forcedUid =
    forcedServerRef.current.uid &&
    Date.now() < forcedServerRef.current.until &&
    forcedServerRef.current.gameIndex === curIdx &&
    forcedServerRef.current.side === activeSide &&
    Number(forcedServerRef.current.serverNum) === Number(activeServerNum) &&
    uidBelongsToSide(forcedServerRef.current.uid, activeSide)
      ? forcedServerRef.current.uid
      : "";

  // ✅ Detect case: đội đang giao ghi điểm, serve.side + serveNum không đổi
  const prevSnap = prevServeSnapRef.current || {};
  const serveSameAsPrev =
    prevSnap.gameIndex === curIdx &&
    prevSnap.activeSide === activeSide &&
    Number(prevSnap.activeServerNum) === Number(activeServerNum);

  const serveSideScored =
    serveSameAsPrev &&
    (activeSide === "A"
      ? Number(curA) === Number(prevSnap.curA) + 1 &&
        Number(curB) === Number(prevSnap.curB)
      : Number(curB) === Number(prevSnap.curB) + 1 &&
        Number(curA) === Number(prevSnap.curA));

  const stablePrevUid =
    (uidBelongsToSide(prevSnap.serverUidShow, activeSide)
      ? prevSnap.serverUidShow
      : "") ||
    (!isPreStartOrOpening && uidBelongsToSide(lastServerUidRef.current, activeSide)
      ? lastServerUidRef.current
      : "") ||
    "";

  // ✅ serverUidShow:
  // - nếu đúng case "đang giao ghi điểm" => GIỮ UID CŨ để icon không nhảy xuống ô dưới
  // - bình thường => ưu tiên rawServerUid, rồi pin opening serve, rồi last ref
  // ✅ base logic như cũ
  const validLastServerUid = uidBelongsToSide(lastServerUidRef.current, activeSide)
    ? lastServerUidRef.current
    : "";
  const fallbackSlot = isPreStartOrOpening
    ? preStartRightSlotForSide(activeSide, leftSide)
    : activeServerNum;
  const fallbackServerUid =
    getUidAtSlotNow(activeSide, fallbackSlot) ||
    (isPreStartOrOpening
      ? getUidAtSlotNow(activeSide, oppositeSlot(fallbackSlot))
      : "") ||
    firstPlayerIdOfSide(activeSide) ||
    "";
  const staleLastServerUid = isPreStartOrOpening ? "" : validLastServerUid;
  const openingCorrectedUid =
    eventType !== "single" && isPreStartOrOpening && openingRightServerUid
      ? openingRightServerUid
      : "";
  const baseServerUidShow = serveSideScored
    ? stablePrevUid ||
      openingCorrectedUid ||
      rawServerUid ||
      (isOpeningServe ? pinnedOpeningServer : "") ||
      fallbackServerUid ||
      ""
    : openingCorrectedUid ||
      rawServerUid ||
      (isOpeningServe ? pinnedOpeningServer : "") ||
      fallbackServerUid ||
      staleLastServerUid ||
      "";

  // ✅ forcedUid phải ưu tiên cao nhất để khỏi nhảy 2 lần
  const serverUidShow = forcedUid || baseServerUidShow;

  const buildPreStartServe = useCallback(
    ({ preferCurrentServerId = true } = {}) => {
      const isDouble = eventType !== "single";
      const rightSlot = preStartRightSlotForSide(activeSide, leftSide);
      const slotServerId =
        getUidAtSlotNow(activeSide, rightSlot) ||
        getUidAtSlotNow(activeSide, oppositeSlot(rightSlot)) ||
        "";
      const currentServerIdRaw = serve?.serverId ? String(serve.serverId) : "";
      const currentServerId = uidBelongsToSide(currentServerIdRaw, activeSide)
        ? currentServerIdRaw
        : "";
      const localServerId = localServeOverride?.serverId
        ? String(localServeOverride.serverId)
        : "";
      const serverId =
        localServerId ||
        openingRightServerUid ||
        (preferCurrentServerId ? currentServerId : "") ||
        slotServerId ||
        serverUidShow ||
        currentServerId ||
        validLastServerUid ||
        "";

      return {
        side: activeSide,
        server: isDouble ? OPENING_DOUBLES_SERVER : 1,
        serverId,
        opening: isDouble,
      };
    },
    [
      activeSide,
      eventType,
      getUidAtSlotNow,
      leftSide,
      localServeOverride?.serverId,
      openingRightServerUid,
      serve?.serverId,
      serverUidShow,
      uidBelongsToSide,
      validLastServerUid,
    ],
  );
  // ✅ INIT serve đầu game:
  // - double pickleball: 0-0-2 (opening serve chỉ có 1 lượt giao)
  // - single: 0-0-1 (server #1)
  // Tự động set người giao bóng chuẩn theo bên đang đứng khi tỉ số 0-0
  const initServeDoneRef = useRef({});
  const initServePendingRef = useRef({});

  useEffect(() => {
    if (!match?._id) return;

    const initServeKey = `${match._id}:${curIdx}:${activeSide}:${
      openingRightServerUid || ""
    }`;
    const inited =
      !!initServeDoneRef.current[initServeKey] ||
      !!initServePendingRef.current[initServeKey];
    const is000 = Number(curA) === 0 && Number(curB) === 0;
    const isUserMatch = String(userMatch) === "true";

    // Nếu không phải 0-0 (đang đánh dở) hoặc đã init phiên này rồi thì thôi
    if ((!is000 && !waitingStartActive) || inited) return;

    const currentServerIdRaw = serve?.serverId ? String(serve.serverId) : "";
    const currentServerId = uidBelongsToSide(currentServerIdRaw, activeSide)
      ? currentServerIdRaw
      : "";
    const currentServerNum =
      Number(serve?.order ?? serve?.server ?? 1) === 2 ? 2 : 1;
    const currentOpening = Boolean(serve?.opening);
    const isDouble = eventType !== "single";
    const expectedServerId = openingRightServerUid || currentServerId;
    const serveAlreadyCorrect =
      Boolean(expectedServerId) &&
      currentServerId === expectedServerId &&
      (!isDouble ||
        !isPreStartOrOpening ||
        (currentServerNum === OPENING_DOUBLES_SERVER && currentOpening));

    // ⚠️ QUAN TRỌNG:
    // - Với Match thường: Nếu DB có data rồi thì tin tưởng DB.
    // - Với UserMatch: Kể cả DB có data, ta vẫn phải kiểm tra xem nó có đúng logic "Trọng tài" không.
    if (
      !isUserMatch &&
      currentServerId &&
      (!isDouble || !isPreStartOrOpening || serveAlreadyCorrect)
    ) {
      initServeDoneRef.current[initServeKey] = true;
      lastServerUidRef.current = expectedServerId || currentServerId;
      return;
    }

    const nextServe = buildPreStartServe({
      preferCurrentServerId: !isUserMatch,
    });
    const nextServerId = nextServe.serverId ? String(nextServe.serverId) : "";

    // Nếu UID tính ra KHÁC với UID đang lưu trên server (hoặc server chưa có)
    // -> Gửi lệnh SET đè lên ngay lập tức
    const needsServeSync =
      nextServerId &&
      (currentServerId !== nextServerId ||
        currentServerNum !== Number(nextServe.server) ||
        currentOpening !== Boolean(nextServe.opening));
    if (needsServeSync) {
      // Cập nhật UI tạm thời để không bị nhảy
      lastServerUidRef.current = nextServerId;
      openingServerRef.current = {
        gameIndex: curIdx,
        side: activeSide,
        uid: nextServerId,
      };
      forcedServerRef.current = {
        uid: nextServerId,
        until: Date.now() + 2500,
        gameIndex: curIdx,
        side: activeSide,
        serverNum: Number(nextServe.server),
      };
      setLocalServeOverride(nextServe);

      initServePendingRef.current[initServeKey] = true;
      Promise.resolve()
        .then(() => liveApi.setServe(nextServe))
        .then(() => {
          initServeDoneRef.current[initServeKey] = true;
          lastServerUidRef.current = nextServerId;
        })
        .catch(() => {
          delete initServeDoneRef.current[initServeKey];
          setLocalServeOverride(null);
        })
        .finally(() => {
          delete initServePendingRef.current[initServeKey];
        });
    } else if (currentServerId) {
      // Nếu đúng rồi thì thôi, đánh dấu đã init
      initServeDoneRef.current[initServeKey] = true;
      lastServerUidRef.current = currentServerId;
    }
  }, [
    match?._id,
    curIdx,
    curA,
    curB,
    eventType,
    isPreStartOrOpening,
    openingRightServerUid,
    serve?.opening,
    serve?.order,
    serve?.server,
    serve?.serverId,
    uidBelongsToSide,
    activeSide,
    buildPreStartServe,
    liveApi,
    userMatch,
    waitingStartActive,
  ]);

  useEffect(() => {
    const is000 = Number(curA) === 0 && Number(curB) === 0;
    if (!is000) return;
    if (!isOpeningServe) return;

    const rightSlot = preStartRightSlotForSide(activeSide, leftSide);
    const serverIdFromPayload = serve?.serverId ? String(serve.serverId) : "";
    const validPayloadServerId = uidBelongsToSide(serverIdFromPayload, activeSide)
      ? serverIdFromPayload
      : "";
    const uid =
      openingRightServerUid ||
      validPayloadServerId ||
      getUidAtSlotNow?.(activeSide, rightSlot) ||
      getUidAtSlotNow?.(activeSide, oppositeSlot(rightSlot)) ||
      "";

    if (uid) {
      openingServerRef.current = { gameIndex: curIdx, side: activeSide, uid };
      lastServerUidRef.current = uid; // ✅ pin luôn để các chỗ khác dùng
    }
  }, [
    curIdx,
    curA,
    curB,
    activeSide,
    activeServerNum,
    isOpeningServe,
    openingRightServerUid,
    serve?.serverId,
    uidBelongsToSide,
    getUidAtSlotNow,
    leftSide,
  ]);

  // Luôn ghi nhớ người giao hiện tại
  useEffect(() => {
    if (serverUidShow) lastServerUidRef.current = serverUidShow;
  }, [serverUidShow]);

  useEffect(() => {
    prevServeSnapRef.current = {
      gameIndex: curIdx,
      curA,
      curB,
      activeSide,
      activeServerNum,
      serverUidShow,
    };
  }, [curIdx, curA, curB, activeSide, activeServerNum, serverUidShow]);

  const callout =
    eventType === "single"
      ? `${activeSide === "A" ? curA : curB}–${
          activeSide === "A" ? curB : curA
        }`
      : activeSide === "A"
        ? `${curA}-${curB}-${activeServerNum}`
        : `${curB}-${curA}-${activeServerNum}`;

  const aWins = gs.filter(
    (g) =>
      isGameWin(g?.a, g?.b, Number(rules.pointsToWin), rules.winByTwo) &&
      g.a > g.b,
  ).length;
  const bWins = gs.filter(
    (g) =>
      isGameWin(g?.a, g?.b, Number(rules.pointsToWin), rules.winByTwo) &&
      g.b > g.a,
  ).length;

  const needSetWinsVal = needWins(rules.bestOf);
  const matchDecided = aWins >= needSetWinsVal || bWins >= needSetWinsVal;

  useMatchLiveActivity(match, {
    enabled: Boolean(match?._id),
    cleanupOnUnmount: false,
    preserveLiveOnUnmount: true,
    rules,
    score: {
      scoreA: curA,
      scoreB: curB,
      setsA: aWins,
      setsB: bWins,
      gameIndex: curIdx,
    },
    serve: {
      side: activeSide,
      server: activeServerNum,
    },
    source: isUserMatch ? "referee-user-match" : "referee",
  });

  const gameLocked = isGameWin(curA, curB, ptw, rules.winByTwo);
  const currentGameScoreA = Number(gs[curIdx]?.a ?? 0);
  const currentGameScoreB = Number(gs[curIdx]?.b ?? 0);

  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // const [now, setNow] = useState(new Date());
  const [cccdOpen, setCccdOpen] = useState(false);
  const [cccdUser, setCccdUser] = useState(null);
  const [midPointCustom, setMidPointCustom] = useState(null);

  // Busy flags
  const incBusy = false;
  const [undoBusy, setUndoBusy] = useState(false);
  const scoreTapGuardRef = useRef({ side: "", until: 0 });

  // Mid-game side switch prompt
  const [midPromptOpen, setMidPromptOpen] = useState(false);
  const midPointBase = ptw ? Math.ceil(Number(ptw) / 2) : null;
  const midPoint = midPointCustom ?? midPointBase;
  const midAskedRef = useRef({}); // { [gameIndex]: true }
  const isLiveOwner = Boolean(liveSync?.isOwner);

  const ensureLiveOwner = useCallback(() => {
    if (isLiveOwner) return true;
    Alert.alert("Trận này đang do trọng tài khác điều khiển.");
    return false;
  }, [isLiveOwner]);

  // ✅ THÊM: State quản lý bật/tắt giọng nói
  const [voiceEnabled, setVoiceEnabled] = useState(false);

  // Voice Commands (điều khiển bằng giọng nói)
  const [voiceCommandEnabled, setVoiceCommandEnabled] = useState(false);
  const voiceCommandCtxRef = useRef({});

  const handleVoiceCommand = useCallback(
    (cmd) => {
      const ctx = voiceCommandCtxRef.current;
      if (!ctx) return;

      const resolveUiSide = () => {
        if (cmd.teamUiSide === "left" || cmd.teamUiSide === "right") {
          return cmd.teamUiSide;
        }
        if (cmd.teamKey === ctx.leftSide) return "left";
        if (cmd.teamKey === ctx.rightSide) return "right";
        return ctx.activeSide === ctx.leftSide ? "left" : "right";
      };

      switch (cmd.action) {
        case "INC_POINT":
          if (ctx.canScoreNow && !ctx.incBusy && !ctx.undoBusy) {
            const targetSide = cmd.teamKey || ctx.activeSide;
            if (targetSide !== ctx.activeSide) {
              Toast.show({
                type: "info",
                text1: "Không thể cộng điểm",
                text2: "Chỉ đội đang giao bóng mới có thể ghi điểm.",
              });
              return;
            }
            ctx.inc?.(targetSide);
          }
          break;
        case "SIDE_OUT":
          if (!ctx.incBusy && !ctx.undoBusy) {
            ctx.toggleServeSide?.();
          }
          break;
        case "TOGGLE_SERVER":
          if (!ctx.incBusy && !ctx.undoBusy) {
            ctx.toggleServerNum?.();
          }
          break;
        case "SWAP_SIDES":
          if (!ctx.incBusy && !ctx.undoBusy) {
            ctx.swapSides?.();
          }
          break;
        case "UNDO":
          if (!ctx.undoBusy && ctx.canUndo) {
            ctx.onUndo?.();
          }
          break;
        case "TIMEOUT":
          if (ctx.canScoreNow) {
            ctx.handleCallTimeout?.(resolveUiSide());
          }
          break;
        case "MEDICAL":
          if (ctx.canScoreNow) {
            ctx.handleCallMedical?.(resolveUiSide());
          }
          break;
        case "CONTINUE":
          if (ctx.localBreak) {
            ctx.handleContinue?.();
          }
          break;
        case "START_MATCH":
          if (ctx.primaryCtaLabel === "Bắt đầu") {
            ctx.primaryCtaPress?.();
          }
          break;
        case "START_NEXT_GAME":
          if (ctx.primaryCtaLabel === "Bắt game tiếp") {
            ctx.primaryCtaPress?.();
          }
          break;
        case "FINISH_MATCH":
          if (ctx.primaryCtaLabel === "Kết thúc trận") {
            ctx.primaryCtaPress?.();
          }
          break;
      }
    },
    [],
  );

  const handleVoiceCommandError = useCallback((voiceError) => {
    const message =
      textOf(voiceError?.message) || "Voice command hiện không khả dụng.";
    Toast.show({
      type: "error",
      text1: "Voice command lỗi",
      text2: message,
    });
  }, []);

  // Nghe được giọng nhưng không khớp lệnh nào → hiện để biết nhận dạng CÓ chạy.
  const handleVoiceNoMatch = useCallback((heard) => {
    const text = textOf(heard);
    if (!text) return;
    Toast.show({
      type: "info",
      text1: `🎤 Nghe: "${text}"`,
      text2: "Chưa khớp lệnh. Thử nói: điểm / đổi giao / timeout / hoàn tác.",
      visibilityTime: 2000,
    });
  }, []);

  // ✅ THÊM: Hàm xử lý đọc điểm chuẩn Pickleball
  useEffect(() => {
    // Chỉ đọc khi: Đã bật voice, Match đang Live, và không phải lúc mới load chưa có dữ liệu
    if (!voiceEnabled || isPreMatch || match?.status !== "live") return;

    // Logic xác định điểm để đọc (Luôn đọc điểm đội GIAO BÓNG trước)
    const serverScore = activeSide === "A" ? curA : curB;
    const receiverScore = activeSide === "A" ? curB : curA;

    // Kiểm tra đánh đơn hay đôi
    const isSingle = eventType === "single";

    let textToSpeak = "";

    if (isSingle) {
      // Đánh đơn: "10 - 8"
      textToSpeak = `${serverScore} , ${receiverScore}`;
    } else {
      // Đánh đôi: "10 - 8 - 2"
      textToSpeak = `${serverScore} , ${receiverScore} , ${activeServerNum}`;
    }

    // Nếu vừa bấm bắt đầu trận (0-0-2) cũng cần đọc
    // Ngắt câu cũ nếu đang đọc dở để đọc câu mới ngay
    Speech.stop();

    // Đọc (tốc độ 1.1 cho gọn, ngôn ngữ tuỳ chỉnh hoặc để tự động)
    Speech.speak(textToSpeak, {
      rate: 1.0,
      pitch: 1.0,
      // language: 'vi-VN' // Nếu muốn ép tiếng Việt, hoặc để trống nó tự nhận theo máy
    });
  }, [
    voiceEnabled,
    isPreMatch,
    match?.status,
    curA,
    curB,
    activeSide,
    activeServerNum,
    eventType,
  ]);
  // useEffect(() => {
  //   const tmr = setInterval(() => setNow(new Date()), 1000);
  //   return () => clearInterval(tmr);
  // }, []);

  useEffect(() => {
    setPtw(basePointsToWin);
  }, [basePointsToWin]);

  // ✅ Lưu/đọc cờ đã boost +4
  const persistPtwBoost = useCallback(
    async (val) => {
      try {
        if (!matchId) return;
        await AsyncStorage.setItem(PTW_KEY(matchId), val ? "1" : "0");
      } catch {}
    },
    [matchId],
  );

  const loadPtwBoost = useCallback(async () => {
    try {
      if (!matchId) return;
      const raw = await AsyncStorage.getItem(PTW_KEY(matchId));
      setPtwBoost(raw === "1");
    } catch {
      setPtwBoost(false);
    }
  }, [matchId]);

  // ✅ sau khi có match/rules → đọc cờ boost đã lưu
  useEffect(() => {
    if (!match?._id) return;
    setPtw(Number(match?.rules?.pointsToWin ?? basePointsToWin));
    loadPtwBoost();
  }, [match?._id, match?.rules?.pointsToWin, basePointsToWin, loadPtwBoost]);

  // Khi đổi sang match khác thì reset cấu hình local
  useEffect(() => {
    setBestOfOverride(null);
    setWinByTwoOverride(null);
    setMidPointCustom(null);
  }, [match?._id]);

  // ====== actions ======
  const onStart = useCallback(async () => {
    if (!match || !ensureLiveOwner()) return;
    if (!matchStartedAt) setLocalClockStart({ matchId: String(matchId), at: Date.now() });
    try {
      const startServe = buildPreStartServe({
        preferCurrentServerId: !isUserMatch,
      });
      if (startServe.serverId) {
        const startServeKey = `${match._id}:${curIdx}:${startServe.side}:${
          startServe.serverId || ""
        }`;
        lastServerUidRef.current = String(startServe.serverId);
        forcedServerRef.current = {
          uid: String(startServe.serverId),
          until: Date.now() + 2500,
          gameIndex: curIdx,
          side: startServe.side,
          serverNum: Number(startServe.server),
        };
        if (startServe.opening) {
          openingServerRef.current = {
            gameIndex: curIdx,
            side: startServe.side,
            uid: String(startServe.serverId),
          };
        }
        setLocalServeOverride(startServe);
        initServeDoneRef.current[startServeKey] = true;
        await liveApi.setServe(startServe);
      }
      await liveApi.start();
      if (liveSync?.online) {
        await liveApi.setBreak({
          active: false,
          note: "",
          userMatch: isUserMatch,
        });
      }
      setWaitingStart(false);
    } catch (e) {
      setLocalClockStart({ matchId: "", at: 0 });
      Toast.show({
        type: "error",
        text1: "Lỗi",
        text2:
          textOf(e?.data?.message) || textOf(e?.error) || "Không thể bắt đầu",
      });
    }
  }, [
    match,
    curIdx,
    ensureLiveOwner,
    buildPreStartServe,
    matchId,
    matchStartedAt,
    liveApi,
    liveSync?.online,
    isUserMatch,
  ]);

  const finishMatchNow = useCallback(async (winner) => {
    if (!match || !ensureLiveOwner()) return;
    if (!winner) {
      Toast.show({
        type: "error",
        text1: "Chưa thể kết thúc",
        text2: "Tỉ số hiện tại chưa xác định đội thắng.",
      });
      return;
    }
    try {
      const preSyncResult = await liveSync?.syncNow?.();
      const preSyncRejected = firstRejectedLiveSyncEvent(preSyncResult);
      if (preSyncRejected) {
        Toast.show({
          type: "error",
          text1: "Chưa thể kết thúc",
          text2: liveSyncRejectedMessage(
            preSyncRejected,
            "Chưa đồng bộ được điểm trước đó"
          ),
        });
        return;
      }

      const finishEvent = await liveApi.finish(winner);
      const finishSyncResult = liveSync?.syncEventNow
        ? await liveSync.syncEventNow(finishEvent)
        : { result: await liveSync?.syncNow?.() };

      if (finishSyncResult?.rejected) {
        Toast.show({
          type: "error",
          text1: "Chưa thể kết thúc",
          text2: liveSyncRejectedMessage(finishSyncResult.rejected),
        });
        return;
      }

      if (finishSyncResult?.pending) {
        Toast.show({
          type: "info",
          text1: "Đã lưu tạm",
          text2: "Kết quả sẽ tự đồng bộ khi có mạng.",
        });
      }
    } catch (e) {
      Toast.show({
        type: "error",
        text1: "Lỗi",
        text2:
          textOf(e?.data?.message) ||
          textOf(e?.error) ||
          "Không thể kết thúc trận",
      });
    }
  }, [match, ensureLiveOwner, liveApi, liveSync]);

  const startNextGame = useCallback(async () => {
    if (!match || !ensureLiveOwner()) return;
    try {
      // 1) bật nghỉ để overlay biết đang nghỉ sau game vừa xong
      await liveApi.setBreak({
        active: true,
        // nghỉ sau game hiện tại
        afterGame: curIdx,
        note: "",
        userMatch: isUserMatch,
      });

      // 2) chuyển sang game tiếp theo
      await liveApi.nextGame({ userMatch: isUserMatch });

      // 3) FE chuyển sang trạng thái chờ bấm "Bắt đầu"
      setWaitingStart(true);

      // 4) refetch lại match
    } catch (e) {
      Toast.show({
        type: "error",
        text1: "Lỗi",
        text2:
          textOf(e?.data?.message) ||
          textOf(e?.error) ||
          "Không thể sang game tiếp theo",
      });
    }
  }, [match, ensureLiveOwner, liveApi, curIdx, isUserMatch]);
  const setPointsToWinOnServer = useCallback(
    (nextVal) => {
      if (!match?._id) return;
      socket?.emit(
        "rules:setPointsToWin",
        { matchId: match._id, pointsToWin: Number(nextVal) },
        (ack) => {
          try {
            if (!ack?.ok) {
              Toast.show({
                type: "error",
                text1: "Lỗi",
                text2: ack?.message || "Không cập nhật điểm set",
              });
              return;
            }
            setPtw(Number(nextVal));
            Toast.show({
              type: "success",
              text1: "Đã cập nhật",
              text2: `Điểm set: ${nextVal}`,
            });
          } catch {}
        },
      );
    },
    [match?._id, socket],
  );

  // ✅ gửi delta: +4 hoặc -4; cập nhật UI + lưu cờ
  const setPointsToWinDelta = useCallback(
    (deltaInt) => {
      if (!match?._id) return;
      const signStr = deltaInt >= 0 ? `+${deltaInt}` : `${deltaInt}`;
      socket?.emit(
        "rules:setPointsToWin",
        { matchId: match._id, pointsToWin: signStr },
        (ack) => {
          if (!ack?.ok) {
            Toast.show({
              type: "error",
              text1: "Lỗi",
              text2: ack?.message || "Không cập nhật điểm set",
            });
            return;
          }
          const nextVal =
            typeof ack.pointsToWin === "number"
              ? ack.pointsToWin
              : Number(ptw) + Number(deltaInt);
          setPtw(nextVal);

          const nextBoost = deltaInt > 0; // +4 → true, -4 → false
          setPtwBoost(nextBoost);
          persistPtwBoost(nextBoost);

          Toast.show({
            type: "success",
            text1: "Đã cập nhật",
            text2: `Điểm set: ${nextVal}`,
          });
        },
      );
    },
    [match?._id, socket, ptw, persistPtwBoost],
  );

  /* --- Cấu hình Timeout Local --- */
  // 1. Cấu hình
  const timeoutPerGame = match?.timeoutPerGame ?? 2;
  const timeoutMinutes = match?.timeoutMinutes ?? 1;
  const medicalLimit = match?.medicalTimeouts ?? 1;
  const [toA, setToA] = useState(timeoutPerGame);
  const [toB, setToB] = useState(timeoutPerGame);
  const [medA, setMedA] = useState(medicalLimit);
  const [medB, setMedB] = useState(medicalLimit);

  // 3. State quản lý trạng thái nghỉ cục bộ (Local Break)
  // localBreak = null hoặc { type: 'timeout'|'medical', endTime: number }
  const [localBreak, setLocalBreak] = useState<{
    type: "timeout" | "medical";
    endTime: number;
    teamKey: "A" | "B" | "";
  } | null>(null);
  const syncedTimedBreak = useMemo(() => {
    if (!breakState?.active) return null;
    const type = breakState?.type;
    if (type !== "timeout" && type !== "medical") return null;
    const expectedResumeAtMs = breakState?.expectedResumeAt
      ? new Date(breakState.expectedResumeAt).getTime()
      : null;
    return {
      type,
      endTime:
        Number.isFinite(expectedResumeAtMs) && expectedResumeAtMs > 0
          ? expectedResumeAtMs
          : Date.now(),
      teamKey: (textOf(breakState?.note).split(":")[1] || "") as "A" | "B" | "",
    };
  }, [
    breakState?.active,
    breakState?.expectedResumeAt,
    breakState?.note,
    breakState?.type,
  ]);
  const activeBreak = localBreak || syncedTimedBreak;
  // const [timerStr, setTimerStr] = useState("00:00");

  // Reset counter khi sang game mới
  useEffect(() => {
    setToA(timeoutPerGame);
    setToB(timeoutPerGame);
    setMedA(medicalLimit);
    setMedB(medicalLimit);
    setLocalBreak(null); // Reset trạng thái nghỉ nếu sang game mới
  }, [curIdx, medicalLimit, timeoutPerGame]);

  useEffect(() => {
    if (breakState?.active) {
      setLocalBreak(null);
    }
  }, [breakState?.active, breakState?.expectedResumeAt, breakState?.type]);

  // 4. Timer đếm ngược (Chạy khi localBreak != null)
  // useEffect(() => {
  //   let interval;
  //   if (localBreak) {
  //     const updateTimer = () => {
  //       const remaining = localBreak.endTime - Date.now();
  //       if (remaining <= 0) {
  //         setTimerStr("00:00");
  //         // Tự động kết thúc nghỉ khi hết giờ (tuỳ chọn, ở đây mình để user bấm Tiếp tục)
  //       } else {
  //         // Format mm:ss (02:05)
  //         const m = Math.floor(remaining / 60000)
  //           .toString()
  //           .padStart(2, "0");
  //         const s = Math.floor((remaining % 60000) / 1000)
  //           .toString()
  //           .padStart(2, "0");
  //         setTimerStr(`${m}:${s}`);
  //       }
  //     };
  //     updateTimer();
  //     interval = setInterval(updateTimer, 1000);
  //   } else {
  //     setTimerStr("00:00");
  //   }
  //   return () => clearInterval(interval);
  // }, [localBreak]);

  // 5. Timeout/medical: optimistic local UI, then sync back to server snapshot
  const handleCallTimeout = useCallback(async (teamSideUI) => {
    if (!ensureLiveOwner()) return;
    if (activeBreak) return;
    const teamKey = teamSideUI === "left" ? leftSide : rightSide;
    const currentVal = teamKey === "A" ? toA : toB;
    if (currentVal <= 0) return;

    const durationMs = timeoutMinutes * 60 * 1000;
    const nextBreak = {
      type: "timeout" as const,
      endTime: Date.now() + durationMs,
      teamKey,
    };

    if (teamKey === "A") setToA((p) => p - 1);
    else setToB((p) => p - 1);
    setLocalBreak(nextBreak);

    try {
      await liveApi.setBreak({
        active: true,
        note: `timeout:${teamKey}`,
        type: "timeout",
        afterGame: curIdx,
        expectedResumeAt: new Date(nextBreak.endTime).toISOString(),
        userMatch: isUserMatch,
      });
    } catch (error) {
      setLocalBreak(null);
      if (teamKey === "A") setToA((p) => p + 1);
      else setToB((p) => p + 1);
      Toast.show({
        type: "error",
        text1: "Lỗi",
        text2:
          textOf(error?.data?.message) ||
          textOf(error?.message) ||
          "Không thể bật timeout",
      });
    }
  }, [
    activeBreak,
    curIdx,
    ensureLiveOwner,
    isUserMatch,
    leftSide,
    liveApi,
    rightSide,
    toA,
    toB,
    timeoutMinutes,
  ]);

  const handleCallMedical = useCallback(async (teamSideUI) => {
    if (!ensureLiveOwner()) return;
    if (activeBreak) return;
    const teamKey = teamSideUI === "left" ? leftSide : rightSide;
    const currentVal = teamKey === "A" ? medA : medB;
    if (currentVal <= 0) return;

    const durationMs = 5 * 60 * 1000;
    const nextBreak = {
      type: "medical" as const,
      endTime: Date.now() + durationMs,
      teamKey,
    };

    if (teamKey === "A") setMedA((p) => p - 1);
    else setMedB((p) => p - 1);
    setLocalBreak(nextBreak);

    try {
      await liveApi.setBreak({
        active: true,
        note: `medical:${teamKey}`,
        type: "medical",
        afterGame: curIdx,
        expectedResumeAt: new Date(nextBreak.endTime).toISOString(),
        userMatch: isUserMatch,
      });
    } catch (error) {
      setLocalBreak(null);
      if (teamKey === "A") setMedA((p) => p + 1);
      else setMedB((p) => p + 1);
      Toast.show({
        type: "error",
        text1: "Lỗi",
        text2:
          textOf(error?.data?.message) ||
          textOf(error?.message) ||
          "Không thể bật nghỉ y tế",
      });
    }
  }, [
    activeBreak,
    curIdx,
    ensureLiveOwner,
    isUserMatch,
    leftSide,
    liveApi,
    medA,
    medB,
    rightSide,
  ]);

  const handleContinue = useCallback(async () => {
    if (!ensureLiveOwner()) return;
    setLocalBreak(null);
    try {
      await liveApi.setBreak({
        active: false,
        note: "",
        afterGame: curIdx,
        userMatch: isUserMatch,
      });
    } catch (error) {
      Toast.show({
        type: "error",
        text1: "Lỗi",
        text2:
          textOf(error?.data?.message) ||
          textOf(error?.message) ||
          "Không thể tiếp tục trận",
      });
    }
  }, [curIdx, ensureLiveOwner, isUserMatch, liveApi]);

  // Match state gates scoring; owner gate stays inside action handlers so taps can show a toast.
  const canScoreByMatchState =
    match?.status === "live" &&
    !isPreMatch &&
    !waitingStartActive &&
    !matchDecided &&
    !gameLocked &&
    !activeBreak;
  const canScoreNow = isLiveOwner && canScoreByMatchState;
  const canUndoLive = useMemo(() => {
    const entries = Array.isArray(match?.liveLog) ? match.liveLog : [];
    for (let index = entries.length - 1; index >= 0; index -= 1) {
      const type = String(entries[index]?.type || "").trim().toLowerCase();
      if (["finish", "forfeit", "start"].includes(type)) return false;
      if (["point", "serve", "slots"].includes(type)) return true;
    }
    return false;
  }, [match?.liveLog]);

  const inc = async (side) => {
    if (!match || !ensureLiveOwner()) return;
    const now = Date.now();
    const tapGuard = scoreTapGuardRef.current;
    if (tapGuard?.side === side && now < Number(tapGuard.until || 0)) return;
    scoreTapGuardRef.current = {
      side,
      until: now + SCORE_TAP_GUARD_MS,
    };

    if (!canScoreNow) {
      Toast.show({
        type: "info",
        text1: "Đã khóa cộng điểm",
        text2: matchDecided
          ? "Trận đã đủ số game thắng (BO)."
          : "Game đã kết thúc, vui lòng bấm 'Bắt game tiếp'.",
      });
      return;
    }

    if (side !== (serve?.side || "A")) return;

    const prevServerUid = serverUidShow || lastServerUidRef.current; // ✅ lấy đúng người đang cầm bóng trước khi cộng điểm
    // ✅ pin ngay lập tức để icon nhảy lên luôn và KHÔNG bị giật xuống
    if (prevServerUid) {
      forcedServerRef.current = {
        uid: prevServerUid,
        until: Date.now() + 800, // 500-800ms là đẹp
        gameIndex: curIdx,
        side: activeSide,
        serverNum: activeServerNum,
      };
      lastServerUidRef.current = prevServerUid;
    }
    // ✅ chặn score "lùi" trong 1.5s để slot không flip -> bóng không nhảy 2 lần
    const guardedA =
      Date.now() < Number(scoreGuardRef.current?.until || 0) &&
      typeof scoreGuardRef.current?.a === "number"
        ? Math.max(curA, scoreGuardRef.current.a)
        : curA;
    const guardedB =
      Date.now() < Number(scoreGuardRef.current?.until || 0) &&
      typeof scoreGuardRef.current?.b === "number"
        ? Math.max(curB, scoreGuardRef.current.b)
        : curB;
    scoreGuardRef.current = {
      a: side === "A" ? guardedA + 1 : guardedA,
      b: side === "B" ? guardedB + 1 : guardedB,
      until: Date.now() + 8000,
    };

    try {
      if (side === "A") await liveApi.pointA(1);
      else await liveApi.pointB(1);

      // ✅ IMPORTANT: đội đang giao ghi điểm -> người giao KHÔNG đổi
      if (prevServerUid) {
        lastServerUidRef.current = prevServerUid; // giữ local để UI không nhảy
      }

    } catch (e) {
      Toast.show({
        type: "error",
        text1: "Lỗi",
        text2:
          textOf(e?.data?.message) || textOf(e?.error) || "Không thể cộng điểm",
      });
    } finally {
    }
  };

  const onUndo = async () => {
    if (!ensureLiveOwner()) return;
    const liveLog = Array.isArray(match?.liveLog) ? match.liveLog : [];
    let entry = null;
    for (let index = liveLog.length - 1; index >= 0; index -= 1) {
      const candidate = liveLog[index];
      const type = String(candidate?.type || "").trim().toLowerCase();
      if (["finish", "forfeit", "start"].includes(type)) break;
      if (["point", "serve", "slots"].includes(type)) {
        entry = candidate;
        break;
      }
    }
    if (!entry) {
      Toast.show({ type: "info", text1: "Không có thao tác để hoàn tác" });
      return;
    }

    try {
      setUndoBusy(true);

      if (String(entry?.type || "").trim().toLowerCase() === "point") {
        const team = String(entry?.payload?.team || "").toUpperCase();
        const step = Number(entry?.payload?.step || 1) || 1;
        const newA = team === "A" ? curA - step : curA;
        const newB = team === "B" ? curB - step : curB;
        if (
          midPoint != null &&
          midAskedRef.current[curIdx] &&
          newA < midPoint &&
          newB < midPoint
        ) {
          delete midAskedRef.current[curIdx];
        }
      }

      await liveApi.undo();
    } catch {
      Toast.show({ type: "error", text1: "Hoàn tác thất bại" });
    } finally {
      setUndoBusy(false);
    }
  };

  // --- ĐỔI GIAO: nếu CHƯA BẮT ĐẦU/opening serve → 0-0-2; nếu đang live thường → tay 1
  // --- ĐỔI GIAO (SIDE OUT) ---
  // --- ĐỔI GIAO (SIDE OUT) ---
  const toggleServeSide = () => {
    if (!ensureLiveOwner()) return;
    if (!match?._id) return;

    const nextSide = activeSide === "A" ? "B" : "A";
    const preStart = waitingStartActive || match?.status !== "live";
    const isDouble = eventType !== "single";
    const wantOrder = preStart && isDouble ? OPENING_DOUBLES_SERVER : 1;
    const wantOpening = preStart && isDouble;
    const nextTeamScore = nextSide === "A" ? curA : curB;
    // ĐỔI GIAO (side-out): người ở SÂN GIAO BÊN PHẢI (slot 1 = góc giao: dưới với
    // đội bên trái, trên với đội bên phải) LUÔN phát trước — không phụ thuộc chẵn/lẻ.
    const targetSlot = wantOpening
      ? preStartRightSlotForSide(nextSide, leftSide)
      : 1;
    const uidFound =
      getUidAtSlotNow(nextSide, targetSlot) ||
      getUidAtSlotNow(nextSide, oppositeSlot(targetSlot)) ||
      "";
    const nextTeam = nextSide === "A" ? playersA : playersB;
    const uidRight = uidFound || nextTeam.map(userIdOf).find(Boolean) || "";

    lastServerUidRef.current = uidRight;

    // Pin server UID ngay để toggleServerNum (đổi tay) hoạt động luôn mà không chờ refetch
    if (uidRight) {
      forcedServerRef.current = {
        uid: uidRight,
        until: Date.now() + 8000,
        gameIndex: curIdx,
        side: nextSide,
        serverNum: wantOrder,
      };
    }
    setLocalServeOverride({
      side: nextSide,
      server: wantOrder,
      serverId: uidRight,
      opening: wantOpening,
    });

    liveApi.setServe({
      side: nextSide,
      server: wantOrder,
      serverId: uidRight,
      opening: wantOpening,
      userMatch,
    });
  };
  // --- ĐỔI TAY trong cùng đội
  const toggleServerNum = useCallback(() => {
    if (!ensureLiveOwner()) return;
    if (!match?._id) return;
    if (isOpeningServeLocked) return;
    const team = activeSide === "A" ? playersA : playersB;
    if (!team?.length || team.length < 2) return;

    const partnerId =
      team.map(userIdOf).find((uid) => uid !== serverUidShow) || serverUidShow;
    const isDouble = eventType !== "single";
    const preStartOpening =
      isDouble &&
      (waitingStartActive ||
        match?.status !== "live" ||
        (Number(curA) === 0 && Number(curB) === 0 && Boolean(serve?.opening)));
    const nextOrder = preStartOpening
      ? OPENING_DOUBLES_SERVER
      : activeServerNum === 1
        ? 2
        : 1;
    const nextOpening = preStartOpening;

    lastServerUidRef.current = partnerId;
    if (partnerId) {
      forcedServerRef.current = {
        uid: partnerId,
        until: Date.now() + 8000,
        gameIndex: curIdx,
        side: activeSide,
        serverNum: nextOrder,
      };
    }
    setLocalServeOverride({
      side: activeSide,
      server: nextOrder,
      serverId: partnerId,
      opening: nextOpening,
    });

    liveApi.setServe({
      side: activeSide,
      server: nextOrder,
      serverId: partnerId,
      opening: nextOpening,
      userMatch,
    });
  }, [
    match?._id,
    match?.status,
    activeSide,
    activeServerNum,
    serverUidShow,
    playersA,
    playersB,
    curIdx,
    curA,
    curB,
    serve?.opening,
    waitingStartActive,
    isOpeningServeLocked,
    eventType,
    ensureLiveOwner,
    liveApi,
    userMatch,
  ]);

  const swapTeamSlots = useCallback(
    (teamKey) => {
      if (!ensureLiveOwner()) return;
      if (!match?._id) return;

      const list = teamKey === "A" ? playersA : playersB;
      if (!list?.[0] || !list?.[1]) return;

      // ===== tính next base sau khi hoán đổi trong đội =====
      const uidTop = userIdOf(list[0]);
      const uidBot = userIdOf(list[1]);

      const nextA = { ...baseA };
      const nextB = { ...baseB };

      if (teamKey === "A") {
        const cur1 = Number(nextA[uidTop] || 1);
        const cur2 = Number(nextA[uidBot] || 2);
        nextA[uidTop] = cur2;
        nextA[uidBot] = cur1;
      } else {
        const cur1 = Number(nextB[uidTop] || 1);
        const cur2 = Number(nextB[uidBot] || 2);
        nextB[uidTop] = cur2;
        nextB[uidBot] = cur1;
      }

      // Điều kiện "chưa bắt đầu trận hoặc game"
      const preOrZero =
        match?.status !== "live" || (Number(curA) === 0 && Number(curB) === 0);
      setLocalBaseOverride({ A: nextA, B: nextB });
      let nextServe = null;

      // ⛳ Theo yêu cầu: nếu chưa bắt đầu trận/game thì KHÔNG đổi giao.
      // Nhưng nếu hoán đổi ngay tại đội đang giao, cần đảm bảo 0-0-2 opening serve
      // và người giao là người đang ở ô phải theo bên hiện tại sau hoán đổi.
      if (preOrZero && teamKey === activeSide) {
        const rightSlot = preStartRightSlotForSide(teamKey, leftSide);
        const mapAfter = teamKey === "A" ? nextA : nextB;
        const uidRightNew =
          Object.entries(mapAfter).find(
            ([, slot]) => Number(slot) === rightSlot,
          )?.[0] ||
          Object.keys(mapAfter)[0] ||
          "";

        if (uidRightNew) {
          lastServerUidRef.current = uidRightNew;
          nextServe = {
            side: activeSide,
            server: eventType !== "single" ? OPENING_DOUBLES_SERVER : 1,
            serverId: uidRightNew,
            opening: eventType !== "single",
          };
          setLocalServeOverride(nextServe);
        }
      }

      liveApi.setSlotsBase({
        base: { A: nextA, B: nextB },
        serve: nextServe,
        userMatch,
      });
    },
    [
      match?._id,
      match?.status,
      curA,
      curB,
      playersA,
      playersB,
      baseA,
      baseB,
      activeSide,
      leftSide,
      ensureLiveOwner,
      eventType,
      liveApi,
      userMatch,
    ],
  );

  const swapSides = () => {
    if (!ensureLiveOwner()) return;
    const nextLayout = { left: rightSide, right: leftSide };
    setLeftRight(nextLayout);

    // Đổi bên = hai đội đổi đầu sân, mỗi VĐV GIỮ NGUYÊN ô giao của mình (ai đang
    // ở ô 1 – sân giao bên phải – vẫn ở ô 1). Hai panel đã xếp soi gương (ô 1 ở
    // DƯỚI panel trái / TRÊN panel phải) nên chỉ cần đổi panel là VĐV tự sang
    // đúng vị trí đối xứng. KHÔNG lật ô 1↔2 ở đây: lật thêm sẽ triệt tiêu phép
    // soi gương → VĐV bị "trượt ngang" sang sai ô (và sai người giao kế tiếp).
    const newBase = { A: { ...baseA }, B: { ...baseB } };

    // Optimistic: cập nhật UI ngay lập tức
    setLocalBaseOverride(newBase);

    if (match?._id) {
      liveApi.setSlotsBase({
        base: newBase,
        layout: nextLayout,
        userMatch,
      });
    }
  };

  const handleBack = useCallback(async () => {
    try {
      await ScreenOrientation.lockAsync(
        ScreenOrientation.OrientationLock.PORTRAIT_UP,
      );
    } catch {}
    router.back();
  }, [router]);

  const baseCode = String(getMatchDisplayCode(match) || "—").toUpperCase();
  const headerText = [
    baseCode,
    `BO${Number(rules?.bestOf || 1)}`,
    `G${curIdx + 1}`,
  ].join(" | ");

  const leftServing = activeSide === leftSide;
  const rightServing = activeSide === rightSide;
  const leftEnabled = canScoreByMatchState && leftServing && !undoBusy;
  const rightEnabled = canScoreByMatchState && rightServing && !undoBusy;
  const preStartServeSideLabel =
    activeSide === leftSide ? "Đội bên trái" : "Đội bên phải";
  const preStartServeHint = waitingStartActive
    ? "Chạm để đổi đội giao trước game này"
    : "Chạm để chọn đội giao trước trận";

  const openCccd = useCallback((u) => {
    setCccdUser(u || null);
    setCccdOpen(!!u);
  }, []);

  const cta = useMemo(() => {
    if (match?.status === "finished") {
      return null;
    }

    const bestOfNum = Number(rules?.bestOf || 1);
    const needSetWins = Math.floor(bestOfNum / 2) + 1;
    const decidedWinner =
      aWins >= needSetWins ? "A" : bWins >= needSetWins ? "B" : "";

    if (matchDecided && decidedWinner) {
      return {
        label: "Kết thúc trận",
        danger: true,
        onPress: () => finishMatchNow(decidedWinner),
      };
    }

    const currentGameAlreadyCounted = Boolean(
      isGameWin(
        currentGameScoreA,
        currentGameScoreB,
        Number(rules?.pointsToWin ?? 11),
        !!rules?.winByTwo,
      ),
    );

    const gameFinished = isGameWin(
      curA,
      curB,
      Number(rules?.pointsToWin ?? 11),
      !!rules?.winByTwo,
    );

    const previewAWins =
      gameFinished && !currentGameAlreadyCounted && curA > curB ? aWins + 1 : aWins;
    const previewBWins =
      gameFinished && !currentGameAlreadyCounted && curB > curA ? bWins + 1 : bWins;

    const winnerBySets =
      previewAWins >= needSetWins ? "A" : previewBWins >= needSetWins ? "B" : "";

    // ✅ Đủ set thắng ⇒ "Kết thúc trận"
    if (winnerBySets) {
      return {
        label: "Kết thúc trận",
        danger: true,
        onPress: () => finishMatchNow(winnerBySets),
      };
    }

    // ✅ Game hiện tại đã kết thúc
    if (gameFinished) {
      const finishedGames = previewAWins + previewBWins;
      const remainingGames = bestOfNum - finishedGames;

      if (remainingGames > 0) {
        // Còn game ⇒ "Bắt game tiếp"
        return {
          label: "Bắt game tiếp",
          danger: false,
          onPress: startNextGame,
        };
      }

      // Hết game theo BO nhưng chưa set winnerBySets (trường hợp lệch) ⇒ kết thúc
      const finalWinner = previewAWins > previewBWins ? "A" : "B";
      return {
        label: "Kết thúc trận",
        danger: true,
        onPress: () => finishMatchNow(finalWinner),
      };
    }

    if (needsStartAction) {
      return {
        label: "Bắt đầu",
        danger: false,
        onPress: onStart,
      };
    }

    // Đang chơi dở ⇒ không có CTA (tập trung bắt điểm)
    return null;
  }, [
    match?.status,
    matchDecided,
    needsStartAction,
    rules?.bestOf,
    rules?.pointsToWin,
    rules?.winByTwo,
    aWins,
    bWins,
    curA,
    curB,
    currentGameScoreA,
    currentGameScoreB,
    onStart,
    startNextGame,
    finishMatchNow,
  ]);

  const voiceCommandParseContext = useMemo(
    () => ({
      activeSide,
      leftSide,
      rightSide,
      canUndo: canUndoLive,
      localBreak: Boolean(activeBreak),
      ctaLabel: cta?.label || "",
    }),
    [activeSide, activeBreak, leftSide, rightSide, canUndoLive, cta?.label],
  );

  const {
    isListening: isVoiceListening,
    isProcessing: isVoiceProcessing,
  } = useVoiceCommands({
    enabled: voiceCommandEnabled && Boolean(match?._id) && match?.status !== "finished",
    onCommand: handleVoiceCommand,
    onError: handleVoiceCommandError,
    onNoMatch: handleVoiceNoMatch,
    apiUrl: VOICE_API_URL,
    context: voiceCommandParseContext,
    trackTranscript: false,
  });

  voiceCommandCtxRef.current = {
    activeSide,
    canScoreNow,
    canUndo: canUndoLive,
    handleCallMedical,
    handleCallTimeout,
    handleContinue,
    inc,
    incBusy,
    leftSide,
    localBreak: activeBreak,
    onUndo,
    primaryCtaLabel: cta?.label || "",
    primaryCtaPress: cta?.onPress,
    rightSide,
    swapSides,
    toggleServeSide,
    toggleServerNum,
    undoBusy,
  };

  const midUsesServeToggle =
    eventType === "single" ||
    isOpeningServeLocked ||
    waitingStartActive ||
    match?.status !== "live" ||
    isOpeningServe ||
    activeServerNum !== 1;
  const midLabel = midUsesServeToggle ? "Đổi giao" : "Đổi tay";
  const midIcon = midUsesServeToggle ? "swap-calls" : "swap-vert";
  const onMidPress = midUsesServeToggle ? toggleServeSide : toggleServerNum;
  const breakPalette =
    activeBreak?.type === "medical"
      ? {
          label: t.dark ? "#fca5a5" : "#dc2626",
          timer: t.dark ? "#fecaca" : "#dc2626",
          overlayBg: t.dark ? "rgba(45, 16, 16, 0.96)" : "rgba(255, 245, 245, 0.96)",
          overlayBorder: t.dark ? "#7f1d1d" : "#fecaca",
          buttonBg: t.dark ? "#b91c1c" : "#dc2626",
          buttonBorder: t.dark ? "#f87171" : "#ef4444",
          buttonText: "#ffffff",
          buttonShadow: t.dark ? "#ef4444" : "#dc2626",
        }
      : {
          label: t.dark ? "#fbbf24" : "#d97706",
          timer: t.dark ? "#fde68a" : "#b45309",
          overlayBg: t.dark ? "rgba(43, 29, 10, 0.96)" : "rgba(255, 251, 235, 0.96)",
          overlayBorder: t.dark ? "#92400e" : "#fcd34d",
          buttonBg: t.dark ? "#b45309" : "#d97706",
          buttonBorder: t.dark ? "#fbbf24" : "#f59e0b",
          buttonText: "#ffffff",
          buttonShadow: t.dark ? "#f59e0b" : "#d97706",
        };

  // ====== Ask-once-at-half-set per game ======
  useEffect(() => {
    if (match?.status !== "live" || waitingStartActive || midPoint == null) return;
    const asked = !!midAskedRef.current[curIdx];
    const isAtMidNow = curA === midPoint || curB === midPoint;
    if (!asked && isAtMidNow) {
      setMidPromptOpen(true);
      midAskedRef.current[curIdx] = true; // mark asked for this game
    }
  }, [match?.status, waitingStartActive, curIdx, curA, curB, midPoint]);

  useEffect(() => {
    const f = forcedServerRef.current;
    if (!f?.uid) return;

    const raw = serve?.serverId ? String(serve.serverId) : "";
    if (raw && raw === f.uid) {
      // server đã sync đúng -> bỏ pin sớm
      forcedServerRef.current.until = 0;
      forcedServerRef.current.uid = "";
    }
  }, [serve?.serverId]);

  /* ========== render ========== */
  const showInitialSkeleton = isLoading && !liveMatch;
  if (showInitialSkeleton)
    return (
      <RefereeJudgeSkeleton
        tokens={t}
        insets={insets}
        pageSafeEdges={pageSafeEdges}
        pageBottomInset={pageBottomInset}
        compact={isCompactLandscape || !isLandscape}
      />
    );
  if (error && !match)
    return (
      <View
        style={[
          s.alertError,
          { backgroundColor: t.chipErrBg, borderColor: t.chipErrBd },
        ]}
      >
        <Text style={[s.alertText, { color: t.chipErrFg }]}>
          {textOf(error?.data?.message) ||
            textOf(error?.error) ||
            "Lỗi tải trận"}
        </Text>
      </View>
    );
  if (!match) return null;

  // current court id if any
  const currentCourtId =
    match?.court?._id || match?.court?.id || match?.court || match?.courtId;

  const currentCourtName =
    typeof match?.court === "object"
      ? textOf(
          match?.court?.name ||
            match?.court?.label ||
            match?.court?.title ||
            match?.court,
        )
      : textOf(match?.courtName || match?.meta?.courtName || "");

  const leftGameScore = leftSide === "A" ? curA : curB;
  const rightGameScore = rightSide === "A" ? curA : curB;
  const leftSetWins = leftSide === "A" ? aWins : bWins;
  const rightSetWins = rightSide === "A" ? aWins : bWins;
  const leftMatchWins = match?.status === "finished" && leftSetWins >= needSetWinsVal ? 1 : 0;
  const rightMatchWins = match?.status === "finished" && rightSetWins >= needSetWinsVal ? 1 : 0;

  const clockControl = <View testID="referee-match-clock" style={[s.refereeClockPill, { minWidth: isLandscape ? 94 : 100, minHeight: 40, paddingHorizontal: 7, gap: 5 }, !t.dark && { backgroundColor: t.colors.card, borderColor: t.colors.border }]}>
    <MaterialIcons name="schedule" size={15} color={t.colors.text} />
    <MatchElapsedClock startedAt={matchStartedAt} finishedAt={matchFinishedAt} running={Boolean(matchStartedAt) && matchStatus !== "finished"} style={[s.clockText, { color: t.colors.text, fontSize: 14, fontVariant: ["tabular-nums"] }]} />
  </View>;
  const orientationControl = (
    <TouchableOpacity testID="referee-rotate" accessibilityLabel={isLandscape ? "Chuyển sang màn hình dọc" : "Chuyển sang màn hình ngang"} disabled={orientationBusy} onPress={rotateScreen}>
                  <View style={[s.iconBtnSetting, useCompactTopChrome && s.iconBtnSettingCompact, { backgroundColor: t.dark ? "#0b2747" : t.chipInfoBg }]}>
                    {orientationBusy ? <ActivityIndicator size="small" color={t.chipInfoFg} /> : <MaterialIcons name="screen-rotation" size={18} color={t.chipInfoFg} />}
                  </View>
                </TouchableOpacity>
  );
  const utilityControls = (
              <View
                style={[
                  s.topUtilityControls,
                  useCompactTopChrome && s.topUtilityControlsCompact,
                  (useDuoUtilityRail || useDuoLeftRail) && { flexDirection: "column", gap: 10 },
                ]}
              >
                  {isLandscape && !useDuoUtilityRail && !useDuoLeftRail ? clockControl : null}
                {isLandscape ? orientationControl : null}
                {/* Nút Voice Commands */}
                <TouchableOpacity
                  onPress={() => {
                    const next = !voiceCommandEnabled;
                    setVoiceCommandEnabled(next);
                    Toast.show({
                      type: next ? "success" : "info",
                      text1: next
                        ? "Đã bật voice command"
                        : "Đã tắt voice command",
                      text2: next
                        ? 'Có thể nói: "điểm", "đổi giao", "đổi tay", "timeout", "bắt đầu"...'
                        : undefined,
                      visibilityTime: 2000,
                    });
                  }}
                >
                  <View
                    style={[
                      s.iconBtnSetting,
                      useCompactTopChrome && s.iconBtnSettingCompact,
                      {
                        borderRadius: 20,
                        backgroundColor: voiceCommandEnabled
                          ? isVoiceListening
                            ? t.colors.primary
                            : "#f59e0b"
                          : t.dark ? "#0b2747" : t.chipInfoBg,
                      },
                    ]}
                  >
                    {isVoiceProcessing ? (
                      <ActivityIndicator size="small" color={t.chipInfoFg} />
                    ) : (
                      <MaterialIcons
                        name={
                          voiceCommandEnabled
                            ? "keyboard-voice"
                            : "voice-over-off"
                        }
                        size={useCompactTopChrome ? 18 : 20}
                        color={voiceCommandEnabled ? "#fff" : t.chipInfoFg}
                      />
                    )}
                  </View>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    const nextState = !voiceEnabled;
                    setVoiceEnabled(nextState);
                    if (nextState) {
                      Speech.speak("Bật âm thanh");
                    } else {
                      Speech.stop();
                    }
                  }}
                >
                  <View
                    style={[
                      s.iconBtnSetting,
                      useCompactTopChrome && s.iconBtnSettingCompact,
                      {
                        borderRadius: 20,
                        backgroundColor: voiceEnabled
                          ? t.colors.primary
                          : t.dark ? "#0b2747" : t.chipInfoBg,
                        borderWidth: 1,
                        borderColor: voiceEnabled
                          ? t.colors.primary
                          : t.dark ? "#2b648d" : t.chipInfoBd,
                      },
                    ]}
                  >
                    <MaterialIcons
                      name={voiceEnabled ? "volume-up" : "volume-off"}
                      size={useCompactTopChrome ? 18 : 20}
                      color={voiceEnabled ? "#fff" : t.chipInfoFg}
                    />
                  </View>
                </TouchableOpacity>
                {/* NÚT SETTINGS GÓC PHẢI */}
                <TouchableOpacity onPress={() => setSettingsOpen(true)}>
                  <View
                    style={[
                      s.iconBtnSetting,
                      useCompactTopChrome && s.iconBtnSettingCompact,
                      {
                        borderRadius: 20,
                        backgroundColor: t.dark ? "#0b2747" : t.chipInfoBg,
                        borderWidth: 1,
                        borderColor: t.dark ? "#2b648d" : t.chipInfoBd,
                      },
                    ]}
                  >
                    <MaterialIcons
                      name="settings"
                      size={useCompactTopChrome ? 18 : 20}
                      color={t.chipInfoFg}
                    />
                  </View>
                </TouchableOpacity>
              <NotificationHeaderActions />
              </View>
  );

  return (
    <SafeAreaView
      edges={pageSafeEdges}
      style={[s.page, { backgroundColor: t.dark ? "#031129" : t.colors.background }]}
    >
      {t.dark ? (
        <LinearGradient
          colors={["#061c37", "#03132b", "#020d20"]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      ) : null}
      <View
        style={{
          flex: 1,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: pageBottomInset,
        }}
      >
        {/* Giải tập huấn trọng tài: thẻ hướng dẫn từng bước (giải thường → không render gì). */}
        <RefereeTrainingCoach match={match} top={56} />
        {/* Trạng thái đồng bộ khi chấm "trên máy trước": chỉ hiện lúc còn thao tác chưa lên server */}
        {liveSync?.optimistic && (Number(liveSync?.pendingCount || 0) > 0 || liveSync?.online === false) ? (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              bottom: pageBottomInset + 6,
              alignSelf: "center",
              zIndex: 60,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 12,
              paddingVertical: 5,
              borderRadius: 999,
              backgroundColor: liveSync?.online === false ? "rgba(185,28,28,0.92)" : "rgba(180,83,9,0.92)",
            }}
          >
            <MaterialIcons name={liveSync?.online === false ? "cloud-off" : "cloud-upload"} size={14} color="#fff" />
            <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>
              {liveSync?.online === false
                ? `Mất mạng · ${Number(liveSync?.pendingCount || 0)} thao tác chờ gửi`
                : `Đang đồng bộ ${Number(liveSync?.pendingCount || 0)} thao tác…`}
            </Text>
          </View>
        ) : null}
        {/* ===== TOP MENU ===== */}
        <View
          style={[
            s.card,
            s.topCard,
            useCompactTopChrome && s.topCardCompact,
            {
              backgroundColor: t.dark ? "#071b35" : t.colors.card,
              borderColor: t.dark ? "#123d62" : t.colors.border,
              marginLeft: t.dark && !isDuoScoringLayout ? -insets.left : 0,
              marginRight: t.dark && !isDuoScoringLayout ? -insets.right : 0,
              paddingLeft: t.dark ? (isDuoScoringLayout ? 7 : insets.left + 7) : undefined,
              paddingRight: t.dark ? (isDuoScoringLayout ? 7 : insets.right + 7) : undefined,
            },
          ]}
        >
          {t.dark ? <LinearGradient colors={["#0a2545", "#06172e"]} style={[StyleSheet.absoluteFill, { borderRadius: 18 }]} pointerEvents="none" /> : null}
          {!isLandscape ? <RefereePortraitHeader code={baseCode} detail={`BO${Number(rules?.bestOf || 1)} · GAME ${curIdx + 1}`} utilities={utilityControls} clock={<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>{clockControl}{orientationControl}</View>}
            onBack={handleBack} onUndo={onUndo} onSwap={swapSides} onCourt={isPreMatch && userMatch !== "true" ? () => setCourtOpen(true) : undefined}
            preStart={isPreMatch} undoDisabled={undoBusy || !canUndoLive} undoBusy={undoBusy} courtLabel={currentCourtId ? "Đổi sân" : "Gán sân"}
            colors={{ text: t.colors.text, card: t.dark ? "#0a2342" : t.colors.card, border: t.colors.border }} /> : (
          <View
            style={[
              s.topHeaderRow,
              useCompactTopChrome && s.topHeaderRowCompact,
              width < 540 && { flexWrap: "wrap" },
            ]}
          >
              {useDuoLeftRail ? <View style={[s.chip, s.topHeaderChip, { backgroundColor: t.dark ? "#0c2746" : t.chipInfoBg, borderColor: t.dark ? "#1c5079" : t.chipInfoBd }]}><Text style={[s.matchCodeText, { color: t.colors.text }]} numberOfLines={1} adjustsFontSizeToFit>{headerText}</Text></View> : <View
                style={[
                  s.topPrimaryControls,
                  useCompactTopChrome && s.topPrimaryControlsCompact,
                  width < 540 && { flexBasis: "100%", flexGrow: 0 },
                ]}
              >
                <Ripple
                  onPress={handleBack}
                  style={[
                    s.iconBtn,
                    useCompactTopChrome && s.iconBtnCompact,
                    {
                      backgroundColor: t.dark ? "#0a2342" : t.colors.card,
                      borderWidth: t.dark ? 1 : 0,
                      borderColor: "#1b557f",
                    },
                  ]}
                  rippleContainerBorderRadius={8}
                >
                  <Ionicons
                    name="chevron-back"
                    size={20}
                    color={t.colors.text}
                  />
                </Ripple>

                {/* CODE | BOx | Gx */}
                <View
                  style={[
                    s.chip,
                    s.topHeaderChip,
                    useCompactTopChrome && s.topHeaderChipCompact,
                    {
                      paddingVertical: 6,
                      paddingHorizontal: 10,
                      backgroundColor: t.dark ? "#0c2746" : t.chipInfoBg,
                      borderColor: t.dark ? "#1c5079" : t.chipInfoBd,
                    },
                  ]}
                >
                  <Text
                    style={[
                      s.matchCodeText,
                      useCompactTopChrome && s.matchCodeTextCompact,
                      { color: t.colors.text },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {headerText}
                  </Text>
                  {false && (
                    <Ripple
                      onPress={swapSides}
                      style={[
                        s.btnSwapSm,
                        {
                          backgroundColor: t.chipInfo2Bg,
                          borderColor: t.chipInfo2Bd,
                        },
                      ]}
                      rippleContainerBorderRadius={10}
                    >
                      <MaterialIcons
                        name="swap-horiz"
                        size={16}
                        color={t.colors.text}
                      />
                      <Text
                        style={[s.btnSwapSmText, { color: t.chipInfo2Fg }]}
                      >
                        Đổi bên
                      </Text>
                    </Ripple>
                  )}
                </View>

                <View
                  style={[
                    s.topActionGroup,
                    useCompactTopActions && s.topActionGroupCompact,
                  ]}
                >
                  {!isPreMatch && (
                    <>
                      <Ripple
                        onPress={onUndo}
                        disabled={undoBusy || !canUndoLive}
                        style={[
                          s.btnUndoSm,
                          useCompactTopActions && s.btnUndoSmCompact,
                          (undoBusy || !canUndoLive) &&
                            s.btnDisabled,
                          t.dark && { backgroundColor: "#8c5a1a", borderColor: "#f5c243", opacity: (undoBusy || !canUndoLive) ? 0.65 : 1 },
                        ]}
                        rippleContainerBorderRadius={10}
                      >
                        {undoBusy ? (
                          <ActivityIndicator size="small" />
                        ) : (
                          <MaterialIcons
                            name="undo"
                            size={16}
                            color={t.dark ? "#fff1bf" : "#92400e"}
                          />
                        )}
                        {showTopActionLabels ? (
                          <Text
                            style={[
                              s.btnUndoSmText,
                              useCompactTopActions && s.btnUndoSmTextCompact,
                              t.dark && { color: "#fff1bf" },
                            ]}
                            numberOfLines={1}
                          >
                            Hoàn tác
                          </Text>
                        ) : null}
                      </Ripple>

                      <Ripple
                        onPress={swapSides}
                        style={[
                          s.btnSwapSm,
                          useCompactTopActions && s.topSecondaryBtnCompact,
                          {
                            backgroundColor: t.dark ? "#0a2a49" : t.chipInfo2Bg,
                            borderColor: t.dark ? "#0995cf" : t.chipInfo2Bd,
                          },
                        ]}
                        rippleContainerBorderRadius={10}
                      >
                        <MaterialIcons
                          name="swap-horiz"
                          size={16}
                          color={t.colors.text}
                        />
                        {showTopActionLabels ? (
                          <Text
                            style={[
                              s.btnSwapSmText,
                              useCompactTopActions && s.topSecondaryBtnTextCompact,
                              { color: t.chipInfo2Fg },
                            ]}
                            numberOfLines={1}
                          >
                            Đổi bên
                          </Text>
                        ) : null}
                      </Ripple>
                    </>
                  )}
                </View>

                {/* Toggle người giao #1/#2 */}
                <Ripple
                  onPress={toggleServerNum}
                  disabled={incBusy || undoBusy || isOpeningServeLocked}
                  style={[
                    s.btnOutlineSm,
                    useCompactTopActions && s.topSecondaryBtnCompact,
                    {
                      width: useCompactTopActions ? 38 : 54,
                      height: useCompactTopActions ? 34 : 36,
                      display: "flex",
                      justifyContent: "center",
                      alignItems: "center",
                      backgroundColor: t.colors.card,
                      borderColor: t.colors.border,
                    },
                    (incBusy || undoBusy || isOpeningServeLocked) &&
                      s.btnDisabled,
                  ]}
                  rippleContainerBorderRadius={10}
                >
                  <Text
                    style={[
                      s.btnOutlineSmText,
                      useCompactTopActions && s.topSecondaryBtnTextCompact,
                      { color: t.colors.text },
                    ]}
                  >
                    {activeServerNum}
                  </Text>
                </Ripple>

                {/* Gán/Đổi sân (court) */}
                {isPreMatch && userMatch !== "true" && (
                  <Ripple
                    onPress={() => setCourtOpen(true)}
                    style={[
                      s.btnOutlineSm,
                      useCompactTopActions && s.topSecondaryBtnCompact,
                      {
                        backgroundColor: t.colors.card,
                        borderColor: t.colors.border,
                      },
                    ]}
                    rippleContainerBorderRadius={10}
                  >
                    <MaterialIcons
                      name="edit-location"
                        size={16}
                        color={t.colors.text}
                      />
                      {showCourtActionLabel ? (
                        <Text
                          style={[
                            s.btnOutlineSmText,
                            useCompactTopActions && s.topSecondaryBtnTextCompact,
                            { color: t.colors.text },
                          ]}
                          numberOfLines={1}
                        >
                          {currentCourtId ? "Đổi sân" : "Gán sân"}
                        </Text>
                      ) : null}
                    </Ripple>
                  )}
                </View>}
              {useDuoUtilityRail || useDuoLeftRail ? clockControl : utilityControls}
          </View>)}

        </View>

        {currentCourtId && !!currentCourtName ? (
          <View
            style={[
              s.btnCourtNameSm,
              useCompactTopActions && s.btnCourtNameSmCompact,
              { backgroundColor: t.colors.card, borderColor: t.colors.border },
            ]}
          >
            <Text
              style={[
                s.btnCourtNameSmText,
                useCompactTopActions && s.btnCourtNameSmTextCompact,
                { color: t.colors.text },
              ]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {currentCourtName}
            </Text>
          </View>
        ) : null}

        {/* ===== SCOREBOARD ===== */}
        <View
          style={[
            s.card,
            s.scoreboardCard,
            isTightLandscape && s.scoreboardCardCompact,
            {
              backgroundColor: t.dark ? "#05172d" : t.colors.card,
              borderColor: t.dark ? "#0c5076" : t.colors.border,
            },
          ]}
        >
          {t.dark ? (
            <Image
              source={require("@/assets/images/referee-court-bg.jpg")}
              style={s.refereeCourtBackground}
              contentFit="fill"
            />
          ) : null}
          <View style={s.scoreboardBody} onLayout={({ nativeEvent: { layout } }) => {
            setBoardViewport((current) => Math.abs(current.width - layout.width) < 1 && Math.abs(current.height - layout.height) < 1 ? current : { width: layout.width, height: layout.height });
          }}>
            <ScrollView style={{ flex: 1, minWidth: 0 }} contentContainerStyle={{ flexGrow: 1, width: "100%", minHeight: boardLayout.minHeight }} bounces={false}>
            <RefereeBoardRow
              layout={boardLayout}
              style={[
                s.scoreboardRow,
                isCompactLandscape && s.scoreboardRowCompact,
                { gap: boardLayout.gap, minHeight: boardLayout.minHeight },
              ]}
            >
              <TeamSimple
                teamKey={leftSide}
                panelSide="left"
                players={leftSide === "A" ? playersA : playersB}
                slotsNow={leftSide === "A" ? slotsNowA : slotsNowB}
                teamName={leftSide === "A" ? teamNameA : teamNameB}
                onSwap={() => swapTeamSlots(leftSide)}
                source={match}
                isServing={leftSide === activeSide}
                activeSide={activeSide}
                serverUidShow={serverUidShow}
                onPressAvatar={openCccd}
                compact={isCompactLandscape}
                airy={useAiryScoreboard}
                airyWide={useWideAiryScoreboard}
                timeoutRemaining={leftSide === "A" ? toA : toB}
                medicalRemaining={leftSide === "A" ? medA : medB}
                timeoutLimit={timeoutPerGame}
                medicalLimit={medicalLimit}
                onTimeout={handleCallTimeout}
                onMedical={handleCallMedical}
                breakDisabled={needsStartAction || !canScoreByMatchState}
                preStart={needsStartAction}
                layout={boardLayout}
              />

              <View
                testID="referee-score"
                style={[
                  s.centerCol,
                  isCompactLandscape && s.centerColCompact,
                  !needsStartAction && useAiryScoreboard && s.centerColAiry,
                  !needsStartAction &&
                    useWideAiryScoreboard &&
                    s.centerColAiryWide,
                  {
                    paddingVertical: boardLayout.padding,
                    paddingHorizontal: boardLayout.padding,
                    justifyContent: "space-evenly",
                    gap: 3,
                    backgroundColor: t.dark ? "#06172b85" : t.colors.card,
                    borderColor: t.dark ? "#16466c" : t.colors.border,
                  },
                ]}
              >
                {t.dark ? <Image source={require("@/assets/images/referee-pickleball.png")} style={[{ width: boardLayout.ballSize, height: boardLayout.ballSize, flexShrink: 0 }, !useWideBoard && { position: "absolute", top: boardLayout.padding, alignSelf: "center" }]} contentFit="contain" /> : null}
                {!useWideBoard && <View style={{ width: "100%", flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 8 }}>
                  <Text style={{ color: "#08c9f7", fontSize: boardLayout.chipFont, fontWeight: "900" }}>ĐỘI {leftSide}</Text>
                  <Text style={{ color: "#9fe92f", fontSize: boardLayout.chipFont, fontWeight: "900" }}>ĐỘI {rightSide}</Text>
                </View>}
                {needsStartAction ? (
                  <View
                    style={[
                      s.preStartCenter,
                      isCompactLandscape && s.preStartCenterCompact,
                      { flex: 1, minHeight: 0, gap: boardLayout.gap, paddingVertical: 0 },
                    ]}
                  >
                    {!useWideBoard ? <RefereePortraitScore left={leftGameScore} right={rightGameScore} height={Math.ceil(boardLayout.scoreLine * Math.min(Math.max(fontScale, 1), 1.3))} color={t.colors.text} /> : (
                    <Text testID="referee-score-digits" minimumFontScale={0.7} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={[s.refereeCenterScore, { color: t.colors.text, fontSize: boardLayout.scoreFont, lineHeight: boardLayout.scoreLine, width: "100%", height: Math.ceil(boardLayout.scoreLine * Math.min(Math.max(fontScale, 1), 1.3)), flexShrink: 0 }]}>
                      {leftGameScore} : {rightGameScore}
                    </Text>
                    )}
                    <Text
                      style={[
                        s.preStartLabel,
                        isCompactLandscape && s.preStartLabelCompact,
                        s.refereePreStartPill,
                        { color: t.colors.text, minWidth: 0, maxWidth: "100%", fontSize: boardLayout.chipFont },
                      ]}
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.3}
                    >
                      Chưa bắt đầu
                    </Text>
                    <Ripple
                      onPress={toggleServeSide}
                      rippleContainerBorderRadius={999}
                      style={[
                        s.preStartServeBtn,
                        isCompactLandscape && s.preStartServeBtnCompact,
                        {
                          borderColor: "#04c6f5",
                          backgroundColor: t.dark ? "#063053" : "#0a84ff15",
                        },
                      ]}
                    >
                      <MaterialIcons
                        name="swap-calls"
                        size={isCompactLandscape ? 20 : 24}
                        color={t.colors.primary}
                      />
                      <Text
                        style={[
                          s.preStartServeBtnText,
                          isCompactLandscape && s.preStartServeBtnTextCompact,
                          { color: t.colors.primary, flexShrink: 1, textAlign: "center", fontSize: boardLayout.chipFont },
                        ]}
                        numberOfLines={2}
                        maxFontSizeMultiplier={1.3}
                      >
                        {preStartServeSideLabel} giao trước
                      </Text>
                    </Ripple>
                    <Text
                      style={[
                        s.preStartHint,
                        isCompactLandscape && s.preStartHintCompact,
                        { color: t.muted, fontSize: boardLayout.calloutFont },
                      ]}
                      numberOfLines={2}
                      maxFontSizeMultiplier={1.3}
                    >
                      {preStartServeHint}
                    </Text>
                  </View>
                ) : !useWideBoard ? (
                  <>
                    <RefereePortraitScore left={leftGameScore} right={rightGameScore} height={Math.ceil(boardLayout.scoreLine * Math.min(Math.max(fontScale, 1), 1.3))} color={t.colors.text} />
                    <Ripple accessibilityLabel="Đổi người giao bóng" onPress={toggleServerNum} disabled={incBusy || undoBusy || isOpeningServeLocked} style={[s.refereeServeChip, { minHeight: 32, minWidth: 0, borderColor: "#0b679c", backgroundColor: "#082f52b8", paddingVertical: 3 }]}>
                      <Text maxFontSizeMultiplier={1.3} style={[s.refereeServeChipText, { fontSize: boardLayout.chipFont }]}>Lượt giao {activeServerNum} · GAME {curIdx + 1}</Text>
                    </Ripple>
                    <Text maxFontSizeMultiplier={1.3} style={{ color: t.subtext, fontSize: boardLayout.calloutFont, fontWeight: "700" }}>Đọc điểm: {callout || "—"}</Text>
                    <View style={{ flexDirection: "row", justifyContent: "center", gap: 18, paddingTop: 4, borderTopWidth: 1, borderTopColor: "#16466c", width: "100%" }}>
                      <Text maxFontSizeMultiplier={1.3} style={{ color: t.colors.text, fontSize: boardLayout.chipFont, fontWeight: "800" }}>GAME {leftSetWins} – {rightSetWins}</Text>
                      <Text maxFontSizeMultiplier={1.3} style={{ color: t.colors.text, fontSize: boardLayout.chipFont, fontWeight: "800" }}>MATCH {leftMatchWins} – {rightMatchWins}</Text>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={[s.refereeCenterTop, { marginTop: 0, flexShrink: 0 }]}>
                      <View style={[s.refereeServeChip, { minWidth: 0, minHeight: boardLayout.chipHeight, paddingVertical: 0, borderColor: "#0b679c", backgroundColor: "#082f52b8" }]}>
                        <Text maxFontSizeMultiplier={1.3} style={[s.refereeServeChipText, { fontSize: boardLayout.chipFont }]}>Lượt giao {activeServerNum}</Text>
                      </View>
                      <Text maxFontSizeMultiplier={1.3} style={[s.refereeCallout, { color: t.subtext, fontSize: boardLayout.calloutFont, lineHeight: boardLayout.calloutLine }]} numberOfLines={1}>
                        {callout || "—"}
                      </Text>
                    </View>
                    <Text testID="referee-score-digits" minimumFontScale={0.7} maxFontSizeMultiplier={1.3} style={[s.refereeCenterScore, { color: t.colors.text, fontSize: boardLayout.scoreFont, lineHeight: boardLayout.scoreLine, width: "100%", height: Math.ceil(boardLayout.scoreLine * Math.min(Math.max(fontScale, 1), 1.3)), flexShrink: 0 }]} adjustsFontSizeToFit numberOfLines={1}>
                      {leftGameScore} : {rightGameScore}
                    </Text>
                    <View style={[s.refereeGameChip, { minWidth: 0, minHeight: boardLayout.chipHeight, paddingVertical: 0, flexShrink: 0, borderColor: "#0b679c", backgroundColor: "#082f52b8" }]}>
                      <Text maxFontSizeMultiplier={1.3} style={[s.refereeGameChipText, { fontSize: boardLayout.chipFont }]}>GAME {curIdx + 1}</Text>
                    </View>
                    <View style={[s.refereeResultGrid, { flexShrink: 0, paddingTop: boardLayout.gap, marginTop: 0 }]}>
                      <View style={s.refereeResultTeam}>
                        <Text maxFontSizeMultiplier={1.3} style={[s.refereeResultNumber, { color: "#08c9f7", fontSize: boardLayout.resultFont, lineHeight: boardLayout.resultLine }]}>{leftSetWins}</Text>
                        <Text maxFontSizeMultiplier={1.3} style={[s.refereeResultLabel, { fontSize: boardLayout.resultLabelFont, lineHeight: boardLayout.resultLabelLine }]}>GAME</Text>
                        <Text maxFontSizeMultiplier={1.3} style={[s.refereeResultNumber, { color: "#fff", fontSize: boardLayout.resultFont, lineHeight: boardLayout.resultLine }]}>{leftMatchWins}</Text>
                        <Text maxFontSizeMultiplier={1.3} style={[s.refereeResultLabel, { fontSize: boardLayout.resultLabelFont, lineHeight: boardLayout.resultLabelLine }]}>MATCH</Text>
                      </View>
                      <View style={s.refereeResultDivider} />
                      <View style={s.refereeResultTeam}>
                        <Text maxFontSizeMultiplier={1.3} style={[s.refereeResultNumber, { color: "#9fe92f", fontSize: boardLayout.resultFont, lineHeight: boardLayout.resultLine }]}>{rightSetWins}</Text>
                        <Text maxFontSizeMultiplier={1.3} style={[s.refereeResultLabel, { fontSize: boardLayout.resultLabelFont, lineHeight: boardLayout.resultLabelLine }]}>GAME</Text>
                        <Text maxFontSizeMultiplier={1.3} style={[s.refereeResultNumber, { color: "#fff", fontSize: boardLayout.resultFont, lineHeight: boardLayout.resultLine }]}>{rightMatchWins}</Text>
                        <Text maxFontSizeMultiplier={1.3} style={[s.refereeResultLabel, { fontSize: boardLayout.resultLabelFont, lineHeight: boardLayout.resultLabelLine }]}>MATCH</Text>
                      </View>
                    </View>
                  </>
                )}
              </View>

              <TeamSimple
                teamKey={rightSide}
                panelSide="right"
                players={rightSide === "A" ? playersA : playersB}
                slotsNow={rightSide === "A" ? slotsNowA : slotsNowB}
                teamName={rightSide === "A" ? teamNameA : teamNameB}
                onSwap={() => swapTeamSlots(rightSide)}
                source={match}
                isServing={rightSide === activeSide}
                activeSide={activeSide}
                serverUidShow={serverUidShow}
                onPressAvatar={openCccd}
                compact={isCompactLandscape}
                airy={useAiryScoreboard}
                airyWide={useWideAiryScoreboard}
                timeoutRemaining={rightSide === "A" ? toA : toB}
                medicalRemaining={rightSide === "A" ? medA : medB}
                timeoutLimit={timeoutPerGame}
                medicalLimit={medicalLimit}
                onTimeout={handleCallTimeout}
                onMedical={handleCallMedical}
                breakDisabled={needsStartAction || !canScoreByMatchState}
                preStart={needsStartAction}
                layout={boardLayout}
              />
            </RefereeBoardRow>
            </ScrollView>
          </View>
        </View>

        {/* ===== BOTTOM CONTROL CARD ===== */}
        <View
          style={[
            s.card,
            s.bottomCard,
            isTightLandscape && s.bottomCardCompact,
            {
              backgroundColor: t.dark ? "#071b35" : t.colors.card,
              borderColor: t.dark ? "#123d62" : t.colors.border,
              marginLeft: t.dark && !isDuoScoringLayout ? -insets.left : 0,
              marginRight: t.dark && !isDuoScoringLayout ? -insets.right : 0,
              paddingLeft: t.dark ? (isDuoScoringLayout ? 10 : insets.left + 10) : undefined,
              paddingRight: t.dark ? (isDuoScoringLayout ? 10 : insets.right + 10) : undefined,
            },
          ]}
        >
          {t.dark ? <LinearGradient colors={["#0a2545", "#06172e"]} style={[StyleSheet.absoluteFill, { borderRadius: 20 }]} pointerEvents="none" /> : null}
          <View testID="referee-footer" style={[
            s.bottomBar,
            isTightLandscape && s.bottomBarCompact,
            s.refereeBottomBar,
            { alignSelf: "stretch", minWidth: 0 },
          ]}>
            {activeBreak ? (
              <Text
                style={[
                  s.clockText,
                  {
                    color: breakPalette.label,
                    fontSize: 20,
                    fontWeight: "900",
                    textTransform: "uppercase",
                    letterSpacing: 0.5,
                  },
                ]}
                maxFontSizeMultiplier={1.3}
                numberOfLines={1}
              >
                {activeBreak.type === "medical" ? "Nghỉ y tế" : "Timeout"}
              </Text>
            ) : null}

            {activeBreak ? (
              <View
                style={[
                  s.breakOverlay,
                  s.refereeBreakOverlay,
                  { minWidth: Math.min(280, width - insets.left - insets.right - 24), flexWrap: "wrap", paddingVertical: 4 },
                  {
                    backgroundColor: breakPalette.overlayBg,
                    borderColor: breakPalette.overlayBorder,
                    borderWidth: 1,
                  },
                ]}
              >
                <BreakTimer
                  endTime={activeBreak.endTime}
                  style={[s.breakTimer, { color: breakPalette.timer }]}
                />

	                <Ripple
	                  onPress={handleContinue}
	                  style={[
	                    s.btnContinue,
	                    {
	                      backgroundColor: breakPalette.buttonBg,
	                      borderColor: breakPalette.buttonBorder,
	                      borderWidth: 1,
	                      shadowColor: breakPalette.buttonShadow,
	                    },
	                  ]}
	                  rippleContainerBorderRadius={12}
	                >
	                  <Text
	                    style={[
	                      s.btnContinueText,
	                      { color: breakPalette.buttonText },
	                    ]}
	                  >
	                    Tiếp tục
	                  </Text>
	                  <MaterialIcons
	                    name="play-arrow"
	                    size={24}
	                    color={breakPalette.buttonText}
	                  />
	                </Ripple>
	              </View>
	            ) : needsStartAction ? (
              /* Trước trận: nút chính và các nút phụ co theo chiều rộng thực. */
              <View testID="referee-prestart-actions" style={[s.row, { width: "100%", flex: 0, flexBasis: "auto", minWidth: 0, marginLeft: 0, gap: boardLayout.gap, flexWrap: "wrap" }]}>
                {cta && (
                  <Ripple
                    onPress={cta.onPress}
                    rippleContainerBorderRadius={12}
                    style={[
                      s.bigActionBtn,
                      isTightLandscape && s.bigActionBtnCompact,
                      s.refereePreStartPrimary,
                      { minWidth: 0, flexBasis: 0, flexShrink: 1 },
                      !isLandscape && { flex: 0, width: "100%", flexBasis: "100%" },
                      cta.danger
                        ? { backgroundColor: "#ef4444", borderColor: "#b91c1c" }
                        : { backgroundColor: t.success, borderColor: t.success },
                    ]}
                  >
                    {!cta.danger ? <LinearGradient colors={["#42f448", "#00bf35"]} style={StyleSheet.absoluteFill} pointerEvents="none" /> : null}
                    <MaterialIcons name="play-arrow" size={isTightLandscape ? 20 : 25} color="#fff" />
                    <Text
                      style={[
                        s.bigActionText,
                        isTightLandscape && s.bigActionTextCompact,
                        { color: "#fff" },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      maxFontSizeMultiplier={1.3}
                    >
                      {cta.label === "Bắt đầu" ? "Bắt đầu trận" : cta.label}
                    </Text>
                  </Ripple>
                )}

                {isPreMatch && (
                  <Ripple
                    onPress={swapSides}
                    rippleContainerBorderRadius={12}
                    style={[
                      s.bigActionBtn,
                      isTightLandscape && s.bigActionBtnCompact,
                      s.refereePreStartSecondary,
                      { minWidth: 0, flexBasis: 0, flexShrink: 1 },
                      {
                        backgroundColor: t.dark ? "#071b35" : t.colors.card,
                        borderColor: t.dark ? "#1597d2" : t.colors.border,
                      },
                    ]}
                  >
                    <MaterialIcons
                      name="swap-horiz"
                      size={isTightLandscape ? 14 : 16}
                      color={t.colors.text}
                    />
                    <Text
                      style={[
                        s.bigActionText,
                        isTightLandscape && s.bigActionTextCompact,
                        { color: t.colors.text },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      maxFontSizeMultiplier={1.3}
                    >
                      Đổi bên
                    </Text>
                  </Ripple>
                )}

                {isPreMatch && (
                  <Ripple
                    onPress={() => setMenuOpen(true)}
                    rippleContainerBorderRadius={12}
                    style={[
                      s.bigActionBtn,
                      isTightLandscape && s.bigActionBtnCompact,
                      s.refereePreStartSecondary,
                      { minWidth: 0, flexBasis: 0, flexShrink: 1 },
                      {
                        borderColor: "#04c6f5",
                        backgroundColor: t.dark ? "#052c4c" : "#0a84ff15",
                      },
                    ]}
                  >
                    <MaterialIcons
                      name="casino"
                      size={isTightLandscape ? 14 : 16}
                      color={t.colors.primary}
                    />
                    <Text
                      style={[
                        s.btnDrawText,
                        isTightLandscape && s.bigActionTextCompact,
                        { color: t.colors.primary },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      maxFontSizeMultiplier={1.3}
                    >
                      Bốc thăm
                    </Text>
                  </Ripple>
                )}
              </View>
            ) : (
              /* In-game: score buttons centered */
              <RefereeScoreActions portrait={!isLandscape}
                style={[
                  s.row,
                  s.bottomActions,
                  isTightLandscape && s.bottomActionsCompact,
                  s.refereeActionGroup,
                  { minWidth: 0, width: "100%", flexBasis: "100%", gap: boardLayout.gap },
                ]}
              >
                <Ripple
                  onPress={() => inc(leftSide)}
                  disabled={!leftEnabled}
                  rippleContainerBorderRadius={12}
                  style={[
                    s.bigActionBtn,
                    isTightLandscape && s.bigActionBtnCompact,
                    {
                      backgroundColor: t.dark ? "#071d37" : t.colors.card,
                      borderColor: t.dark ? "#1c456c" : t.colors.border,
                    },
                    activeSide === leftSide && {
                      backgroundColor: "#08bff2",
                      borderColor: "#3be0ff",
                    },
                    s.refereeBottomAction,
                    s.refereeFluidAction,
                    !leftEnabled && s.btnDisabled,
                  ]}
                >
                  {activeSide === leftSide ? <LinearGradient colors={["#13cff9", "#009fe4"]} style={StyleSheet.absoluteFill} pointerEvents="none" /> : null}
                  {incBusy ? (
                    <ActivityIndicator />
                    ) : (
                      <MaterialIcons
                        name="add"
                        size={width < 740 ? 18 : isTightLandscape ? 21 : 26}
                        color={
                          activeSide === leftSide ? "#fff" : t.colors.text
                        }
                    />
                  )}
                  <Text
                      style={[
                        s.bigActionText,
                        isTightLandscape && s.bigActionTextCompact,
                        s.refereeBottomActionText,
                        { fontSize: width < 740 ? 12 : 15 },
                        { color: t.colors.text },
                        activeSide === leftSide && s.bigActionTextActive,
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      maxFontSizeMultiplier={1.3}
                  >
                    {isLandscape ? "Đội bên trái" : `Điểm đội ${leftSide}`}
                  </Text>
                </Ripple>

                {/* Nút giữa động: Đổi tay <-> Đổi giao */}
                <Ripple
                  onPress={onMidPress}
                  disabled={incBusy || undoBusy}
                  rippleContainerBorderRadius={12}
                  style={[
                    s.toggleBtn,
                    isTightLandscape && s.toggleBtnCompact,
                    s.refereeBottomAction,
                    s.refereeFluidAction,
                    (incBusy || undoBusy) && s.btnDisabled,
                  ]}
                >
                  <LinearGradient colors={["#ff9c12", "#dc6900"]} style={StyleSheet.absoluteFill} pointerEvents="none" />
                  <MaterialIcons
                    name={midIcon}
                    size={width < 740 ? 18 : isTightLandscape ? 21 : 26}
                    color="#fff"
                  />
                  <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={[s.toggleText, s.refereeBottomActionText, { fontSize: width < 740 ? 12 : 15, flexShrink: 1 }]}>
                    {midLabel}
                  </Text>
                </Ripple>

                <Ripple
                  onPress={() => inc(rightSide)}
                  disabled={!rightEnabled}
                  rippleContainerBorderRadius={12}
                  style={[
                    s.bigActionBtn,
                    isTightLandscape && s.bigActionBtnCompact,
                    {
                      backgroundColor: t.dark ? "#071d37" : t.colors.card,
                      borderColor: t.dark ? "#1c456c" : t.colors.border,
                    },
                    activeSide === rightSide && {
                      backgroundColor: "#93db2b",
                      borderColor: "#b3f448",
                    },
                    s.refereeBottomAction,
                    s.refereeFluidAction,
                    !rightEnabled && s.btnDisabled,
                  ]}
                >
                  {activeSide === rightSide ? <LinearGradient colors={["#9ee938", "#68bb1b"]} style={StyleSheet.absoluteFill} pointerEvents="none" /> : null}
                  {incBusy ? (
                    <ActivityIndicator />
                    ) : (
                      <MaterialIcons
                        name="add"
                        size={width < 740 ? 18 : isTightLandscape ? 21 : 26}
                        color={
                          activeSide === rightSide ? "#06240f" : t.colors.text
                        }
                    />
                  )}
                  <Text
                      style={[
                        s.bigActionText,
                        isTightLandscape && s.bigActionTextCompact,
                        s.refereeBottomActionText,
                        { fontSize: width < 740 ? 12 : 15 },
                        { color: t.colors.text },
                        activeSide === rightSide && s.bigActionTextActive,
                        activeSide === rightSide && { color: "#06240f" },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      maxFontSizeMultiplier={1.3}
                  >
                    {isLandscape ? "Đội bên phải" : `Điểm đội ${rightSide}`}
                  </Text>
                </Ripple>
              </RefereeScoreActions>
            )}
            {/* Keep the game CTA in normal flow so it cannot cover score buttons. */}
            {!needsStartAction && cta && (
              <View
                style={[
                  s.refereeFooterCta,
                  { flexBasis: "100%" },
                ]}
              >
                <Ripple
                  onPress={cta.onPress}
                  rippleContainerBorderRadius={12}
                  style={[
                    s.bigActionBtn,
                    isTightLandscape && s.bigActionBtnCompact,
                    cta.danger
                      ? { backgroundColor: "#ef4444", borderColor: "#b91c1c" }
                      : { backgroundColor: t.success, borderColor: t.success },
                  ]}
                >
                  <Text
                    style={[
                      s.bigActionText,
                      isTightLandscape && s.bigActionTextCompact,
                      { color: "#fff" },
                    ]}
                    numberOfLines={1}
                  >
                    {cta.label}
                  </Text>
                </Ripple>
              </View>
            )}
          </View>
        </View>

      {/* ===== Modal CCCD ===== */}
      <CCCDModal
        visible={cccdOpen}
        refereeDesign={modalSport}
        onClose={() => setCccdOpen(false)}
        user={cccdUser}
      />

      {/* ===== Prompt đổi bên giữa game ===== */}
      {modalSport ? <RefereeSideSwitchPrompt visible={midPromptOpen} midPoint={midPoint} onLater={() => setMidPromptOpen(false)} onConfirm={() => { setMidPromptOpen(false); swapSides(); }} /> : (
      <Modal
        visible={midPromptOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMidPromptOpen(false)}
        supportedOrientations={[
          "portrait",
          "landscape-left",
          "landscape-right",
          "landscape",
        ]}
      >
        <View style={s.promptMask}>
          <View
            style={[
              s.promptCard,
              { backgroundColor: t.colors.card, borderColor: t.colors.border },
            ]}
          >
            <Text style={[s.promptTitle, { color: t.colors.text }]}>
              Đổi bên?
            </Text>
            <Text style={[s.promptText, { color: t.subtext }]}>
              Một đội vừa chạm {midPoint ?? "—"} điểm (giữa game). Bạn có muốn
              đổi bên ngay bây giờ không?
            </Text>
            <View style={s.promptRow}>
              <Ripple
                onPress={() => setMidPromptOpen(false)}
                rippleContainerBorderRadius={10}
                style={[
                  s.btnOutline,
                  {
                    backgroundColor: t.colors.card,
                    borderColor: t.colors.border,
                  },
                ]}
              >
                <Text style={[s.btnOutlineText, { color: t.colors.text }]}>
                  Để sau
                </Text>
              </Ripple>
              <Ripple
                onPress={() => {
                  setMidPromptOpen(false);
                  swapSides();
                }}
                rippleContainerBorderRadius={10}
                style={[s.btnPrimary, { backgroundColor: t.colors.primary }]}
              >
                <Text style={s.btnPrimaryText}>Đổi bên</Text>
              </Ripple>
            </View>
          </View>
        </View>
      </Modal>
      )}

      {/* ===== Menu modal ===== */}
      <AppModal
        visible={menuOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setMenuOpen(false)}
        supportedOrientations={[
          "portrait",
          "landscape-left",
          "landscape-right",
          "landscape",
        ]}
      >
        <SafeAreaProvider style={{ flex: 1, backgroundColor: "#041329" }}>
        <SafeAreaView
          testID="serve-draw-safe-area"
          edges={["top", "right", "bottom", "left"]}
          style={[s.fullModalWrap, { backgroundColor: "#041329" }]}
        >
          <View style={[s.serveDrawHeader, isTightLandscape && { minHeight: 50, paddingHorizontal: 10 }]}>
            <View style={[s.serveDrawHeaderTitle, { flex: 1, paddingRight: 8 }, width < 540 && { flexWrap: "wrap", paddingVertical: 6, gap: 6 }]}>
              <View style={s.serveDrawHeaderIcon}><MaterialIcons name="casino" size={27} color="#12c8f8" /></View>
              <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={[s.serveDrawHeaderText, { flexShrink: 1 }, isTightLandscape && { fontSize: 17 }]}>Bốc thăm giao trước</Text>
              <View style={[s.serveDrawMatchCode, { flexShrink: 1, minWidth: 0 }, isTightLandscape && { paddingHorizontal: 7 }]}><Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ color: "#eaf3ff", fontWeight: "800", fontSize: isTightLandscape ? 11 : 14 }}>{baseCode}</Text></View>
            </View>
            <Ripple onPress={() => setVoiceEnabled((current) => !current)} testID="serve-draw-sound-toggle" accessibilityRole="button" accessibilityLabel={voiceEnabled ? "Tắt âm thanh bốc thăm" : "Bật âm thanh bốc thăm"} style={[s.serveDrawClose, { marginRight: 8, borderColor: voiceEnabled ? "#0dc5f4" : "#31455f" }]} rippleContainerBorderRadius={100}>
              <MaterialIcons name={voiceEnabled ? "volume-up" : "volume-off"} size={23} color={voiceEnabled ? "#12c8f8" : "#eaf3ff"} />
            </Ripple>
            <Ripple
              onPress={() => setMenuOpen(false)}
              style={s.serveDrawClose}
              rippleContainerBorderRadius={100}
            >
              <MaterialIcons name="close" size={25} color="#eaf3ff" />
            </Ripple>
          </View>

          <View style={s.fullModalBody}>
            <ServeDrawPanel
              leftCode={leftSide}
              rightCode={rightSide}
              visible={menuOpen}
              soundEnabled={voiceEnabled}
              leftName={leftSide === "A" ? teamNameA : teamNameB}
              rightName={rightSide === "A" ? teamNameA : teamNameB}
              onApply={(side) => {
                const selectedTeam = side === "left" ? leftSide : rightSide;
                if (selectedTeam !== activeSide) toggleServeSide();
                setMenuOpen(false);
              }}
            />
          </View>
        </SafeAreaView>
        </SafeAreaProvider>
      </AppModal>

      {/* ===== Court assign fullscreen modal ===== */}
      <CourtAssignModalFull
        visible={courtOpen}
        onClose={() => setCourtOpen(false)}
        matchId={match?._id}
        currentCourtId={currentCourtId}
        onLoadCourts={loadAvailableCourts}
        onAssignCourt={({ courtId }) =>
          liveApi.assignCourt({ courtId })
        }
        onUnassignCourt={() =>
          liveApi.unassignCourt()
        }
      />
      <MatchSettingsModal
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        matchId={match?._id}
        matchSnapshot={match}
        onRefresh={refetch}
        onSave={async (payload) => {
          await liveApi.updateSettings({
            ...payload,
            userMatch: isUserMatch,
          });
          setSettingsOpen(false);
        }}
      />
      </View>
      {useDuoUtilityRail ? (
        <View testID="referee-duo-utility-rail" style={{ position: "absolute", right: 0, top: 120, bottom: pageBottomInset, width: insets.right, alignItems: "center", justifyContent: "center" }}>
          {utilityControls}
        </View>
      ) : null}
      {useDuoLeftRail ? (
        <View testID="referee-duo-left-rail" style={{ position: "absolute", left: 0, top: 0, bottom: pageBottomInset, width: insets.left, alignItems: "center" }}>
          <ScrollView contentContainerStyle={{ alignItems: "center", justifyContent: "center", flexGrow: 1, gap: 8, paddingVertical: 8 }} showsVerticalScrollIndicator={false}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quay lại" onPress={handleBack} style={[s.iconBtnSetting, s.iconBtnSettingCompact, { backgroundColor: t.dark ? "#0b2747" : t.chipInfoBg }]}><Ionicons name="chevron-back" size={20} color={t.colors.text} /></TouchableOpacity>
            {!isPreMatch ? <>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Hoàn tác" disabled={undoBusy || !canUndoLive} onPress={onUndo} style={[s.iconBtnSetting, s.iconBtnSettingCompact, { backgroundColor: "#8c5a1a", opacity: undoBusy || !canUndoLive ? 0.5 : 1 }]}>{undoBusy ? <ActivityIndicator size="small" /> : <MaterialIcons name="undo" size={20} color="#fff1bf" />}</TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Đổi bên" onPress={swapSides} style={[s.iconBtnSetting, s.iconBtnSettingCompact, { backgroundColor: t.dark ? "#0b2747" : t.chipInfoBg }]}><MaterialIcons name="swap-horiz" size={20} color={t.colors.text} /></TouchableOpacity>
            </> : null}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Người giao ${activeServerNum}`} disabled={incBusy || undoBusy || isOpeningServeLocked} onPress={toggleServerNum} style={[s.iconBtnSetting, s.iconBtnSettingCompact, { backgroundColor: t.dark ? "#0b2747" : t.chipInfoBg, opacity: incBusy || undoBusy || isOpeningServeLocked ? 0.5 : 1 }]}><Text style={{ color: t.colors.text, fontWeight: "800" }}>{activeServerNum}</Text></TouchableOpacity>
            {isPreMatch && userMatch !== "true" ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={currentCourtId ? "Đổi sân" : "Gán sân"} onPress={() => setCourtOpen(true)} style={[s.iconBtnSetting, s.iconBtnSettingCompact, { backgroundColor: t.dark ? "#0b2747" : t.chipInfoBg }]}><MaterialIcons name="edit-location" size={20} color={t.colors.text} /></TouchableOpacity> : null}
            {utilityControls}
          </ScrollView>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

/* ========== styles ========== */
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#fff" },
  skeletonPageInner: {
    flex: 1,
  },
  skeletonCourtPill: {
    alignSelf: "center",
    marginTop: 6,
    marginBottom: 6,
  },
  skeletonTeamStack: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "space-evenly",
    gap: 12,
  },
  skeletonCenterTop: {
    width: "100%",
    alignItems: "center",
    marginBottom: 8,
  },
  skeletonScoreRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  skeletonClock: {
    position: "absolute",
    left: 12,
    top: "50%",
    transform: [{ translateY: -9 }],
  },
  fullNameText: { fontSize: 16, fontWeight: "800", color: "#0f172a", flexShrink: 1, textAlign: "center" },
  nickText: { fontSize: 14, fontWeight: "800", color: "#0f172a" },
  center: { padding: 16, alignItems: "center", justifyContent: "center" },

  row: { flexDirection: "row", alignItems: "center" },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  rowStart: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
  },
  topHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  topHeaderRowCompact: {
    gap: 6,
  },
  topPrimaryControls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    flexWrap: "wrap",
    gap: 8,
    flex: 1,
    minWidth: 0,
    paddingRight: 4,
  },
  topPrimaryControlsCompact: {
    flex: 1,
    width: undefined,
    gap: 6,
    paddingRight: 0,
  },
  topUtilityControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 0,
  },
  topUtilityControlsCompact: {
    gap: 6,
  },
  topHeaderChip: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: "100%",
  },
  topHeaderChipCompact: {
    paddingVertical: 5,
    paddingHorizontal: 8,
  },
  topActionGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 0,
    flexWrap: "wrap",
  },
  topActionGroupCompact: {
    gap: 4,
  },

  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 6,
  },
  topCard: {
    padding: 10,
    borderRadius: 18,
    borderWidth: 0,
    borderColor: "transparent",
    shadowColor: "transparent",
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  topCardCompact: {
    padding: 6,
  },
  bottomCard: {
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 0,
    borderColor: "transparent",
    shadowColor: "transparent",
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  bottomCardCompact: {
    paddingVertical: 6,
  },

  scoreboardCard: { flex: 1, minHeight: 0, padding: 7, borderRadius: 20, position: "relative" },
  scoreboardCardCompact: { padding: 6 },
  refereeCourtBackground: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderRadius: 18,
  },
  refereeCourtBall: {
    position: "absolute",
    zIndex: 5,
    top: -18,
    left: "50%",
    width: 44,
    height: 44,
    transform: [{ translateX: -22 }],
  },
  scoreboardBody: { flex: 1, justifyContent: "center" },
  scoreboardRow: {
    flexDirection: "row",
    alignItems: "stretch",
    justifyContent: "space-between",
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  scoreboardRowCompact: {
    gap: 6,
  },

  chip: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  iconBtn: {
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: "#f2f0f5",
  },
  iconBtnCompact: {
    width: 34,
    height: 34,
    paddingVertical: 0,
    paddingHorizontal: 0,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtnSetting: {
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: "#f2f0f5",
  },
  iconBtnSettingCompact: {
    width: 36,
    height: 36,
    paddingVertical: 0,
    paddingHorizontal: 0,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },

  btnOutlineSm: {
    borderWidth: 1,
    borderColor: "#e5e7eb",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#fff",
  },
  btnOutlineSmText: { color: "#111827", fontWeight: "700" },
  topSecondaryBtnCompact: {
    minWidth: 36,
    height: 36,
    paddingVertical: 0,
    paddingHorizontal: 8,
    borderRadius: 18,
    gap: 4,
    justifyContent: "center",
  },
  topSecondaryBtnTextCompact: {
    fontSize: 12,
  },

  btnSwapSm: {
    backgroundColor: "#e0f2fe",
    borderWidth: 1,
    borderColor: "#bae6fd",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  btnSwapSmText: { color: "#0f172a", fontWeight: "700" },

  btnDangerSm: {
    backgroundColor: "#ef4444",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  btnDangerSmText: { color: "#fff", fontWeight: "800" },

  btnSuccessSm: {
    backgroundColor: "#10b981",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  btnSuccessSmText: { color: "#fff", fontWeight: "800" },

  centerCol: {
    flex: 1,
    minWidth: 0,
    borderWidth: 2,
    borderColor: "#e5e7eb",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    position: "relative",
  },
  centerColCompact: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    gap: 0,
  },
  centerColAiry: {
    justifyContent: "space-evenly",
    paddingVertical: 18,
  },
  centerColAiryWide: {
    paddingVertical: 24,
    gap: 6,
  },
  refereeScoreEyebrow: { fontSize: 12, fontWeight: "800", letterSpacing: 1 },
  refereeCenterScore: { fontSize: 96, fontWeight: "900", letterSpacing: 1, textAlign: "center", lineHeight: 106 },
  refereeCenterScoreCompact: { fontSize: 74, lineHeight: 82 },
  refereeCenterScorePreStartCompact: { fontSize: 74, lineHeight: 82 },
  refereeCenterTop: { alignItems: "center", gap: 2, marginTop: 11 },
  refereeServeChip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: 999,
    minWidth: 112,
    paddingHorizontal: 12,
    paddingVertical: 3,
  },
  refereeServeChipText: { color: "#d7e9ff", fontWeight: "800", fontSize: 12 },
  refereeCallout: { fontSize: 11, fontWeight: "700", textAlign: "center" },
  refereeGameChip: { borderWidth: 1, borderRadius: 999, minWidth: 120, paddingHorizontal: 12, paddingVertical: 3, alignItems: "center" },
  refereeGameChipText: { color: "#fff", fontWeight: "900", fontSize: 14 },
  refereeResultGrid: { width: "100%", flexDirection: "row", alignItems: "stretch", borderTopWidth: 1, borderTopColor: "#0b679c", paddingTop: 6, marginTop: 2 },
  refereeResultTeam: { flex: 1, alignItems: "center", gap: 0 },
  refereeResultDivider: { width: 1, backgroundColor: "#0b679c", marginVertical: 3 },
  refereeResultNumber: { fontSize: 22, fontWeight: "900", lineHeight: 24 },
  refereeResultLabel: { fontSize: 10, color: "#bcd6ef", fontWeight: "700", lineHeight: 13 },
  refereeSummaryRow: { marginTop: 2 },
  refereeSummaryNumber: { fontSize: 18 },
  refereeSummaryLabel: { fontSize: 10 },
  preStartCenter: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 12,
  },
  preStartCenterCompact: {
    gap: 8,
    paddingVertical: 8,
  },
  preStartLabel: {
    fontSize: 13,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  preStartLabelCompact: {
    fontSize: 13,
    letterSpacing: 0.6,
  },
  refereePreStartPill: {
    minWidth: 150,
    textAlign: "center",
    borderWidth: 1,
    borderColor: "#125688",
    borderRadius: 999,
    backgroundColor: "#082f52",
    paddingVertical: 5,
    paddingHorizontal: 12,
  },
  preStartServeBtn: {
    width: "95%",
    minWidth: 124,
    minHeight: 52,
    borderRadius: 999,
    borderWidth: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
  },
  preStartServeBtnCompact: {
    minWidth: 104,
    minHeight: 48,
    gap: 6,
    paddingHorizontal: 10,
  },
  preStartServeBtnText: {
    fontSize: 15,
    fontWeight: "800",
  },
  preStartServeBtnTextCompact: {
    fontSize: 14,
  },
  preStartHint: {
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
  },
  preStartHintCompact: {
    fontSize: 11,
  },
  callout: {
    fontSize: 30,
    fontWeight: "800",
    color: "#0f172a",
    letterSpacing: 2,
    marginBottom: 8,
  },
  calloutCompact: {
    fontSize: 22,
    letterSpacing: 1,
    marginBottom: 4,
  },
  calloutUltraCompact: {
    fontSize: 18,
    marginBottom: 2,
  },
  scoreNow: { fontSize: 30, fontWeight: "800", color: "#0f172a" },
  scoreNowCompact: { fontSize: 24 },
  scoreNowUltraCompact: { fontSize: 20 },
  scoreNowText: { color: "#16a34a" },
  setWin: { fontSize: 30, fontWeight: "800", color: "#111827" },
  setWinCompact: { fontSize: 24 },
  setWinUltraCompact: { fontSize: 20 },
  centerScoreRow: {
    width: "100%",
    marginTop: 6,
  },
  centerScoreRowCompact: {
    marginTop: 2,
  },
  centerMatchRow: {
    marginTop: 4,
  },
  centerScoreLabel: {
    fontSize: 16,
    fontWeight: "700",
    opacity: 0.8,
    textTransform: "uppercase",
  },
  centerScoreLabelCompact: {
    fontSize: 13,
  },
  centerScoreLabelUltraCompact: {
    fontSize: 11,
  },
  centerMatchLabel: {
    opacity: 0.65,
    fontSize: 16,
    fontWeight: "700",
  },

  teamBox: {
    flex: 1,
    borderWidth: 2,
    borderColor: "#e5e7eb",
    borderRadius: 12,
    padding: 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  teamBoxCompact: { padding: 8, gap: 4 },
  teamBoxAiry: {
    paddingVertical: 18,
  },
  teamBoxAiryWide: {
    paddingVertical: 24,
  },
  refereeTeamBox: { justifyContent: "space-between", minWidth: 0, borderRadius: 20 },
  refereeTeamSide: { fontSize: 12, fontWeight: "900", letterSpacing: 1, marginTop: 3 },
  refereeTeamStack: { flex: 1, justifyContent: "space-evenly", gap: 3, minHeight: 0 },
  refereePlayerBadge: { width: "100%", borderRadius: 14, paddingHorizontal: 8, alignItems: "center" },
  refereeServeIconBadge: { right: -15, width: 33, height: 33, borderRadius: 17, transform: [{ translateY: -16 }], shadowColor: "#0dc5f4", shadowOpacity: 0.7, shadowRadius: 8 },
  refereeSwapPlayers: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 4,
    minHeight: 31,
  },
  refereeBreakRow: { flexDirection: "row", alignItems: "center", gap: 6, width: "100%" },
  refereeBreakRowCompact: { gap: 4 },
  refereeBreakButton: {
    flex: 1,
    minWidth: 0,
    minHeight: 59,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    overflow: "hidden",
  },
  refereeBreakText: { fontSize: 13, fontWeight: "900", color: "#fff" },
  refereeBreakCount: { fontSize: 18, fontWeight: "900", color: "#fff", lineHeight: 21 },
  refereeBreakPreStartText: { color: "#becbdb" },
  teamStack: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    width: "100%",
  },
  teamStackCompact: {
    gap: 6,
  },
  teamStackAiry: {
    flex: 1,
    justifyContent: "space-between",
    paddingVertical: 6,
  },
  teamStackAiryWide: {
    paddingVertical: 12,
  },
  teamTitle: { fontWeight: "900", color: "#0f172a", marginBottom: 2 },
  teamBoxActive: { backgroundColor: "#e0f2fe", borderColor: "#7dd3fc" },

  badgeName: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e5e7eb", maxWidth: "100%",
  },
  badgeNameCompact: { paddingVertical: 3, paddingHorizontal: 6 },
  nickTextCompact: { fontSize: 12 },

  clockText: { fontWeight: "900", color: "#0f172a" },
  refereeClockPill: {
    minHeight: 40,
    minWidth: 128,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#194a73",
    backgroundColor: "#06162c",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  refereeClockAbsolute: {
    position: "absolute",
    left: 8,
    top: "50%",
    transform: [{ translateY: -20 }],
  },
  refereeBottomAction: { minHeight: 46, borderRadius: 11, overflow: "hidden", borderWidth: 1.5 },
  refereeBottomActionText: { fontSize: 15, fontWeight: "900" },
  refereeBottomBar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, minHeight: 48, paddingVertical: 0 },
  refereeActionGroup: { flex: 1, minWidth: 280, width: undefined, flexWrap: "nowrap", gap: 6, marginLeft: 0 },
  refereeFluidAction: { flex: 1, minWidth: 0, justifyContent: "center", paddingHorizontal: 6 },
  refereeFooterCta: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", flexShrink: 0 },
  refereeBreakOverlay: { position: "relative", flex: 1, width: undefined, height: undefined, minHeight: 48, gap: 10 },
  refereePreStartActions: { flex: 1, gap: 8, marginLeft: 12 },
  refereePreStartPrimary: { flex: 2, minHeight: 48, justifyContent: "center", overflow: "hidden" },
  refereePreStartSecondary: { flex: 1, minHeight: 48, justifyContent: "center" },
  bigActionBtn: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  bigActionBtnCompact: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    gap: 4,
  },
  bigActionBtnActive: { backgroundColor: "#1d4ed8", borderColor: "#1e40af" },
  bigActionText: { fontWeight: "800", color: "#0f172a", flexShrink: 1 },
  bigActionTextCompact: { fontSize: 12 },
  bigActionTextActive: { color: "#fff", fontWeight: "800" },

  toggleBtn: {
    backgroundColor: "#d97706",
    borderWidth: 1,
    borderColor: "#b45309",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  toggleBtnCompact: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    gap: 4,
  },
  toggleText: { fontWeight: "800", color: "#fff" },

  h6: { fontSize: 16, fontWeight: "800", color: "#0f172a" },
  alertError: {
    backgroundColor: "#fee2e2",
    borderColor: "#fecaca",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  alertText: { color: "#111827" },

  bottomBar: {
    position: "relative",
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
  },
  bottomBarCompact: {
    minHeight: 52,
    paddingVertical: 4,
    gap: 0,
  },
  clockAbsolute: {
    position: "absolute",
    left: 12,
    top: "50%",
    transform: [{ translateY: -10 }],
  },
  clockInline: {
    position: "absolute",
    left: 12,
    top: "50%",
    transform: [{ translateY: -10 }],
    alignSelf: "auto",
  },
  bottomActions: { gap: 8, alignItems: "center", justifyContent: "center" },
  bottomActionsCompact: {
    width: "100%",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 6,
  },

  matchCodeText: { fontSize: 18, fontWeight: "700", color: "#0f172a", flexShrink: 1 },
  matchCodeTextCompact: { fontSize: 15 },

  fullModalWrap: { flex: 1, backgroundColor: "#fff" },
  fullModalBody: { flex: 1 },
  serveDrawHeader: { minHeight: 60, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  serveDrawHeaderTitle: { flexDirection: "row", alignItems: "center", gap: 12, flexShrink: 1 },
  serveDrawHeaderIcon: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, borderColor: "#0d4772", backgroundColor: "#082846", alignItems: "center", justifyContent: "center" },
  serveDrawHeaderText: { fontSize: 21, fontWeight: "900", color: "#f0f5ff" },
  serveDrawMatchCode: { minHeight: 35, paddingHorizontal: 12, borderWidth: 1, borderColor: "#0d4772", borderRadius: 8, backgroundColor: "#08213d", alignItems: "center", justifyContent: "center" },
  serveDrawClose: { width: 39, height: 39, borderRadius: 20, borderWidth: 1, borderColor: "#31455f", backgroundColor: "#12263f", alignItems: "center", justifyContent: "center" },
  serveDrawWrap: { flex: 1, paddingHorizontal: 12, paddingBottom: 8, gap: 4 },
  serveDrawBody: { flex: 1, flexDirection: "row", gap: 7, minHeight: 0, borderWidth: 1, borderColor: "#144670", borderRadius: 17, padding: 7, backgroundColor: "#041a33" },
  serveDrawModes: { width: "32%", gap: 8, borderWidth: 2, borderColor: "#10416a", borderRadius: 13, padding: 8, backgroundColor: "#061e39" },
  serveDrawMode: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1.5, borderColor: "#314960", borderRadius: 13, paddingHorizontal: 10, minHeight: 0, backgroundColor: "#0d223d" },
  serveDrawModeSelected: { borderWidth: 2, borderColor: "#0dc5f4", backgroundColor: "#06304e" },
  serveDrawModeIcon: { width: 45, alignItems: "center", justifyContent: "center" },
  serveDrawStage: { flex: 1, borderWidth: 2, borderColor: "#10416a", borderRadius: 13, padding: 11, justifyContent: "space-between", minWidth: 0 },
  serveDrawTeams: { flex: 1, width: "100%", flexDirection: "row", alignItems: "center", gap: 8, minHeight: 0 },
  serveDrawTeam: { flex: 1, alignItems: "center", gap: 3, minWidth: 0 },
  serveDrawTeamCaption: { color: "#9db0c8", fontSize: 12 },
  serveDrawTeamName: { fontWeight: "900", fontSize: 14, textAlign: "center" },
  serveDrawChoice: { width: "100%", maxWidth: 164, height: 55, marginTop: 10, borderWidth: 1, borderRadius: 13, alignItems: "center", justifyContent: "center", gap: 5 },
  serveDrawChoiceText: { color: "#f0f5ff", fontSize: 19, fontWeight: "900" },
  serveDrawChoiceLine: { width: "67%", height: 4, borderRadius: 3 },
  serveDrawToken: { width: 122, height: 122, alignItems: "center", justifyContent: "center" },
  serveDrawShuffleCard: { position: "absolute", top: "11%", width: "54%", height: "78%", borderRadius: 9, borderWidth: 1.5, overflow: "hidden", shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 5, shadowOffset: { width: 2, height: 4 } },
  serveDrawResult: { width: "100%", minHeight: 72, borderWidth: 1, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#061a33" },
  serveDrawFooter: { minHeight: 61, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, borderRadius: 15, backgroundColor: "#061e39" },
  serveDrawFooterNote: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  serveDrawFooterButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 11, borderWidth: 1, minHeight: 49, paddingHorizontal: 16 },
  serveDrawRetry: { borderColor: "#17618d", backgroundColor: "#09213c" },
  serveDrawApply: { borderColor: "#0dc5f4", backgroundColor: "#0dc5f4" },
  fullModalText: { fontSize: 20, fontWeight: "800", color: "#0f172a" },

  btnPrimary: {
    backgroundColor: "#0a84ff",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  btnPrimaryText: { color: "#fff", fontWeight: "700" },
  btnOutline: {
    borderWidth: 1,
    borderColor: "#e5e7eb",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#fff",
  },
  btnOutlineText: { color: "#111827", fontWeight: "700" },
  btnDisabled: { opacity: 0.5 },

  // Win target tuner
  winRowAbsolute: {
    position: "absolute",
    top: 6,
    left: 8,
    right: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    zIndex: 10,
    height: 40,
  },
  winRowInlineCompact: {
    position: "relative",
    top: undefined,
    left: undefined,
    right: undefined,
    height: 26,
    marginBottom: 6,
  },

  winCenterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  winDigitBubble: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#fbbf24",
    borderWidth: 1,
    borderColor: "#f59e0b",
    alignItems: "center",
    justifyContent: "center",
  },
  winDigitBubbleCompact: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  winDigitText: { fontSize: 12, fontWeight: "800", color: "#111827" },
  winDigitTextCompact: { fontSize: 10 },
  winAdjustBubble: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  winAdjustBubbleCompact: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  winAdjustPlus: { backgroundColor: "#ef4444", borderColor: "#dc2626" },
  winAdjustMinus: { backgroundColor: "#dc2626", borderColor: "#b91c1c" },
  timeoutScrollBtn: {
    justifyContent: "center",
    alignItems: "center",
    width: 24,
    height: 24,
    zIndex: 20,
  },
  timeoutScrollBtnCompact: {
    width: 18,
    height: 18,
  },

  // Serve icon absolute
  serveIconBadge: {
    position: "absolute",
    right: 4,
    top: "50%",
    transform: [{ translateY: -13 }],
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#0284c7",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#7dd3fc",
    zIndex: 3,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },

  // undo (amber)
  btnUndoSm: {
    backgroundColor: "#fef3c7",
    borderWidth: 1,
    borderColor: "#fde68a",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  btnUndoSmCompact: {
    minWidth: 36,
    height: 36,
    paddingVertical: 0,
    paddingHorizontal: 8,
    borderRadius: 18,
    gap: 4,
    justifyContent: "center",
  },
  btnUndoSmText: { color: "#92400e", fontWeight: "700", flexShrink: 1 },
  btnUndoSmTextCompact: { fontSize: 12 },

  // prompt
  promptMask: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  promptCard: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  promptTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 8,
  },
  promptText: { fontSize: 14, color: "#111827", marginBottom: 12 },
  promptRow: { flexDirection: "row", gap: 8 },
  topBar: { height: 10, borderRadius: 8 },
  coinPanel: {
    flex: 1,
    minHeight: 110,
    borderWidth: 2,
    borderRadius: 12,
    padding: 12,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  coinTitle: { fontSize: 18, fontWeight: "900" },
  btnCourtNameSm: {
    borderWidth: 1,
    borderColor: "#e5e7eb",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    maxWidth: 180,
  },
  btnCourtNameSmCompact: {
    maxWidth: 140,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  btnCourtNameSmText: {
    fontWeight: "700",
    fontSize: 14,
  },
  btnCourtNameSmTextCompact: {
    fontSize: 12,
  },
  btnDraw: {
    minHeight: 36,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    // nhẹ nhàng nổi khối
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 1,
  },
  btnDrawText: { fontWeight: "800" },
  bottomRightActions: {
    position: "absolute",
    right: 12,
    top: "50%",
    transform: [{ translateY: -18 }],
    flexDirection: "row", // 👈 thêm dòng này để xếp ngang (row)
    alignItems: "center", // 👈 canh giữa theo trục dọc
    gap: 8, // 👈 (optional) khoảng cách giữa 2 nút
  },
  bottomRightActionsCompact: {
    position: "relative",
    right: undefined,
    top: undefined,
    transform: [],
    width: "100%",
    justifyContent: "center",
    flexWrap: "wrap",
    alignSelf: "stretch",
    gap: 6,
  },
  breakOverlay: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    width: "100%",
    height: "100%",
    // Nền trắng mờ che lên các nút bên dưới
    backgroundColor: "rgba(255,255,255,0.95)",
    position: "absolute",
    zIndex: 10,
    borderRadius: 12,
  },
  breakTitle: { fontSize: 14, fontWeight: "700", color: "#6b7280" },
  breakTimer: {
    fontSize: 28,
    fontWeight: "900",
    color: "#ef4444",
    fontVariant: ["tabular-nums"],
  },
  btnContinue: {
    backgroundColor: "#10b981",
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    shadowColor: "#10b981",
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  btnContinueText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  winPairRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4, // Giảm khoảng cách giữa các bubble lặp lại
    flexWrap: "wrap", // Rất quan trọng nếu số lượng bubble lớn
  },
  // 👇 THÊM STYLE NÀY VÀO CUỐI LIST 👇
  bubbleUsed: {
    backgroundColor: "#e2e8f0", // Màu nền xám
    borderColor: "#cbd5e1", // Viền xám
    borderWidth: 1,
  },
});
