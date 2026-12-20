// Sơ đồ dạng DANH SÁCH (theo mẫu docs/mockups/bracket-list/styleC-fresh-light.png, có bản sáng + tối):
// tab vòng 2 dòng → thẻ trận bo tròn, nền theo trạng thái (xanh nhạt đã đấu / cam nhạt đang đấu),
// đủ avatar VĐV, tỉ số lớn, chân thẻ Video | Diễn biến | Chia sẻ.
// Dùng cho sơ đồ gộp Playoff + Knockout, Knockout, Playoff. Bản web: frontend/.../BracketMatchList.jsx
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Share, StyleSheet, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { Text } from "@/components/ui/i18nText";
import MarqueeText from "@/components/ui/MarqueeText";
import {
  PlayerAvatar,
  courtNameOf,
  hasVideoOf,
  matchCodeOf,
  readTeam,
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

// Bảng màu theo mẫu C — bản sáng và bản tối cùng bố cục.
const PALETTE = {
  light: {
    card: "#FFFFFF",
    border: "#E3E8EF",
    text: "#0F172A",
    sub: "#64748B",
    divider: "#EDF1F6",
    blue: "#1466F2",
    segBg: "#FFFFFF",
    tabBg: "#FFFFFF",
    win: "#3E9B13",
    winRing: "#A3D95B",
    doneBg: "#F4FBEC",
    doneBorder: "#CFE9B4",
    doneFg: "#3E8E12",
    live: "#F97316",
    liveBg: "#FFF6EE",
    liveBorder: "#F9D2B0",
    plannedFg: "#64748B",
    shadow: 0.07,
  },
  dark: {
    card: "#0F1E33",
    border: "rgba(148,163,184,0.22)",
    text: "#EAF2FF",
    sub: "#94A3B8",
    divider: "rgba(148,163,184,0.16)",
    blue: "#3B82F6",
    segBg: "#0F1E33",
    tabBg: "#0F1E33",
    win: "#A3E635",
    winRing: "#84CC16",
    doneBg: "#122A22",
    doneBorder: "rgba(132,204,22,0.38)",
    doneFg: "#A3E635",
    live: "#FB923C",
    liveBg: "#2A1D17",
    liveBorder: "rgba(249,115,22,0.5)",
    plannedFg: "#94A3B8",
    shadow: 0,
  },
};
type Pal = typeof PALETTE.light;

// Trận có thật (bỏ ô trống / trận Miễn đấu tự xong) — dùng cho bộ đếm "x/y trận xong".
const isByeSide = (seed: any) => seed?.type === "bye" || /\bBYE\b/i.test(String(seed?.label || ""));
const isPlayableSeed = (s: any) =>
  !!s?.__match && !s.__symmetricSpacer && !s.__match.__syntheticByeAdvance &&
  !isByeSide(s.__match.seedA) && !isByeSide(s.__match.seedB);

/** Nút chuyển Danh sách ↔ Sơ đồ (thanh chia đôi, ô chọn nền xanh). */
export function BracketViewModeSwitch({ mode, onChange, isDark }: {
  mode: "list" | "tree";
  onChange: (mode: "list" | "tree") => void;
  isDark: boolean;
}) {
  const P = isDark ? PALETTE.dark : PALETTE.light;
  const items: { key: "list" | "tree"; label: string }[] = [
    { key: "list", label: "Danh sách" },
    { key: "tree", label: "Sơ đồ" },
  ];
  return (
    <View style={[S.seg, { backgroundColor: P.segBg, borderColor: P.border }]}>
      {items.map((it) => {
        const on = it.key === mode;
        return (
          <Pressable
            key={it.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(it.key)}
            style={[S.segBtn, on && { backgroundColor: "#1466F2" }]}
          >
            <Text style={{ color: on ? "#fff" : P.text, fontWeight: on ? "700" : "600", fontSize: 15 }}>{it.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Team({ team, score, isWinner, lead, P }: {
  team: ReturnType<typeof readTeam>;
  score: string | number;
  isWinner: boolean;
  lead: boolean; // đang đấu và dẫn điểm
  P: Pal;
}) {
  const { name, reference, roster } = team;
  const scoreColor = isWinner ? P.win : lead ? P.live : P.text;
  const ring = isWinner ? P.winRing : lead ? P.live : P.border;
  const players = roster.length ? roster : [{ name }];
  return (
    <View style={S.team}>
      {reference ? (
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: reference.kind === "loser-ref" ? P.live : P.text, fontSize: 15, fontWeight: "700" }}>
            {reference.text}
          </Text>
          {/-T\d/i.test(reference.text) && reference.tooltip ? (
            <Text style={{ color: P.sub, fontSize: 13, marginTop: 2 }}>{reference.tooltip}</Text>
          ) : null}
        </View>
      ) : (
        <>
          <View style={S.avatars}>
            {players.slice(0, 2).map((p, i) => (
              <PlayerAvatar key={i} player={p} size={36} borderColor={ring} />
            ))}
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            {players.map((p, i) => (
              <MarqueeText key={i} style={{ color: P.text, fontSize: 15, fontWeight: isWinner ? "700" : "500" }}>
                {p.name}
              </MarqueeText>
            ))}
          </View>
        </>
      )}
      <View style={S.scoreWrap}>
        <Text style={{ color: scoreColor, fontSize: 28, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
          {score !== "" && score != null ? String(score) : "-"}
        </Text>
        <MaterialIcons
          name="arrow-left"
          size={22}
          color={isWinner ? P.win : lead ? P.live : "transparent"}
          style={{ marginLeft: -2, marginRight: -6 }}
        />
      </View>
    </View>
  );
}

function MatchListCard({ seed, round, props }: { seed: any; round: BracketListRound; props: Props }) {
  const { isDark, resolveSideLabel, onOpenMatch, onOpenVideo, getVideoUrl, shareUrl } = props;
  const P = isDark ? PALETTE.dark : PALETTE.light;
  const m = seed?.__match || null;
  const teamA = readTeam(seed, "A", resolveSideLabel);
  const teamB = readTeam(seed, "B", resolveSideLabel);
  const isBye = teamA.reference?.kind === "bye" || teamB.reference?.kind === "bye";
  const status = String(m?.status || "").toLowerCase();
  const finished = status === "finished";
  const live = status === "live";
  const winA = !isBye && finished && m?.winner === "A";
  const winB = !isBye && finished && m?.winner === "B";
  const sA = m ? scoreForSide(m, "A") : "";
  const sB = m ? scoreForSide(m, "B") : "";
  const leadA = live && Number(sA) > Number(sB);
  const leadB = live && Number(sB) > Number(sA);
  const meta = statusMetaOf(m, isDark);
  const code =
    m?.displayCode ||
    m?.code ||
    matchCodeOf(m || { round: seed.__round, order: seed.__order }, round.baseRoundStart || 1);
  const time = timeShort(m?.scheduledAt || m?.startedAt || m?.assignedAt);
  const courtRaw = courtNameOf(m);
  const court = courtRaw ? (/^sân/i.test(courtRaw) ? courtRaw : `Sân ${courtRaw}`) : "";
  const clickable = !!m && !m.__syntheticByeAdvance;
  const hasVideo = !!m && (getVideoUrl ? !!getVideoUrl(m) : hasVideoOf(m));
  const isChampion =
    !!m && !!round.championMatchId && String(m._id) === String(round.championMatchId) && (winA || winB);

  const tone =
    finished && !isBye
      ? { bg: P.doneBg, border: P.doneBorder, fg: P.doneFg, label: "Đã đấu" }
      : live
        ? { bg: P.liveBg, border: P.liveBorder, fg: P.live, label: "Đang đấu" }
        : {
            bg: P.card,
            border: P.border,
            fg: P.plannedFg,
            label: isBye ? "Miễn đấu" : meta.key === "ready" ? meta.label : "Chưa diễn ra",
          };
  const lineColor = live ? P.liveBorder : finished && !isBye ? P.doneBorder : P.divider;
  const actionColor = live ? P.live : P.text;

  const share = async () => {
    const side = (t: ReturnType<typeof readTeam>) =>
      t.roster.length ? t.roster.map((p) => p.name).join(" / ") : t.reference?.text || t.name;
    const score = finished || live ? ` (${sA} - ${sB})` : "";
    const detail = [time, court].filter(Boolean).join(" · ");
    try {
      await Share.share({
        message: [`${code}${detail ? ` · ${detail}` : ""}`, `${side(teamA)} vs ${side(teamB)}${score}`, shareUrl || SITE].join("\n"),
      });
    } catch {
      /* người dùng đóng hộp chia sẻ */
    }
  };

  return (
    <View
      style={[
        S.card,
        {
          backgroundColor: tone.bg,
          borderColor: isChampion ? "#F59E0B" : tone.border,
          shadowOpacity: P.shadow,
          opacity: isBye ? 0.7 : 1,
        },
      ]}
    >
      <Pressable
        accessibilityRole={clickable ? "button" : undefined}
        onPress={clickable ? () => onOpenMatch?.(m) : undefined}
        style={({ pressed }) => [S.body, { opacity: pressed && clickable ? 0.8 : 1 }]}
      >
        <View style={S.head}>
          <Text style={{ color: P.text, fontSize: 15, fontWeight: "700" }}>
            {isChampion ? "🏆 " : ""}
            {code}
          </Text>
          {time ? (
            <>
              <View style={[S.hSep, { backgroundColor: lineColor }]} />
              <MaterialIcons name="schedule" size={16} color={P.sub} />
              <Text style={{ color: P.sub, fontSize: 14 }}>{time}</Text>
            </>
          ) : null}
          {court ? (
            <>
              <View style={[S.hSep, { backgroundColor: lineColor }]} />
              <MaterialIcons name="stadium" size={16} color={P.sub} />
              <Text numberOfLines={1} style={{ color: P.sub, fontSize: 14, flexShrink: 1 }}>{court}</Text>
            </>
          ) : null}
          <View style={{ flex: 1 }} />
          <View style={[S.pill, { borderColor: tone.fg }]}>
            <Text style={{ color: tone.fg, fontSize: 12.5, fontWeight: "600" }}>{tone.label}</Text>
          </View>
          {live ? (
            <View style={S.liveTag}>
              <View style={[S.liveDot, { backgroundColor: P.live }]} />
              <Text style={{ color: P.live, fontSize: 12.5, fontWeight: "700" }}>LIVE</Text>
            </View>
          ) : null}
        </View>
        <Team team={teamA} score={sA} isWinner={winA} lead={leadA} P={P} />
        <View style={[S.divider, { backgroundColor: lineColor }]} />
        <Team team={teamB} score={sB} isWinner={winB} lead={leadB} P={P} />
      </Pressable>
      {clickable && !isBye ? (
        <View style={[S.actions, { borderTopColor: lineColor }]}>
          <Pressable
            disabled={!hasVideo}
            onPress={() => onOpenVideo?.(m)}
            style={({ pressed }) => [S.action, { opacity: !hasVideo ? 0.4 : pressed ? 0.6 : 1 }]}
          >
            <MaterialIcons name="play-circle-outline" size={20} color={actionColor} />
            <Text style={{ color: actionColor, fontSize: 14.5, fontWeight: "500" }}>Video</Text>
          </Pressable>
          <View style={[S.vSep, { backgroundColor: lineColor }]} />
          <Pressable onPress={() => onOpenMatch?.(m)} style={({ pressed }) => [S.action, { opacity: pressed ? 0.6 : 1 }]}>
            <MaterialIcons name="show-chart" size={20} color={actionColor} />
            <Text style={{ color: actionColor, fontSize: 14.5, fontWeight: "500" }}>Diễn biến</Text>
          </Pressable>
          <View style={[S.vSep, { backgroundColor: lineColor }]} />
          <Pressable onPress={share} style={({ pressed }) => [S.action, { opacity: pressed ? 0.6 : 1 }]}>
            <MaterialIcons name="share" size={19} color={actionColor} />
            <Text style={{ color: actionColor, fontSize: 14.5, fontWeight: "500" }}>Chia sẻ</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

export default function BracketMatchListRN(props: Props) {
  const { rounds, isDark } = props;
  const P = isDark ? PALETTE.dark : PALETTE.light;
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

  return (
    <View style={{ gap: 14 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 2 }}>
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
              style={[S.roundTab, { backgroundColor: P.tabBg, borderColor: on ? P.blue : P.border, borderWidth: on ? 2 : 1 }]}
            >
              <Text style={{ color: on ? P.blue : P.text, fontWeight: on ? "700" : "500", fontSize: 15 }}>{r.title}</Text>
              {real.length ? (
                <Text style={{ color: P.sub, fontSize: 13, marginTop: 3 }}>{`${done}/${real.length} trận xong`}</Text>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
      {seeds.length ? (
        seeds.map((seed, i) => (
          <MatchListCard
            key={seed.id || seed.__match?._id || `${round.key}-${i}`}
            seed={{ __round: index + 1, __order: i, ...seed }}
            round={round}
            props={props}
          />
        ))
      ) : (
        <Text style={{ color: P.sub, textAlign: "center", paddingVertical: 16 }}>Vòng này chưa có trận.</Text>
      )}
    </View>
  );
}

const S = StyleSheet.create({
  seg: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 12,
    padding: 3,
    marginBottom: 14,
    alignSelf: "center",
    width: "78%",
    maxWidth: 420,
  },
  segBtn: { flex: 1, minHeight: 40, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  roundTab: {
    minHeight: 56,
    minWidth: 128,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 14,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    shadowColor: "#0F172A",
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  body: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 },
  head: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 },
  hSep: { width: 1, height: 14, marginHorizontal: 4 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 },
  liveTag: { flexDirection: "row", alignItems: "center", gap: 4, marginLeft: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  team: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  avatars: { flexDirection: "row", gap: 4 },
  scoreWrap: { flexDirection: "row", alignItems: "center", minWidth: 48, justifyContent: "flex-end" },
  divider: { height: StyleSheet.hairlineWidth },
  actions: { flexDirection: "row", alignItems: "center", borderTopWidth: StyleSheet.hairlineWidth },
  action: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12 },
  vSep: { width: 1, height: 22 },
});
