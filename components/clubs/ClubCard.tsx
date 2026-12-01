// components/clubs/ClubCard.tsx — thẻ CLB ở danh sách (mẫu docs/mockups/clb-1-danh-sach.png)
import React from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@/components/ui/i18nText";
import { normalizeUrl } from "@/utils/normalizeUri";
import type { Club } from "@/types/club.types";
import { KAvatar, KAvatarStack, KButton, KTag, RADIUS, useClubKit } from "./kit";

interface ClubCardProps {
  club: Club;
  onPress: () => void;
  /** Người xem đã là thành viên CLB này */
  joined?: boolean;
}

export function clubLocationText(club: any) {
  return String(club?.address || [club?.city, club?.province].filter(Boolean).join(", ") || "").trim();
}
export function clubSportLabel(club: any) {
  const s = String(club?.sportTypes?.[0] || "pickleball");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function ClubCardBase({ club, onPress, joined }: ClubCardProps) {
  const { K } = useClubKit();
  const c: any = club;
  const memberCount = c?.stats?.memberCount || 0;
  const loc = clubLocationText(c);
  const preview: { avatar?: string; name?: string }[] = Array.isArray(c?.memberPreview) ? c.memberPreview : [];

  return (
    <TouchableOpacity activeOpacity={0.9} onPress={onPress} style={[styles.card, { backgroundColor: K.card, borderColor: K.border }]}>
      <View style={[styles.cover, { backgroundColor: K.cardAlt }]}>
        {c.coverUrl || c.logoUrl ? (
          <ExpoImage source={{ uri: normalizeUrl(c.coverUrl || c.logoUrl) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
        ) : (
          <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
            <Ionicons name="people" size={42} color={K.muted} />
          </View>
        )}
        {c.coverUrl || c.logoUrl ? <LinearGradient colors={["rgba(2,11,28,0)", "rgba(2,11,28,0.5)"]} style={StyleSheet.absoluteFill} /> : null}
        {c.recruiting ? <KTag label="Đang tuyển" tone="volt" solid style={{ position: "absolute", top: 12, right: 12 }} /> : null}
      </View>

      <View style={styles.body}>
        <KAvatar uri={c.logoUrl} name={c.name} size={64} ring={K.card} style={styles.logo} />
        <View style={{ marginLeft: 76 }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text numberOfLines={1} style={{ color: K.text, fontSize: 18, fontWeight: "800", flexShrink: 1 }}>
              {c.name}
            </Text>
            {c.isVerified ? <Ionicons name="checkmark-circle" size={17} color={K.accent} style={{ marginLeft: 5 }} /> : null}
          </View>
          {loc ? (
            <View style={{ flexDirection: "row", alignItems: "center", marginTop: 3 }}>
              <Ionicons name="location-outline" size={13} color={K.sub} style={{ marginRight: 4 }} />
              <Text numberOfLines={1} style={{ color: K.sub, fontSize: 12.5, flexShrink: 1 }}>
                {loc}
              </Text>
            </View>
          ) : null}
          <KTag label={clubSportLabel(c)} style={{ marginTop: 7 }} />
        </View>

        <View style={styles.footer}>
          <KAvatarStack users={preview} max={4} size={26} />
          <Text style={{ color: K.text2, fontSize: 13.5, marginLeft: preview.length ? 8 : 0, flex: 1 }}>
            <Text style={{ fontWeight: "800", color: K.text }}>{memberCount}</Text> thành viên
          </Text>
          {joined ? (
            <View style={[styles.joined, { borderColor: K.line }]}>
              <Ionicons name="checkmark-circle-outline" size={15} color={K.text2} />
              <Text style={{ color: K.text2, fontSize: 13, fontWeight: "700", marginLeft: 5 }}>Đã tham gia</Text>
            </View>
          ) : (
            <KButton title="Tham gia" size="sm" onPress={onPress} />
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
}

export default React.memo(ClubCardBase);

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.card,
    borderWidth: StyleSheet.hairlineWidth * 2,
    overflow: "hidden",
    marginBottom: 16,
  },
  cover: { height: 150 },
  body: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 14 },
  logo: { position: "absolute", left: 14, top: -30 },
  footer: { flexDirection: "row", alignItems: "center", marginTop: 14 },
  joined: {
    flexDirection: "row",
    alignItems: "center",
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
});
