// Sơ đồ dạng DANH SÁCH (điện thoại): chọn vòng → danh sách trận đánh số, nền theo trạng thái
// (xanh lục đã đấu / cam đang đấu / vàng sẵn sàng / xám chưa diễn ra), đủ avatar VĐV như thẻ sơ đồ,
// mỗi trận có Video · Diễn biến · Chia sẻ. Dùng cho sơ đồ gộp Playoff + Knockout, Knockout, Playoff.
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Share, StyleSheet, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { Text } from "@/components/ui/i18nText";
import {
  PlayerAvatar,
  courtNameOf,
  hasVideoOf,
  matchCodeOf,
  readTeam,
  rgba,
  scoreForSide,
  statusMetaOf,
  timeShort,
  type ResolveSideLabel,
} from "@/components/bracket/ModernBracketShared";

export type BracketListRound = {
  key: string;
  title: string;
  accent: string;
  seeds: any[];
  baseRoundStart?: number;
  championMatchId?: string | null;
};

type Props = {
  rounds: BracketListRound[];
  resolveSideLabel?: ResolveSideLabel;
  onOpenMatch?: (m: any) => void;
  onOpenVideo?: (m: any) => void;
  getVideoUrl?: (m: any) => string | null | undefined;
  isDark: boolean;
  shareUrl?: string;
};

const SITE = "https://pickletour.vn";

// Trận có thật (bỏ ô trống / trận Miễn đấu tự xong) — dùng cho bộ đếm "x/y trận xong".
const isByeSide = (seed: any) => seed?.type === "bye" || /\bBYE\b/i.test(String(seed?.label || ""));
const isPlayableSeed = (s: any) =>
  !!s?.__match && !s.__symmetricSpacer && !s.__match.__syntheticByeAdvance &&
  !isByeSide(s.__match.seedA) && !isByeSide(s.__match.seedB);

