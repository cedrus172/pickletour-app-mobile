// app/clubs/[id]/index.tsx — Trang chi tiết Câu lạc bộ (mẫu docs/mockups/clb-2-chi-tiet.png)
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Linking, RefreshControl, ScrollView, Share, StatusBar, useWindowDimensions, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Text } from "@/components/ui/i18nText";
import {
  useAcceptClubInviteMutation,
  useCancelJoinMutation,
  useDeclineClubInviteMutation,
  useGetClubQuery,
  useGetClubTodoQuery,
  useJoinClubByCodeMutation,
  useLeaveClubMutation,
  useListEventsQuery,
  useListSessionsQuery,
  useRegisterSessionMutation,
  useRequestJoinMutation,
  useUnregisterSessionMutation,
} from "@/slices/clubsApiSlice";
import { useOpenClubChatMutation } from "@/slices/messagesApiSlice";
import ClubHeaderRN from "@/components/clubs/ClubHeaderRN";
import ClubAnnouncementsRN from "@/components/clubs/ClubAnnouncementsRN";
import ClubDiscussionRN from "@/components/clubs/ClubDiscussionRN";
import ClubPollsRN from "@/components/clubs/ClubPollsRN";
import ClubGalleryRN from "@/components/clubs/ClubGalleryRN";
import ClubScheduleRN from "@/components/clubs/ClubScheduleRN";
import ClubMatchesRN from "@/components/clubs/ClubMatchesRN";
import ClubFinanceRN from "@/components/clubs/ClubFinanceRN";
import ClubMembersRN, { ClubInviteSheet } from "@/components/clubs/ClubMembersRN";
import JoinRequestsSheetRN from "@/components/clubs/JoinRequestsSheetRN";
import {
  KAvatarStack,
  KButton,
  KCard,
  KEmpty,
  KMeta,
  KPill,
  KProgress,
  KRow,
  KSectionTitle,
  KSheet,
  useClubKit,
} from "@/components/clubs/kit";

const TABS = [
  { key: "news", label: "Bảng tin" },
  { key: "discussion", label: "Thảo luận" },
  { key: "schedule", label: "Lịch" },
  { key: "members", label: "Thành viên" },
  { key: "matches", label: "BXH" },
  { key: "finance", label: "Quỹ" },
  { key: "gallery", label: "Ảnh" },
] as const;
type TabKey = (typeof TABS)[number]["key"];
// Tên tab cũ trong liên kết/thông báo đã phát hành → tab mới
const TAB_ALIAS: Record<string, TabKey> = { events: "schedule", sessions: "schedule", polls: "discussion" };

function calcCanSeeMembers(club: any, my: any) {
  const vis = club?.memberVisibility || "admins";
  const canManage = !!my?.canManage;
  const isMember = !!my?.isMember || my?.membershipRole === "owner" || my?.membershipRole === "admin";
  if (vis === "admins") return canManage;
  if (vis === "members") return isMember || canManage;
  return vis === "public";
}
function memberGuardMessage(club: any) {
  const vis = club?.memberVisibility || "admins";
  if (vis === "admins") return "Danh sách thành viên chỉ hiển thị với quản trị viên CLB.";
  if (vis === "members") return "Danh sách thành viên chỉ hiển thị với thành viên CLB.";
  return "Danh sách thành viên hiện không thể hiển thị.";
}

const WEEKDAY = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
const p2 = (n: number) => String(n).padStart(2, "0");
function fmtSessionTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${WEEKDAY[d.getDay()]}, ${p2(d.getDate())}/${p2(d.getMonth() + 1)} · ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

