// components/clubs/JoinRequestsSheetRN.tsx — danh sách yêu cầu tham gia (dùng trong bảng trượt và màn Quản lý CLB)
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Text } from "@/components/ui/i18nText";
import { useAcceptJoinMutation, useListJoinRequestsQuery, useRejectJoinMutation } from "@/slices/clubsApiSlice";
import { KAvatar, KButton, useClubKit } from "./kit";

const RequestRow = React.memo(function RequestRow({
  r,
  last,
  busy,
  onAccept,
  onReject,
}: {
  r: any;
  last: boolean;
  busy: boolean;
  onAccept: (r: any) => void;
  onReject: (r: any) => void;
}) {
  const { K } = useClubKit();
  const u = r?.user || {};
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 11, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: K.line }}>
      <KAvatar uri={u.avatar} name={u.nickname || u.fullName} size={44} />
      <View style={{ flex: 1, marginHorizontal: 11 }}>
        <Text numberOfLines={1} style={{ color: K.text, fontSize: 15, fontWeight: "800" }}>
          {u.nickname || u.fullName || u.email || "Người dùng"}
        </Text>
        {r.message || (u.fullName && u.nickname) ? (
          <Text numberOfLines={2} style={{ color: K.sub, fontSize: 12.5, marginTop: 1 }}>
            {r.message || u.fullName}
          </Text>
        ) : null}
      </View>
      <KButton title="Duyệt" size="sm" loading={busy} onPress={() => onAccept(r)} />
      <KButton title="Từ chối" size="sm" variant="outline" disabled={busy} onPress={() => onReject(r)} style={{ marginLeft: 7 }} />
    </View>
  );
});

export default function JoinRequestsSheetRN({
  clubId,
  limit,
  onClose,
}: {
  clubId: string;
  /** Chỉ hiện N yêu cầu đầu (màn Quản lý CLB) */
  limit?: number;
  onClose?: () => void;
}) {
  const { K } = useClubKit();
  const { data, isLoading, refetch } = useListJoinRequestsQuery({ id: clubId, params: { status: "pending" } }, { skip: !clubId });
  const [accept] = useAcceptJoinMutation();
  const [reject] = useRejectJoinMutation();
  const [busyId, setBusyId] = useState<string | null>(null);

  const run = useCallback(
    async (r: any, kind: "accept" | "reject") => {
      try {
        setBusyId(String(r._id));
        if (kind === "accept") await accept({ id: clubId, reqId: r._id }).unwrap();
        else await reject({ id: clubId, reqId: r._id }).unwrap();
        Haptics.selectionAsync();
        refetch();
      } catch (e: any) {
        Alert.alert("Lỗi", e?.data?.message || "Không thực hiện được.");
      } finally {
        setBusyId(null);
      }
    },
    [accept, reject, clubId, refetch],
  );
  const onAccept = useCallback((r: any) => run(r, "accept"), [run]);
  const onReject = useCallback((r: any) => run(r, "reject"), [run]);

  const all: any[] = data?.items || [];
  const items = limit ? all.slice(0, limit) : all;

  if (isLoading) {
    return (
      <View style={{ paddingVertical: 24 }}>
        <ActivityIndicator color={K.accent} />
      </View>
    );
  }
  if (!items.length) {
    return <Text style={{ color: K.sub, fontSize: 13.5, paddingVertical: 18, textAlign: "center" }}>Không có yêu cầu nào đang chờ.</Text>;
  }
  return (
    <View>
      {items.map((r, i) => (
        <RequestRow key={String(r._id)} r={r} last={i === items.length - 1} busy={busyId === String(r._id)} onAccept={onAccept} onReject={onReject} />
      ))}
      {limit && all.length > limit ? (
        <Text style={{ color: K.sub, fontSize: 12.5, textAlign: "center", paddingTop: 8 }}>và {all.length - limit} yêu cầu khác</Text>
      ) : null}
    </View>
  );
}