/** Nút chuyển Danh sách ↔ Sơ đồ (đặt ở đầu thẻ sơ đồ). */
export function BracketViewModeSwitch({ mode, onChange, isDark }: {
  mode: "list" | "tree";
  onChange: (mode: "list" | "tree") => void;
  isDark: boolean;
}) {
  const items: { key: "list" | "tree"; label: string; icon: any }[] = [
    { key: "list", label: "Danh sách", icon: "view-agenda" },
    { key: "tree", label: "Sơ đồ", icon: "account-tree" },
  ];
  const border = isDark ? "rgba(148,163,184,0.35)" : "#cbd5e1";
  return (
    <View style={S.switchRow}>
      {items.map((it) => {
        const on = it.key === mode;
        return (
          <Pressable
            key={it.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(it.key)}
            style={[
              S.switchBtn,
              on
                ? { backgroundColor: "#1d4ed8", borderColor: "#1d4ed8" }
                : { backgroundColor: "transparent", borderColor: border },
            ]}
          >
            <MaterialIcons name={it.icon} size={18} color={on ? "#fff" : isDark ? "#cbd5e1" : "#334155"} />
            <Text style={{ color: on ? "#fff" : isDark ? "#e2e8f0" : "#1e293b", fontWeight: "700", fontSize: 14 }}>
              {it.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function listTone(statusKey: string, isBye: boolean, isDark: boolean) {
  if (isBye) return { bg: isDark ? "rgba(148,163,184,0.08)" : "#f8fafc", border: isDark ? "rgba(148,163,184,0.25)" : "#e2e8f0" };
  switch (statusKey) {
    case "finished":
      return { bg: isDark ? "rgba(34,197,94,0.13)" : "#e3f4e6", border: isDark ? "rgba(34,197,94,0.45)" : "#9fd7aa" };
    case "live":
      return { bg: isDark ? "rgba(249,115,22,0.16)" : "#ffedd5", border: isDark ? "rgba(249,115,22,0.6)" : "#fdba74" };
    case "ready":
      return { bg: isDark ? "rgba(234,179,8,0.14)" : "#fdf6d3", border: isDark ? "rgba(234,179,8,0.5)" : "#f1dc7a" };
    default:
      return { bg: isDark ? "#0d1d31" : "#ffffff", border: isDark ? "rgba(148,163,184,0.3)" : "#e2e8f0" };
  }
}

function TeamLine({ team, score, isWinner, isDark }: {
  team: ReturnType<typeof readTeam>;
  score: string | number;
  isWinner: boolean;
  isDark: boolean;
}) {
  const fg = isDark ? "#eaf3ff" : "#0f172a";
  const muted = isDark ? "#a7bdd5" : "#52647b";
  const win = isDark ? "#86efac" : "#15803d";
  const { name, reference, roster } = team;
  return (
    <View style={S.teamLine}>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        {reference ? (
          <View>
            <Text style={{ color: reference.kind === "loser-ref" ? (isDark ? "#ffc56e" : "#92400e") : muted, fontSize: 14, fontWeight: "800" }}>
              {reference.text}
            </Text>
            {/-T\d/i.test(reference.text) && reference.tooltip ? (
              <Text style={{ color: muted, fontSize: 12 }}>{reference.tooltip}</Text>
            ) : null}
          </View>
        ) : (
          (roster.length ? roster : [{ name }]).map((p, i) => (
            <View key={i} style={S.player}>
              <PlayerAvatar player={p} size={26} />
              <Text
                numberOfLines={1}
                style={{ flex: 1, color: isWinner ? win : fg, fontSize: 15, fontWeight: isWinner ? "800" : "600" }}
              >
                {p.name}
              </Text>
            </View>
          ))
        )}
      </View>
      <Text
        style={{
          minWidth: 30,
          textAlign: "right",
          color: isWinner ? win : fg,
          fontSize: 18,
          fontWeight: isWinner ? "900" : "700",
          fontVariant: ["tabular-nums"],
        }}
      >
        {score !== "" && score != null ? String(score) : "–"}
      </Text>
    </View>
  );
}

function MatchListCard({ seed, index, round, props }: {
  seed: any;
  index: number;
  round: BracketListRound;
  props: Props;
}) {
  const { isDark, resolveSideLabel, onOpenMatch, onOpenVideo, getVideoUrl, shareUrl } = props;
  const m = seed?.__match || null;
  const teamA = readTeam(seed, "A", resolveSideLabel);
  const teamB = readTeam(seed, "B", resolveSideLabel);
  const isBye = teamA.reference?.kind === "bye" || teamB.reference?.kind === "bye";
  const status = String(m?.status || "").toLowerCase();
  const finished = status === "finished";
  const winA = !isBye && finished && m?.winner === "A";
  const winB = !isBye && finished && m?.winner === "B";
  const meta = statusMetaOf(m, isDark);
  const tone = listTone(meta.key, isBye, isDark);
  const code =
    m?.displayCode ||
    m?.code ||
    matchCodeOf(m || { round: seed.__round, order: seed.__order }, round.baseRoundStart || 1);
  const time = timeShort(m?.scheduledAt || m?.startedAt || m?.assignedAt);
  const court = courtNameOf(m);
  const detail = [time, court ? (/^sân/i.test(court) ? court : `Sân: ${court}`) : ""].filter(Boolean).join("; ");
  const clickable = !!m && !m.__syntheticByeAdvance;
  const videoUrl = m ? (getVideoUrl ? getVideoUrl(m) : hasVideoOf(m) ? "1" : "") : "";
  const isChampion =
    !!m && !!round.championMatchId && String(m._id) === String(round.championMatchId) && (winA || winB);
  const muted = isDark ? "#a7bdd5" : "#52647b";
  const fg = isDark ? "#eaf3ff" : "#0f172a";
  const statusLabel = isBye ? "Miễn đấu" : meta.label;

  const share = async () => {
    const a = teamA.roster.length ? teamA.roster.map((p) => p.name).join(" / ") : teamA.reference?.text || teamA.name;
    const b = teamB.roster.length ? teamB.roster.map((p) => p.name).join(" / ") : teamB.reference?.text || teamB.name;
    const score = finished || status === "live" ? ` (${scoreForSide(m, "A")} - ${scoreForSide(m, "B")})` : "";
    const lines = [`${code}${detail ? ` · ${detail}` : ""}`, `${a} vs ${b}${score}`, shareUrl || SITE];
    try {
      await Share.share({ message: lines.join("\n") });
    } catch {
      /* người dùng đóng hộp chia sẻ */
    }
  };

  return (
    <View style={[S.itemRow, isBye && { opacity: 0.72 }]}>
      <View style={[S.indexBubble, { borderColor: round.accent }]}>
        <Text style={{ color: isDark ? "#e2e8f0" : "#1e3a8a", fontWeight: "800", fontSize: 13 }}>{index}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Pressable
          accessibilityRole={clickable ? "button" : undefined}
          onPress={clickable ? () => onOpenMatch?.(m) : undefined}
          style={({ pressed }) => [
            S.card,
            {
              backgroundColor: tone.bg,
              borderColor: isChampion ? "#f59e0b" : tone.border,
              borderLeftColor: round.accent,
              opacity: pressed && clickable ? 0.85 : 1,
            },
          ]}
        >
          <View style={S.cardHead}>
            <Text numberOfLines={1} style={{ flex: 1, color: fg, fontWeight: "800", fontSize: 14 }}>
              {isChampion ? "🏆 " : ""}
              {code}
              {detail ? <Text style={{ color: muted, fontWeight: "600" }}>{`  (${detail})`}</Text> : null}
            </Text>
            <View style={[S.statusPill, { backgroundColor: meta.bg, borderColor: meta.border }]}>
              {status === "live" ? <View style={S.liveDot} /> : null}
              <Text style={{ color: isBye ? muted : meta.fg, fontWeight: "800", fontSize: 12 }}>{statusLabel}</Text>
            </View>
          </View>
          <TeamLine team={teamA} score={m ? scoreForSide(m, "A") : ""} isWinner={winA} isDark={isDark} />
          <View style={[S.divider, { backgroundColor: rgba(round.accent, 0.25) }]} />
          <TeamLine team={teamB} score={m ? scoreForSide(m, "B") : ""} isWinner={winB} isDark={isDark} />
        </Pressable>
        {clickable && !isBye ? (
          <View style={S.actions}>
            {videoUrl ? (
              <Pressable hitSlop={6} onPress={() => onOpenVideo?.(m)} style={S.action}>
                <MaterialIcons name="play-circle-filled" size={20} color="#ef4444" />
                <Text style={{ color: "#ef4444", fontWeight: "700", fontSize: 13 }}>Video</Text>
              </Pressable>
            ) : null}
            <Pressable hitSlop={6} onPress={() => onOpenMatch?.(m)} style={S.action}>
              <MaterialIcons name="sports-score" size={19} color={fg} />
              <Text style={{ color: fg, fontWeight: "700", fontSize: 13 }}>Diễn biến</Text>
            </Pressable>
            <Pressable hitSlop={6} onPress={share} style={S.action}>
              <MaterialIcons name="share" size={18} color={fg} />
              <Text style={{ color: fg, fontWeight: "700", fontSize: 13 }}>Chia sẻ</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

export default function BracketMatchListRN(props: Props) {
  const { rounds, isDark } = props;
  // Chưa bấm chọn vòng → tự mở vòng đầu tiên còn trận chưa xong (tính lại khi dữ liệu tải xong / cập nhật).
  const [selected, setSelected] = useState<number | null>(null);
  const autoIndex = useMemo(() => {
    const i = rounds.findIndex((r: any) =>
      (r.seeds || []).some((s: any) => isPlayableSeed(s) && String(s.__match.status || "").toLowerCase() !== "finished"),
    );
    return i > 0 ? i : 0;
  }, [rounds]);
  const index = Math.min(selected ?? autoIndex, Math.max(0, rounds.length - 1));
  const round = rounds[index];
  const seeds = useMemo(() => (round?.seeds || []).filter((s) => s && !s.__symmetricSpacer), [round]);
  if (!rounds.length || !round) return null;
  const muted = isDark ? "#a7bdd5" : "#52647b";

  return (
    <View style={{ gap: 10 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
        {rounds.map((r, i) => {
          const on = i === index;
          const real = (r.seeds || []).filter(isPlayableSeed);
          const done = real.filter((s) => String(s.__match.status || "").toLowerCase() === "finished").length;
          return (
            <Pressable
              key={r.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => setSelected(i)}
              style={[
                S.roundTab,
                {
                  borderColor: rgba(r.accent, on ? 0.85 : 0.3),
                  backgroundColor: on ? rgba(r.accent, isDark ? 0.24 : 0.14) : "transparent",
                },
              ]}
            >
              <Text style={{ color: on ? (isDark ? "#f1f5f9" : "#0f172a") : muted, fontWeight: on ? "800" : "700", fontSize: 13 }}>
                {r.title}
              </Text>
              {real.length ? (
                <Text style={{ color: muted, fontSize: 11, marginTop: 1 }}>{`${done}/${real.length} trận xong`}</Text>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
      <Text style={{ color: muted, fontSize: 12 }}>
        W · Đội thắng    L · Đội thua    BYE · Miễn đấu — chạm vào trận để xem chi tiết
      </Text>
      {seeds.length ? (
        seeds.map((seed, i) => (
          <MatchListCard
            key={seed.id || seed.__match?._id || `${round.key}-${i}`}
            seed={{ __round: index + 1, __order: i, ...seed }}
            index={i + 1}
            round={round}
            props={props}
          />
        ))
      ) : (
        <Text style={{ color: muted, textAlign: "center", paddingVertical: 16 }}>Vòng này chưa có trận.</Text>
      )}
    </View>
  );
}

const S = StyleSheet.create({
  switchRow: { flexDirection: "row", gap: 10, marginBottom: 12 },
  switchBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  roundTab: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
  itemRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  indexBubble: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 14,
  },
  card: { borderWidth: 1, borderLeftWidth: 4, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, gap: 6 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#f97316" },
  teamLine: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 2 },
  player: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 26 },
  divider: { height: StyleSheet.hairlineWidth },
  actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 18, paddingTop: 7, paddingBottom: 4 },
  action: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 32 },
});