/* ───────── Thẻ "Buổi tập sắp tới" ───────── */
const NextSessionCard = React.memo(function NextSessionCard({
  session,
  clubId,
  isMember,
  onOpen,
}: {
  session: any;
  clubId: string;
  isMember: boolean;
  onOpen: () => void;
}) {
  const { K } = useClubKit();
  const [register, { isLoading: registering }] = useRegisterSessionMutation();
  const [unregister, { isLoading: unregistering }] = useUnregisterSessionMutation();
  const capacity = Number(session?.capacity) || 0;
  const count = Number(session?.registeredCount ?? session?.attendeeCount) || 0;
  const mine = !!session?.myRegistered;
  const full = capacity > 0 && count >= capacity && !mine;
  const users = (session?.registrants || []).map((u: any) => ({ avatar: u.avatar, name: u.nickname || u.name }));

  const toggle = async () => {
    try {
      if (mine) await unregister({ id: clubId, sessionId: session._id }).unwrap();
      else await register({ id: clubId, sessionId: session._id }).unwrap();
      Haptics.selectionAsync();
    } catch (e: any) {
      Alert.alert("Không thực hiện được", e?.data?.message || "Vui lòng thử lại.");
    }
  };

  return (
    <KCard onPress={onOpen}>
      <KSectionTitle title="Buổi tập sắp tới" style={{ marginBottom: 2 }} />
      {session?.title && session.title !== "Buổi tập" ? (
        <Text numberOfLines={1} style={{ color: K.text, fontSize: 15, fontWeight: "700", marginTop: 4 }}>
          {session.title}
        </Text>
      ) : null}
      <KMeta icon="calendar-outline" text={fmtSessionTime(session?.startAt)} />
      {session?.location ? <KMeta icon="location-outline" text={session.location} /> : null}
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12 }}>
        <View style={{ flex: 1, marginRight: 12 }}>
          {capacity > 0 ? (
            <>
              <KProgress value={count} max={capacity} />
              <Text style={{ color: K.text2, fontSize: 13, marginTop: 6 }}>
                {count}/{capacity} suất
              </Text>
            </>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <KAvatarStack users={users} max={5} size={26} total={count} />
              <Text style={{ color: K.text2, fontSize: 13, marginLeft: users.length ? 8 : 0 }}>{count} người đăng ký</Text>
            </View>
          )}
        </View>
        {isMember ? (
          <KButton
            title={mine ? "Đã đăng ký" : full ? "Hết suất" : "Đăng ký"}
            variant={mine ? "outline" : "volt"}
            icon={mine ? "checkmark" : undefined}
            size="sm"
            disabled={full}
            loading={registering || unregistering}
            onPress={toggle}
          />
        ) : null}
      </View>
    </KCard>
  );
});

