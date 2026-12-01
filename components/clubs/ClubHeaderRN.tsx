// components/clubs/ClubHeaderRN.tsx — phần đầu trang chi tiết CLB (mẫu docs/mockups/clb-2-chi-tiet.png)
import React, { useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@/components/ui/i18nText";
import { normalizeUrl } from "@/utils/normalizeUri";
import { KAvatar, KIconButton, KStat, KTag, useClubKit } from "./kit";
import { clubLocationText } from "./ClubCard";

const VIS_LABEL: Record<string, string> = { public: "Công khai", private: "Riêng tư", hidden: "Ẩn" };
const JOIN_LABEL: Record<string, string> = {
  open: "Tự do tham gia",
  approval: "Duyệt trước khi tham gia",
  invite_only: "Chỉ theo lời mời",
};

export default function ClubHeaderRN({
  club,
  my,
  stats,
  onBack,
  onShare,
  onMore,
}: {
  club: any;
  my?: any;
  stats?: { value: string | number; label: string }[];
  onBack?: () => void;
  onShare?: () => void;
  onMore?: () => void;
}) {
  const { K } = useClubKit();
  const [expanded, setExpanded] = useState(false);
  const loc = clubLocationText(club);
  const meta = [VIS_LABEL[club?.visibility] || "Công khai", JOIN_LABEL[club?.joinPolicy] || ""].filter(Boolean).join(" · ");
  const cover = club?.coverUrl || "";
  const bgClear = /^#[0-9a-f]{6}$/i.test(K.bg) ? `${K.bg}00` : "transparent";

  return (
    <View>
      <View style={[styles.cover, { backgroundColor: K.cardAlt }]}>
        {cover ? (
          <ExpoImage source={{ uri: normalizeUrl(cover) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
        ) : (
          <LinearGradient colors={[K.cardAlt, K.card]} style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
            <Ionicons name="people" size={64} color={K.muted} />
          </LinearGradient>
        )}
        {/* phần dưới ảnh bìa tan vào nền trang; "trong suốt" phải cùng tông với nền kẻo ra dải xám */}
        <LinearGradient colors={[bgClear, bgClear, K.bg]} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
        {cover ? <LinearGradient colors={["rgba(2,11,28,0.4)", "rgba(2,11,28,0)"]} style={styles.topShade} /> : null}
        <View style={styles.topBar}>
          {onBack ? <KIconButton icon="chevron-back" onPress={onBack} /> : <View />}
          <View style={{ flexDirection: "row", gap: 10 }}>
            {onShare ? <KIconButton icon="share-outline" onPress={onShare} /> : null}
            {onMore ? <KIconButton icon="ellipsis-horizontal" onPress={onMore} /> : null}
          </View>
        </View>
      </View>

      <View style={{ paddingHorizontal: 16, marginTop: -46 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
          <KAvatar uri={club?.logoUrl} name={club?.name} size={92} ring={K.accent} />
          <View style={{ flex: 1, marginLeft: 14, paddingBottom: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text numberOfLines={2} style={{ color: K.text, fontSize: 23, fontWeight: "900", flexShrink: 1 }}>
                {club?.name}
              </Text>
              {club?.isVerified ? <Ionicons name="checkmark-circle" size={20} color={K.accent} style={{ marginLeft: 6 }} /> : null}
            </View>
            <Text numberOfLines={1} style={{ color: K.sub, fontSize: 13, marginTop: 3 }}>
              {meta}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
          {my?.isMember ? <KTag label="Đã tham gia" icon="checkmark" /> : null}
          {!my?.isMember && my?.pendingRequest ? <KTag label="Đã gửi yêu cầu" tone="muted" icon="time-outline" /> : null}
          {!my?.isMember && my?.invite ? <KTag label="Bạn được mời vào CLB" tone="volt" icon="mail-outline" /> : null}
          {club?.recruiting ? <KTag label="Đang tuyển thành viên" tone="volt" solid /> : null}
          {loc ? (
            <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 1 }}>
              <Ionicons name="location-outline" size={14} color={K.sub} style={{ marginRight: 4 }} />
              <Text numberOfLines={1} style={{ color: K.sub, fontSize: 13, flexShrink: 1 }}>
                {loc}
              </Text>
            </View>
          ) : null}
        </View>

        {club?.description ? (
          <TouchableOpacity activeOpacity={0.8} onPress={() => setExpanded((v) => !v)}>
            <Text numberOfLines={expanded ? undefined : 2} style={{ color: K.text2, fontSize: 14, lineHeight: 20, marginTop: 10 }}>
              {club.description}
            </Text>
          </TouchableOpacity>
        ) : null}

        {stats?.length ? (
          <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
            {stats.map((s) => (
              <KStat key={s.label} value={s.value} label={s.label} />
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { height: 210, overflow: "hidden" },
  topShade: { position: "absolute", left: 0, right: 0, top: 0, height: 90 },
  topBar: {
    position: "absolute",
    top: 10,
    left: 14,
    right: 14,
    flexDirection: "row",
    justifyContent: "space-between",
  },
});
