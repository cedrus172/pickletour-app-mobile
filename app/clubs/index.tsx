// app/clubs/index.tsx — Danh sách Câu lạc bộ (mẫu docs/mockups/clb-1-danh-sach.png)
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  TextInput as RNTextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Stack, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Text } from "@/components/ui/i18nText";
import { useResponsive } from "@/hooks/useResponsive";
import { useAcceptClubInviteMutation, useDeclineClubInviteMutation, useListClubsQuery, useListMyClubInvitesQuery } from "@/slices/clubsApiSlice";
import ClubCard from "@/components/clubs/ClubCard";
import ClubCreateModal from "@/components/clubs/ClubCreateModal";
import { KAvatar, KButton, KEmpty, KIconButton, KPill, KSectionTitle, RADIUS, useClubKit } from "@/components/clubs/kit";
import type { Club } from "@/types/club.types";

type Filter = "all" | "mine" | "near" | "recruiting";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "Tất cả" },
  { key: "mine", label: "CLB của tôi" },
  { key: "near", label: "Gần tôi" },
  { key: "recruiting", label: "Đang tuyển" },
];

const SkeletonCard = React.memo(function SkeletonCard() {
  const { K } = useClubKit();
  return (
    <View style={[styles.skeleton, { backgroundColor: K.card, borderColor: K.border }]}>
      <View style={{ height: 150, backgroundColor: K.cardAlt }} />
      <View style={{ padding: 14 }}>
        <View style={{ height: 18, width: "55%", borderRadius: 6, backgroundColor: K.field }} />
        <View style={{ height: 12, width: "80%", borderRadius: 6, backgroundColor: K.field, marginTop: 10 }} />
        <View style={{ height: 12, width: "40%", borderRadius: 6, backgroundColor: K.field, marginTop: 8 }} />
      </View>
    </View>
  );
});

const MyClubChip = React.memo(function MyClubChip({ club, onPress }: { club: any; onPress: () => void }) {
  const { K } = useClubKit();
  return (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress} style={[styles.myClub, { backgroundColor: K.card, borderColor: K.border }]}>
      <KAvatar uri={club.logoUrl} name={club.name} size={46} />
      <View style={{ marginLeft: 10, flex: 1 }}>
        <Text numberOfLines={1} style={{ color: K.text, fontSize: 15.5, fontWeight: "800" }}>
          {club.name}
        </Text>
        <Text numberOfLines={1} style={{ color: K.sub, fontSize: 12.5, marginTop: 2 }}>
          {club?.stats?.memberCount || 0} thành viên
        </Text>
      </View>
    </TouchableOpacity>
  );
});

/* Lời mời vào CLB đang chờ tôi trả lời */
const InviteRow = React.memo(function InviteRow({
  iv,
  busy,
  onAnswer,
  onOpen,
}: {
  iv: any;
  busy: boolean;
  onAnswer: (iv: any, accept: boolean) => void;
  onOpen: (clubId: string) => void;
}) {
  const { K } = useClubKit();
  const who = iv?.invitedBy?.nickname || iv?.invitedBy?.name || "Quản trị CLB";
  return (
    <View style={[styles.invite, { backgroundColor: K.card, borderColor: K.accent }]}>
      <TouchableOpacity activeOpacity={0.85} onPress={() => onOpen(String(iv.club._id))} style={{ flexDirection: "row", alignItems: "center" }}>
        <KAvatar uri={iv.club.logoUrl} name={iv.club.name} size={46} />
        <View style={{ marginLeft: 11, flex: 1 }}>
          <Text numberOfLines={1} style={{ color: K.text, fontSize: 15.5, fontWeight: "800" }}>
            {iv.club.name}
          </Text>
          <Text numberOfLines={1} style={{ color: K.sub, fontSize: 12.5, marginTop: 2 }}>
            {who} mời bạn · {iv.club.memberCount || 0} thành viên
          </Text>
        </View>
      </TouchableOpacity>
      <View style={{ flexDirection: "row", gap: 9, marginTop: 11 }}>
        <KButton title="Từ chối" variant="outline" size="sm" flex disabled={busy} onPress={() => onAnswer(iv, false)} />
        <KButton title="Đồng ý tham gia" variant="volt" size="sm" loading={busy} onPress={() => onAnswer(iv, true)} style={{ flex: 1.5 }} />
      </View>
    </View>
  );
});