export default function ClubDetailPageRN() {
  const router = useRouter();
  const { C, K } = useClubKit();
  const { height: winH } = useWindowDimensions();
  const params = useLocalSearchParams<{ id?: string; tab?: string; invite?: string }>();
  const id = String(params?.id || "");
  const inviteCode = String(params?.invite || "");
  const rawTab = String(params?.tab || "").toLowerCase();
  const initialTab = (TAB_ALIAS[rawTab] || (TABS.some((t) => t.key === rawTab) ? rawTab : "news")) as TabKey;
  const [tab, setTab] = useState<TabKey>(initialTab);
  useEffect(() => {
    if (rawTab) setTab(initialTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawTab]);

  const { data: club, isLoading, isFetching, refetch } = useGetClubQuery(id, { skip: !id });
  const my = club?._my || null;
  const isMember = !!my?.isMember;
  const canManage = !!my?.canManage;
  const canSeeMembers = calcCanSeeMembers(club, my);
  const canInvite = canManage || (isMember && !!club?.allowMemberInvite);

  const { data: sessionsData, refetch: refetchSessions } = useListSessionsQuery({ id, page: 1, limit: 20 }, { skip: !id || !club?._id });
  const { data: eventsData } = useListEventsQuery({ id, page: 1, limit: 1 }, { skip: !id || !club?._id });
  const { data: todo, refetch: refetchTodo } = useGetClubTodoQuery({ id }, { skip: !id || !canManage, refetchOnMountOrArgChange: true });

  const nextSession = useMemo(() => {
    const now = Date.now();
    const up = ((sessionsData?.items || []) as any[]).filter((s) => new Date(s.startAt).getTime() > now - 60 * 60 * 1000);
    up.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
    return up[0] || null;
  }, [sessionsData]);

  const [requestJoin, { isLoading: joining }] = useRequestJoinMutation();
  const [cancelJoin, { isLoading: canceling }] = useCancelJoinMutation();
  const [leaveClub] = useLeaveClubMutation();
  const [joinByCode, { isLoading: joiningByCode }] = useJoinClubByCodeMutation();
  const [openClubChat, { isLoading: openingChat }] = useOpenClubChatMutation();
  const [acceptInvite, { isLoading: acceptingInvite }] = useAcceptClubInviteMutation();
  const [declineInvite, { isLoading: decliningInvite }] = useDeclineClubInviteMutation();
  const myInviteId = !isMember && my?.invite?._id ? String(my.invite._id) : "";

  const answerInvite = async (accept: boolean) => {
    try {
      if (accept) await acceptInvite({ inviteId: myInviteId }).unwrap();
      else await declineInvite({ inviteId: myInviteId, clubId: id }).unwrap();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      refetch();
    } catch (e: any) {
      Alert.alert("Không thực hiện được", e?.data?.message || "Vui lòng thử lại.");
    }
  };

  const [openMore, setOpenMore] = useState(false);
  const [openInvite, setOpenInvite] = useState(false);
  const [openRequests, setOpenRequests] = useState(false);

  const onShare = useCallback(async () => {
    const url = `https://pickletour.vn/clubs/${id}`;
    const name = club?.name || "Câu lạc bộ";
    try {
      await Share.share({ title: name, message: `Tham gia CLB ${name} trên PickleTour: ${url}`, url });
    } catch {
      /* người dùng huỷ */
    }
  }, [club?.name, id]);

  const openChat = async () => {
    try {
      const conv: any = await openClubChat(id).unwrap();
      router.push(`/messages/${conv._id}` as any);
    } catch (e: any) {
      Alert.alert("Lỗi", e?.data?.message || "Không mở được chat nhóm.");
    }
  };

  const doJoin = async () => {
    try {
      if (inviteCode) {
        await joinByCode({ code: inviteCode }).unwrap();
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        refetch();
        return;
      }
      await requestJoin({ id }).unwrap();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      Alert.alert("Không tham gia được", e?.data?.message || "Vui lòng thử lại.");
    }
  };
  const doCancelJoin = async () => {
    try {
      await cancelJoin({ id }).unwrap();
      Haptics.selectionAsync();
    } catch (e: any) {
      Alert.alert("Lỗi", e?.data?.message || "Không huỷ được yêu cầu.");
    }
  };
  const doLeave = () => {
    setOpenMore(false);
    Alert.alert("Rời CLB", `Bạn chắc chắn muốn rời ${club?.name || "CLB"}?`, [
      { text: "Ở lại", style: "cancel" },
      {
        text: "Rời CLB",
        style: "destructive",
        onPress: async () => {
          try {
            await leaveClub({ id }).unwrap();
            Haptics.selectionAsync();
          } catch (e: any) {
            Alert.alert("Không rời được", e?.data?.message || "Vui lòng thử lại.");
          }
        },
      },
    ]);
  };

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: K.bg, alignItems: "center", justifyContent: "center" }}>
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator color={K.accent} />
        <Text style={{ marginTop: 8, color: K.sub }}>Đang tải CLB…</Text>
      </View>
    );
  }
  if (!club?._id) {
    return (
      <View style={{ flex: 1, backgroundColor: K.bg, justifyContent: "center" }}>
        <Stack.Screen options={{ headerShown: false }} />
        <KEmpty icon="alert-circle-outline" title="Không tìm thấy CLB" subtitle="CLB có thể đã bị xoá hoặc bạn không có quyền xem." />
        <KButton title="Quay lại" variant="outline" onPress={() => router.back()} style={{ alignSelf: "center" }} />
      </View>
    );
  }

  const stats = [
    { value: club?.stats?.memberCount ?? 0, label: "Thành viên" },
    { value: sessionsData?.total ?? (sessionsData?.items?.length || 0), label: "Buổi tập" },
    { value: eventsData?.total ?? (eventsData?.items?.length || 0), label: "Sự kiện" },
  ];
  const todoRows = [
    todo?.pendingJoinRequests
      ? { key: "jr", icon: "person-add-outline" as const, title: `${todo.pendingJoinRequests} yêu cầu tham gia`, onPress: () => setOpenRequests(true) }
      : null,
    todo?.unpaidDues
      ? { key: "dues", icon: "wallet-outline" as const, title: `${todo.unpaidDues} thành viên chưa đóng phí`, onPress: () => setTab("finance") }
      : null,
    todo?.pendingBills
      ? { key: "bills", icon: "receipt-outline" as const, title: `${todo.pendingBills} hoá đơn sân chờ duyệt`, onPress: () => router.push(`/clubs/${id}/bills` as any) }
      : null,
  ].filter(Boolean) as { key: string; icon: any; title: string; onPress: () => void }[];

  const inviteOnly = club?.joinPolicy === "invite_only" && !inviteCode;

  return (
    <View style={{ flex: 1, backgroundColor: K.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle={C.statusBar === "light" ? "light-content" : "dark-content"} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 60 }}
        refreshControl={
          <RefreshControl
            refreshing={isFetching && !isLoading}
            onRefresh={() => {
              refetch();
              refetchSessions();
              if (canManage) refetchTodo();
            }}
            tintColor={K.accent}
            colors={[K.accent]}
          />
        }
      >
        <ClubHeaderRN club={club} my={my} stats={stats} onBack={() => router.back()} onShare={onShare} onMore={() => setOpenMore(true)} />

        {/* Hành động chính */}
        <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 16, marginTop: 14 }}>
          {isMember ? (
            <>
              <KButton title="Chat nhóm" icon="chatbubble-ellipses-outline" loading={openingChat} onPress={openChat} style={{ flex: 1.5 }} />
              {canInvite ? <KButton title="Mời" icon="person-add-outline" variant="outline" flex onPress={() => setOpenInvite(true)} /> : null}
              <KButton title="Chia sẻ" icon="share-social-outline" variant="outline" flex onPress={onShare} />
            </>
          ) : myInviteId ? (
            <>
              <KButton
                title="Chấp nhận lời mời"
                icon="checkmark-circle-outline"
                variant="volt"
                loading={acceptingInvite}
                disabled={decliningInvite}
                onPress={() => answerInvite(true)}
                style={{ flex: 1.6 }}
              />
              <KButton title="Từ chối" variant="outline" flex loading={decliningInvite} disabled={acceptingInvite} onPress={() => answerInvite(false)} />
            </>
          ) : my?.pendingRequest ? (
            <>
              <KButton title="Đã gửi yêu cầu" icon="time-outline" variant="ghost" disabled style={{ flex: 1.4 }} />
              <KButton title="Huỷ yêu cầu" variant="danger" flex loading={canceling} onPress={doCancelJoin} />
            </>
          ) : (
            <>
              <KButton
                title={inviteCode ? "Tham gia theo lời mời" : inviteOnly ? "Chỉ theo lời mời" : club?.joinPolicy === "open" ? "Tham gia" : "Xin tham gia"}
                icon={inviteOnly ? "lock-closed-outline" : "enter-outline"}
                variant="volt"
                disabled={inviteOnly}
                loading={joining || joiningByCode}
                onPress={doJoin}
                style={{ flex: 1.6 }}
              />
              <KButton title="Chia sẻ" icon="share-social-outline" variant="outline" flex onPress={onShare} />
            </>
          )}
        </View>

        {nextSession ? (
          <View style={{ paddingHorizontal: 16, marginTop: 14 }}>
            <NextSessionCard session={nextSession} clubId={id} isMember={isMember} onOpen={() => setTab("schedule")} />
          </View>
        ) : null}

        {canManage && todoRows.length ? (
          <View style={{ paddingHorizontal: 16, marginTop: 14 }}>
            <KCard pad={0} style={{ paddingHorizontal: 16, paddingTop: 14 }}>
              <KSectionTitle title="Cần xử lý" style={{ marginBottom: 2 }} />
              {todoRows.map((r, i) => (
                <KRow key={r.key} icon={r.icon} title={r.title} onPress={r.onPress} last={i === todoRows.length - 1} />
              ))}
            </KCard>
          </View>
        ) : null}

        {/* Thanh tab */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 18 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
          {TABS.map((t) => (
            <KPill
              key={t.key}
              label={t.label}
              active={tab === t.key}
              onPress={() => {
                Haptics.selectionAsync();
                setTab(t.key);
              }}
            />
          ))}
        </ScrollView>

        <View style={{ marginTop: 16, minHeight: winH - 150 }}>
          {tab === "news" ? <ClubAnnouncementsRN club={club} canManage={canManage} /> : null}
          {tab === "discussion" ? (
            <>
              <ClubPollsRN club={club} canManage={canManage} />
              <ClubDiscussionRN club={club} canManage={canManage} />
            </>
          ) : null}
          {tab === "schedule" ? <ClubScheduleRN club={club} canManage={canManage} /> : null}
          {tab === "members" ? (
            canSeeMembers ? (
              <ClubMembersRN club={club} canManage={canManage} my={my} />
            ) : (
              <View style={{ paddingHorizontal: 16 }}>
                <KCard>
                  <KEmpty icon="lock-closed-outline" title={memberGuardMessage(club)} />
                </KCard>
              </View>
            )
          ) : null}
          {tab === "matches" ? <ClubMatchesRN club={club} canManage={canManage} /> : null}
          {tab === "finance" ? <ClubFinanceRN club={club} canManage={canManage} /> : null}
          {tab === "gallery" ? <ClubGalleryRN club={club} canManage={canManage} /> : null}
        </View>
      </ScrollView>

      {/* Menu ⋯ */}
      <KSheet visible={openMore} onClose={() => setOpenMore(false)} title={club?.name}>
        {canManage ? (
          <KRow
            icon="settings-outline"
            title="Quản lý CLB"
            subtitle="Thông tin, chế độ tham gia, quyền riêng tư"
            onPress={() => {
              setOpenMore(false);
              router.push(`/clubs/${id}/manage` as any);
            }}
          />
        ) : null}
        {canManage ? (
          <KRow
            icon="person-add-outline"
            title="Yêu cầu tham gia"
            onPress={() => {
              setOpenMore(false);
              setTimeout(() => setOpenRequests(true), 320);
            }}
          />
        ) : null}
        {isMember ? (
          <KRow
            icon="receipt-outline"
            title="Hoá đơn từ sân"
            onPress={() => {
              setOpenMore(false);
              router.push(`/clubs/${id}/bills` as any);
            }}
          />
        ) : null}
        {club?.website ? (
          <KRow
            icon="globe-outline"
            title="Website"
            subtitle={club.website}
            onPress={() => {
              setOpenMore(false);
              Linking.openURL(club.website).catch(() => {});
            }}
          />
        ) : null}
        <KRow
          icon="share-social-outline"
          title="Chia sẻ CLB"
          last={!isMember || my?.membershipRole === "owner"}
          onPress={() => {
            setOpenMore(false);
            setTimeout(onShare, 320);
          }}
        />
        {isMember && my?.membershipRole !== "owner" ? <KRow icon="exit-outline" title="Rời CLB" tone="red" last onPress={doLeave} /> : null}
      </KSheet>

      <KSheet visible={openRequests} onClose={() => setOpenRequests(false)} title="Yêu cầu tham gia">
        <JoinRequestsSheetRN clubId={id} />
      </KSheet>

      <ClubInviteSheet visible={openInvite} onClose={() => setOpenInvite(false)} club={club} canReset={canManage} />
    </View>
  );
}
