// Chủ sân/admin gắn từng camera với một sân thi đấu (CourtStation) để trình phát cam sân hiện tỉ số trận đang chấm.
import React, { useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@/components/ui/i18nText";
import I18nTextInput from "@/components/ui/i18nTextInput";
import type { ThemeTokens } from "@/hooks/useThemeTokens";
import {
  useCamClipChannelCourtsQuery,
  useCamClipCourtOptionsQuery,
  useSetCamClipChannelCourtMutation,
} from "@/slices/camClipApiSlice";

type Cam = { id: number; name: string };

export default function CameraCourtLinks({ C, venueId, cameras }: { C: ThemeTokens; venueId: string; cameras: Cam[] }) {
  const { data } = useCamClipChannelCourtsQuery(venueId, { skip: !venueId });
  const [setLink, { isLoading: saving }] = useSetCamClipChannelCourtMutation();
  const [open, setOpen] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const opts = useCamClipCourtOptionsQuery({ venueId, q }, { skip: open === null });
  const links: any[] = (data as any)?.links || [];
  const linkOf = (ch: number) => links.find((l) => l.channelId === ch);

  const save = async (channelId: number, courtStationId: string | null) => {
    try {
      await setLink({ venueId, channelId, courtStationId }).unwrap();
      setOpen(null);
      setQ("");
    } catch (e: any) {
      Alert.alert("Lỗi", e?.data?.message || "Không lưu được, thử lại.");
    }
  };

  if (!cameras.length) return null;
  return (
    <View style={[s.card, { backgroundColor: C.card, borderColor: C.border }]}>
      <Text style={{ color: C.text, fontWeight: "800", fontSize: 15 }}>Gắn camera với sân thi đấu</Text>
      <Text style={{ color: C.sub, fontSize: 12.5, marginTop: 4, marginBottom: 6 }}>Khi sân thi đấu có trận đang chấm điểm, trình phát cam sân sẽ hiện tỉ số trận đó.</Text>
      {cameras.map((cam) => {
        const l = linkOf(cam.id);
        const isOpen = open === cam.id;
        return (
          <View key={cam.id} style={[s.row, { borderTopColor: C.border }]}>
            <Pressable accessibilityRole="button" onPress={() => { setOpen(isOpen ? null : cam.id); setQ(""); }} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Ionicons name="videocam-outline" size={20} color={C.sub} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.text, fontWeight: "700" }}>{cam.name}</Text>
                <Text numberOfLines={1} style={{ color: l ? C.primary : C.muted, fontSize: 12 }}>{l ? `🏓 ${l.courtName}${l.clusterName ? ` · ${l.clusterName}` : ""}` : "Chưa gắn sân thi đấu"}</Text>
              </View>
              <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={18} color={C.sub} />
            </Pressable>
            {isOpen && (
              <View style={{ marginTop: 10 }}>
                <I18nTextInput
                  value={q}
                  onChangeText={setQ}
                  placeholder="Tìm theo tên cụm sân…"
                  placeholderTextColor={C.muted}
                  autoCorrect={false}
                  style={[s.input, { backgroundColor: C.field, color: C.text, borderColor: C.border }]}
                />
                {opts.isFetching ? (
                  <ActivityIndicator color={C.primary} style={{ marginVertical: 10 }} />
                ) : (
                  ((opts.data as any)?.options || []).slice(0, 40).map((o: any) => {
                    const on = l?.courtStationId === o.courtStationId;
                    return (
                      <Pressable key={o.courtStationId} disabled={saving} onPress={() => void save(cam.id, o.courtStationId)} style={[s.opt, { borderColor: on ? C.primary : C.border, backgroundColor: on ? C.primarySoft : "transparent" }]}>
                        <Text style={{ color: C.text, fontWeight: "700", flex: 1 }}>{o.courtName}</Text>
                        <Text numberOfLines={1} style={{ color: C.sub, fontSize: 12, maxWidth: "55%" }}>{o.clusterName}</Text>
                      </Pressable>
                    );
                  })
                )}
                {!!l && (
                  <Pressable disabled={saving} onPress={() => void save(cam.id, null)} style={[s.opt, { borderColor: C.border, justifyContent: "center" }]}>
                    <Text style={{ color: C.redText, fontWeight: "700" }}>Bỏ gắn sân</Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1, padding: 14, marginTop: 18 },
  row: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 11 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 8 },
  opt: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, marginTop: 6 },
});