export default function ClubsListScreen() {
  const router = useRouter();
  const rsp = useResponsive();
  const { C, K } = useClubKit();

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [openCreate, setOpenCreate] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const params = useMemo(() => {
    const p: any = {};
    if (debouncedQuery) p.q = debouncedQuery;
    if (filter === "mine") p.mine = true;
    if (filter === "recruiting") p.recruiting = 1;
    if (filter === "near" && coords) p.near = `${coords.lat},${coords.lon}`;
    return p;
  }, [debouncedQuery, filter, coords]);

  const waitingLocation = filter === "near" && !coords;
  const { data, isLoading, isFetching, refetch } = useListClubsQuery(params, { skip: waitingLocation });
  // CLB của tôi: dùng cho hàng "CLB của tôi" và để biết thẻ nào "Đã tham gia"
  const { data: mineData, refetch: refetchMine } = useListClubsQuery({ mine: true });

  const { data: invitesData, refetch: refetchInvites } = useListMyClubInvitesQuery(undefined, { refetchOnMountOrArgChange: true });
  const [acceptInvite] = useAcceptClubInviteMutation();
  const [declineInvite] = useDeclineClubInviteMutation();
  const [inviteBusy, setInviteBusy] = useState<string | null>(null);
  const myInvites: any[] = invitesData?.items || [];

  const clubs: Club[] = data?.items || [];
  const myClubs: any[] = mineData?.items || [];
  const myIds = useMemo(() => new Set(myClubs.map((c) => String(c._id))), [myClubs]);

  const pickFilter = useCallback(
    async (f: Filter) => {
      if (f !== "near") {
        setFilter(f);
        return;
      }
      if (coords) {
        setFilter("near");
        return;
      }
      try {
        setLocating(true);
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") {
          Alert.alert("Chưa có quyền vị trí", "Hãy cho phép PickleTour dùng vị trí để tìm CLB gần bạn.");
          return;
        }
        const last = await Location.getLastKnownPositionAsync();
        const pos = last || (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        setCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        setFilter("near");
      } catch {
        Alert.alert("Không lấy được vị trí", "Vui lòng thử lại sau.");
      } finally {
        setLocating(false);
      }
    },
    [coords],
  );

  const openClub = useCallback((id: string) => router.push(`/clubs/${id}`), [router]);

  const answerInvite = useCallback(
    async (iv: any, accept: boolean) => {
      try {
        setInviteBusy(String(iv._id));
        if (accept) {
          await acceptInvite({ inviteId: iv._id }).unwrap();
          refetchMine();
          router.push(`/clubs/${iv.club._id}`);
        } else {
          await declineInvite({ inviteId: iv._id, clubId: iv.club._id }).unwrap();
        }
      } catch (e: any) {
        Alert.alert("Không thực hiện được", e?.data?.message || "Vui lòng thử lại.");
      } finally {
        setInviteBusy(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [acceptInvite, declineInvite, router],
  );

  const renderItem = useCallback(
    ({ item, index }: { item: Club; index: number }) => (
      <Animated.View entering={FadeInDown.delay(Math.min(index, 6) * 60).duration(320)}>
        <ClubCard club={item} joined={myIds.has(String(item._id))} onPress={() => openClub(item._id)} />
      </Animated.View>
    ),
    [myIds, openClub],
  );

  const showMineRow = filter === "all" && !debouncedQuery && myClubs.length > 0;

  const listHeader = (
    <View>
      {myInvites.length ? (
        <View style={{ marginBottom: 20 }}>
          <KSectionTitle title="Lời mời tham gia" count={myInvites.length} />
          {myInvites.map((iv) => (
            <InviteRow key={String(iv._id)} iv={iv} busy={inviteBusy === String(iv._id)} onAnswer={answerInvite} onOpen={openClub} />
          ))}
        </View>
      ) : null}
      {showMineRow ? (
        <View style={{ marginBottom: 20 }}>
          <KSectionTitle title="CLB của tôi" action="Xem tất cả" onAction={() => setFilter("mine")} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
            {myClubs.map((c) => (
              <MyClubChip key={c._id} club={c} onPress={() => openClub(c._id)} />
            ))}
          </ScrollView>
        </View>
      ) : null}
      <KSectionTitle
        title={filter === "mine" ? "CLB của tôi" : filter === "near" ? "Gần bạn" : filter === "recruiting" ? "Đang tuyển thành viên" : "Khám phá"}
      />
    </View>
  );

  const listEmpty =
    isLoading || waitingLocation || locating ? (
      <View>
        <SkeletonCard />
        <SkeletonCard />
      </View>
    ) : (
      <View>
        <KEmpty
          icon={filter === "mine" ? "people-outline" : "search-outline"}
          title={filter === "mine" ? "Bạn chưa tham gia CLB nào" : debouncedQuery ? "Không tìm thấy CLB phù hợp" : "Chưa có CLB nào"}
          subtitle={filter === "mine" ? "Tạo CLB mới hoặc tham gia một CLB có sẵn" : "Thử từ khoá hoặc bộ lọc khác"}
        />
        <KButton title="Tạo CLB" icon="add" variant="volt" onPress={() => setOpenCreate(true)} style={{ alignSelf: "center" }} />
      </View>
    );

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle={C.statusBar === "light" ? "light-content" : "dark-content"} />
      <View style={{ flex: 1, backgroundColor: K.bg }}>
        <View style={[styles.header, rsp.isWide ? { alignSelf: "center", width: "100%", maxWidth: rsp.contentMaxWidth } : null]}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <TouchableOpacity onPress={() => router.back()} hitSlop={10} style={{ marginRight: 10, marginLeft: -4 }}>
              <Ionicons name="chevron-back" size={26} color={K.text} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={{ color: K.text, fontSize: 26, fontWeight: "900" }}>Câu lạc bộ</Text>
              <Text style={{ color: K.sub, fontSize: 13.5, marginTop: 2 }}>Tìm và tham gia cộng đồng của bạn</Text>
            </View>
            <KIconButton icon="add" tone="volt" size={42} onPress={() => setOpenCreate(true)} />
          </View>

          <View style={[styles.search, { backgroundColor: K.field, borderColor: K.border }]}>
            <Ionicons name="search" size={19} color={K.sub} />
            <RNTextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Tìm tên CLB, khu vực…"
              placeholderTextColor={K.muted}
              returnKeyType="search"
              autoCorrect={false}
              style={{ flex: 1, marginLeft: 9, color: K.text, fontSize: 15, paddingVertical: 0 }}
            />
            {searchQuery ? (
              <TouchableOpacity onPress={() => setSearchQuery("")} hitSlop={10}>
                <Ionicons name="close-circle" size={18} color={K.muted} />
              </TouchableOpacity>
            ) : null}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, marginTop: 12 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
            {FILTERS.map((f) => (
              <KPill key={f.key} label={f.label} active={filter === f.key} onPress={() => pickFilter(f.key)} />
            ))}
          </ScrollView>
        </View>

        <FlatList
          data={waitingLocation ? [] : clubs}
          renderItem={renderItem}
          keyExtractor={(item) => item._id}
          style={rsp.isWide ? { alignSelf: "center", width: "100%", maxWidth: rsp.contentMaxWidth } : undefined}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 40 }}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={listEmpty}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isFetching && !isLoading}
              onRefresh={() => {
                refetch();
                refetchMine();
                refetchInvites();
              }}
              tintColor={K.accent}
              colors={[K.accent]}
            />
          }
        />
      </View>

      <ClubCreateModal
        visible={openCreate}
        onClose={(changed?: boolean) => {
          setOpenCreate(false);
          if (changed) {
            refetch();
            refetchMine();
          }
        }}
        onCreated={(club: any) => {
          setOpenCreate(false);
          refetchMine();
          if (club?._id) router.push(`/clubs/${club._id}`);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    height: 46,
    borderRadius: RADIUS.field,
    borderWidth: 1,
    paddingHorizontal: 13,
    marginTop: 14,
  },
  myClub: {
    flexDirection: "row",
    alignItems: "center",
    width: 220,
    padding: 10,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  invite: {
    padding: 12,
    borderRadius: 18,
    borderWidth: 1.2,
    marginBottom: 10,
  },
  skeleton: {
    borderRadius: RADIUS.card,
    borderWidth: StyleSheet.hairlineWidth * 2,
    overflow: "hidden",
    marginBottom: 16,
  },
});
