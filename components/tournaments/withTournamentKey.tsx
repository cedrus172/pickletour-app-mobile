// components/tournaments/withTournamentKey.tsx
// Bọc các màn /tournament/[id]/… để link theo MÃ GIẢI (pickletour.vn/tournament/MGLV1/bracket mở bằng app) chạy được:
//   - `id` là id 24 ký tự → vào màn như cũ;
//   - `id` là mã giải → tra ra id rồi thay route bằng chính màn đó với id thật;
//   - `id` là mã nhóm giải / khoá lạ → để nguyên cho màn tự xử lý (trang nhóm giải, album/video theo mã nhóm…).
import React from "react";
import { ActivityIndicator, View } from "react-native";
import { Redirect, useLocalSearchParams, useSegments } from "expo-router";
import { useThemeTokens } from "@/hooks/useThemeTokens";
import { isTournamentId, useTournamentKeyEntry } from "@/utils/tournamentKey";

export function withTournamentKey<P extends object>(Screen: React.ComponentType<P>) {
  function TournamentKeyScreen(props: P) {
    const params = useLocalSearchParams();
    const segments = useSegments();
    const C = useThemeTokens();
    const raw = String(Array.isArray(params.id) ? params.id[0] : params.id || "");
    const isCode = !!raw && !isTournamentId(raw);
    const entry = useTournamentKeyEntry(isCode ? raw : "");

    if (!isCode) return <Screen {...props} />;
    if (!entry) {
      return (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.bg }}>
          <ActivityIndicator color={C.text} />
        </View>
      );
    }
    if (entry.kind === "tournament" && entry.id) {
      const pathname = `/${(segments as string[]).join("/")}`;
      return <Redirect href={{ pathname, params: { ...params, id: entry.id } } as any} />;
    }
    return <Screen {...props} />;
  }
  TournamentKeyScreen.displayName = `withTournamentKey(${Screen.displayName || Screen.name || "Screen"})`;
  return TournamentKeyScreen;
}
