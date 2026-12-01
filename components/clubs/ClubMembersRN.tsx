// components/clubs/ClubMembersRN.tsx
// Tab "Thành viên" + bảng "Thêm thành viên" có gợi ý + mời bằng liên kết / mã QR
// (mẫu docs/mockups/clb-3-them-thanh-vien.png)
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Share, StyleSheet, TextInput as RNTextInput, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useSelector } from "react-redux";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Text } from "@/components/ui/i18nText";
import TicketQrRN from "@/components/courts/TicketQrRN";
import {
  useAddMemberMutation,
  useBanMemberMutation,
  useCancelClubInviteMutation,
  useListClubInvitesQuery,
  useGetClubInviteQuery,
  useKickMemberMutation,
  useListMembersQuery,
  useResetClubInviteMutation,
  useSetRoleMutation,
  useSuggestMembersQuery,
  useUnbanMemberMutation,
} from "@/slices/clubsApiSlice";
import { KAvatar, KButton, KCard, KEmpty, KRow, KSectionTitle, KSheet, KTag, RADIUS, useClubKit } from "./kit";

/* ───────── tiện ích ───────── */
const displayNick = (u: any) => u?.nickname || u?.fullName || u?.name || u?.email || "Thành viên";
const displayName = (u: any) => u?.fullName || u?.name || "";

/** Bỏ dấu + hạ chữ, GIỮ NGUYÊN số ký tự để tô đúng vị trí khớp. */
function fold(s: string) {
  let out = "";
  for (const ch of s) {
    const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
    const c = (base || ch).charAt(0).toLowerCase();
    out += c === "đ" ? "d" : c;
    // ký tự ngoài BMP chiếm 2 đơn vị mã → bù cho khớp độ dài
    if (ch.length > 1) out += " ".repeat(ch.length - 1);
  }
  return out;
}

const Highlight = React.memo(function Highlight({
  text,
  query,
  color,
  hi,
  size,
  weight,
}: {
  text: string;
  query: string;
  color: string;
  hi: string;
  size: number;
  weight: "600" | "700" | "800";
}) {
  const q = fold(query.trim());
  const i = q ? fold(text).indexOf(q) : -1;
  if (i < 0) {
    return (
      <Text numberOfLines={1} style={{ color, fontSize: size, fontWeight: weight }}>
        {text}
      </Text>
    );
  }
  return (
    <Text numberOfLines={1} style={{ color, fontSize: size, fontWeight: weight }}>
      {text.slice(0, i)}
      <Text style={{ color: hi }}>{text.slice(i, i + q.length)}</Text>
      {text.slice(i + q.length)}
    </Text>
  );
});

/* ───────── một dòng gợi ý ───────── */
const SuggestRow = React.memo(function SuggestRow({
  item,
  query,
  busy,
  result,
  direct,
  onAdd,
}: {
  item: any;
  query: string;
  busy: boolean;
  /** kết quả vừa thao tác trong lượt mở bảng này */
  result?: "member" | "invited";
  /** người thêm là quản trị hệ thống → vào ngay, không cần lời mời */
  direct: boolean;
  onAdd: (item: any) => void;
}) {
  const { K } = useClubKit();
  const status = result || item.status;
  const meta =
    item.phoneMasked ||
    [item.rating != null ? `Điểm trình ${Number(item.rating).toFixed(1)}` : "", item.province].filter(Boolean).join(" · ");
  return (
    <View style={[styles.sRow, { borderBottomColor: K.line }]}>
      <KAvatar uri={item.avatar} name={item.nickname || item.name} size={46} />
      <View style={{ flex: 1, marginHorizontal: 12 }}>
        <Highlight text={item.nickname || item.name || "Người dùng"} query={query} color={K.text} hi={K.accent} size={15.5} weight="800" />
        {item.name && item.nickname ? <Highlight text={item.name} query={query} color={K.text2} hi={K.accent} size={13.5} weight="600" /> : null}
        {meta ? (
          <Text numberOfLines={1} style={{ color: K.sub, fontSize: 12.5, marginTop: 1 }}>
            {meta}
          </Text>
        ) : null}
      </View>
      {status === "member" ? (
        <Text style={{ color: K.sub, fontSize: 13, fontWeight: "600" }}>Đã là thành viên</Text>
      ) : status === "banned" ? (
        <Text style={{ color: K.red, fontSize: 13, fontWeight: "600" }}>Đang bị cấm</Text>
      ) : status === "invited" ? (
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Ionicons name="paper-plane-outline" size={14} color={K.accent} style={{ marginRight: 5 }} />
          <Text style={{ color: K.accent, fontSize: 13, fontWeight: "700" }}>Đã mời</Text>
        </View>
      ) : (
        <KButton
          title={status === "pending" ? "Duyệt vào" : direct ? "Thêm" : "Mời"}
          size="sm"
          loading={busy}
          onPress={() => onAdd(item)}
        />
      )}
    </View>
  );
});

/* ───────── bảng Thêm thành viên ───────── */
const AddMemberSheet = React.memo(function AddMemberSheet({
  visible,
  onClose,
  clubId,
  direct,
  onAdded,
  onInvite,
}: {
  visible: boolean;
  onClose: () => void;
  clubId: string;
  direct: boolean;
  onAdded: () => void;
  onInvite: (mode: "link" | "qr") => void;
}) {
  const { K } = useClubKit();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<Record<string, "member" | "invited">>({});
  const [addMember, { isLoading: addingExact }] = useAddMemberMutation();

  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 280);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    if (!visible) {
      setQ("");
      setDq("");
      setAddedIds({});
    }
  }, [visible]);

  const ready = dq.length >= 2;
  const { data, isFetching, error } = useSuggestMembersQuery({ id: clubId, q: dq }, { skip: !visible || !ready });
  const items: any[] = ready ? data?.items || [] : [];
  // Máy chủ chưa có API gợi ý → cho thêm theo biệt danh/email chính xác như trước
  const unsupported = !!error && [404, 405].includes(Number((error as any)?.status));

  const handleAdd = useCallback(
    async (item: any) => {
      try {
        setBusyId(String(item._id));
        const res: any = await addMember({ id: clubId, userId: item._id, role: "member" }).unwrap();
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setAddedIds((m) => ({ ...m, [String(item._id)]: res?.invited ? "invited" : "member" }));
        onAdded();
      } catch (e: any) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        Alert.alert("Không thêm được", e?.data?.message || "Vui lòng thử lại.");
      } finally {
        setBusyId(null);
      }
    },
    [addMember, clubId, onAdded],
  );

  const addExact = useCallback(async () => {
    const key = q.trim();
    if (!key) return;
    try {
      const res: any = await addMember({ id: clubId, nickname: key, role: "member" }).unwrap();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert("Thành công", res?.invited ? "Đã gửi lời mời. Người này sẽ vào CLB khi đồng ý." : "Đã thêm thành viên mới.");
      setQ("");
      onAdded();
    } catch (e: any) {
      Alert.alert("Không thêm được", e?.data?.message || "Không tìm thấy người dùng này.");
    }
  }, [addMember, clubId, onAdded, q]);

  return (
    <KSheet visible={visible} onClose={onClose} title={direct ? "Thêm thành viên" : "Mời thành viên"}>
      <View style={[styles.search, { backgroundColor: K.field, borderColor: K.accent }]}>
        <Ionicons name="search" size={19} color={K.sub} />
        <RNTextInput
          value={q}
          onChangeText={setQ}
          autoFocus
          autoCorrect={false}
          autoCapitalize="none"
          placeholder="Biệt danh, họ tên hoặc số điện thoại"
          placeholderTextColor={K.muted}
          style={{ flex: 1, marginLeft: 9, color: K.text, fontSize: 15.5, paddingVertical: 0 }}
        />
        {isFetching ? <ActivityIndicator size="small" color={K.accent} /> : null}
        {q && !isFetching ? (
          <TouchableOpacity onPress={() => setQ("")} hitSlop={10}>
            <Ionicons name="close-circle" size={18} color={K.muted} />
          </TouchableOpacity>
        ) : null}
      </View>
      <Text style={{ color: K.sub, fontSize: 12.5, marginTop: 8 }}>
        {direct
          ? "Tìm theo biệt danh, họ tên hoặc số điện thoại"
          : "Tìm theo biệt danh, họ tên hoặc số điện thoại. Người được mời sẽ vào CLB sau khi đồng ý."}
      </Text>

      {unsupported ? (
        <View style={{ marginTop: 14 }}>
          <Text style={{ color: K.text2, fontSize: 13.5, marginBottom: 10 }}>
            Chưa lấy được gợi ý. Bạn vẫn có thể thêm bằng cách nhập chính xác biệt danh hoặc email đã đăng ký.
          </Text>
          <KButton title={direct ? "Thêm theo tên đã nhập" : "Mời theo tên đã nhập"} loading={addingExact} disabled={!q.trim()} onPress={addExact} />
        </View>
      ) : ready ? (
        <View style={{ marginTop: 14 }}>
          <Text style={{ color: K.text, fontSize: 14.5, fontWeight: "800", marginBottom: 2 }}>Gợi ý</Text>
          {items.length === 0 && !isFetching ? (
            <Text style={{ color: K.sub, fontSize: 13.5, paddingVertical: 18, textAlign: "center" }}>
              Không tìm thấy ai khớp với «{dq}»
            </Text>
          ) : (
            items.map((it) => (
              <SuggestRow
                key={String(it._id)}
                item={it}
                query={dq}
                busy={busyId === String(it._id)}
                result={addedIds[String(it._id)]}
                direct={direct}
                onAdd={handleAdd}
              />
            ))
          )}
        </View>
      ) : (
        <Text style={{ color: K.sub, fontSize: 13.5, paddingVertical: 18, textAlign: "center" }}>Nhập từ 2 ký tự để xem gợi ý</Text>
      )}

      <View style={{ flexDirection: "row", gap: 10, marginTop: 16, marginBottom: 6 }}>
        <TouchableOpacity activeOpacity={0.85} onPress={() => onInvite("link")} style={[styles.tile, { borderColor: K.line, backgroundColor: K.cardAlt }]}>
          <Ionicons name="link-outline" size={22} color={K.accent} />
          <Text style={{ color: K.text, fontSize: 14, fontWeight: "700", marginLeft: 9 }}>Mời bằng liên kết</Text>
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.85} onPress={() => onInvite("qr")} style={[styles.tile, { borderColor: K.line, backgroundColor: K.cardAlt }]}>
          <Ionicons name="qr-code-outline" size={22} color={K.accent} />
          <Text style={{ color: K.text, fontSize: 14, fontWeight: "700", marginLeft: 9 }}>Mã QR CLB</Text>
        </TouchableOpacity>
      </View>
    </KSheet>
  );
});

/* ───────── bảng Mời (liên kết + QR) — dùng lại ở trang chi tiết CLB ───────── */
export const ClubInviteSheet = React.memo(function ClubInviteSheet({
  visible,
  onClose,
  club,
  canReset,
}: {
  visible: boolean;
  onClose: () => void;
  club: any;
  canReset?: boolean;
}) {
  const { K } = useClubKit();
  const clubId = String(club?._id || "");
  const { data, isFetching, error } = useGetClubInviteQuery({ id: clubId }, { skip: !visible || !clubId });
  const [resetInvite, { isLoading: resetting }] = useResetClubInviteMutation();
  // Không lấy được mã mời (máy chủ cũ / không đủ quyền) → dùng liên kết công khai của CLB
  const url: string = data?.url || `https://pickletour.vn/clubs/${clubId}`;
  const hasCode = !!data?.code && !error;

  const copy = async () => {
    await Clipboard.setStringAsync(url);
    Haptics.selectionAsync();
    Alert.alert("Đã sao chép", "Liên kết mời đã nằm trong bộ nhớ tạm.");
  };
  const share = async () => {
    try {
      await Share.share({ title: club?.name, message: `Tham gia CLB ${club?.name || ""} trên PickleTour: ${url}`, url });
    } catch {
      /* người dùng huỷ */
    }
  };
  const reset = () =>
    Alert.alert("Tạo mã mời mới?", "Liên kết và mã QR cũ sẽ hết hiệu lực.", [
      { text: "Huỷ", style: "cancel" },
      {
        text: "Tạo mới",
        style: "destructive",
        onPress: async () => {
          try {
            await resetInvite({ id: clubId }).unwrap();
          } catch (e: any) {
            Alert.alert("Lỗi", e?.data?.message || "Không tạo được mã mới.");
          }
        },
      },
    ]);

  return (
    <KSheet visible={visible} onClose={onClose} title="Mời vào CLB">
      <View style={{ alignItems: "center", paddingTop: 4 }}>
        {isFetching && !data ? (
          <View style={{ height: 230, justifyContent: "center" }}>
            <ActivityIndicator color={K.accent} />
          </View>
        ) : (
          <TicketQrRN token={url} prefix="" size={230} />
        )}
        <Text style={{ color: K.text, fontSize: 16, fontWeight: "800", marginTop: 14 }}>{club?.name}</Text>
        <Text style={{ color: K.sub, fontSize: 13, marginTop: 4, textAlign: "center" }}>
          {hasCode ? "Quét mã hoặc mở liên kết để vào thẳng CLB, không cần chờ duyệt." : "Quét mã hoặc mở liên kết để xem CLB và xin tham gia."}
        </Text>
        <View style={[styles.urlBox, { backgroundColor: K.field, borderColor: K.border }]}>
          <Text numberOfLines={1} style={{ color: K.text2, fontSize: 13, flex: 1 }}>
            {url}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
        <KButton title="Sao chép" icon="copy-outline" variant="outline" flex onPress={copy} />
        <KButton title="Chia sẻ" icon="share-outline" flex onPress={share} />
      </View>
      {canReset && hasCode ? (
        <KButton title="Tạo mã mời mới" icon="refresh" variant="ghost" loading={resetting} onPress={reset} style={{ marginTop: 10 }} />
      ) : null}
      <View style={{ height: 6 }} />
    </KSheet>
  );
});

/* ───────── một dòng thành viên ───────── */
const ROLE_LABEL: Record<string, string> = { owner: "Chủ CLB", admin: "Quản trị" };

const MemberRow = React.memo(function MemberRow({
  m,
  last,
  canAct,
  onOpen,
  onMenu,
}: {
  m: any;
  last: boolean;
  canAct: boolean;
  onOpen: (m: any) => void;
  onMenu: (m: any) => void;
}) {
  const { K } = useClubKit();
  const u = m?.user || {};
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={() => onOpen(m)}
      style={[styles.mRow, { borderBottomColor: K.line, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }]}
    >
      <KAvatar uri={u.avatar} name={displayNick(u)} size={46} />
      <View style={{ flex: 1, marginHorizontal: 12 }}>
        <Text numberOfLines={1} style={{ color: K.text, fontSize: 15.5, fontWeight: "800" }}>
          {displayNick(u)}
        </Text>
        {displayName(u) && displayName(u) !== displayNick(u) ? (
          <Text numberOfLines={1} style={{ color: K.sub, fontSize: 13, marginTop: 1 }}>
            {displayName(u)}
          </Text>
        ) : null}
      </View>
      {ROLE_LABEL[m.role] ? <KTag label={ROLE_LABEL[m.role]} tone={m.role === "owner" ? "volt" : "accent"} solid={m.role === "owner"} style={{ alignSelf: "center" }} /> : null}
      {canAct ? (
        <TouchableOpacity onPress={() => onMenu(m)} hitSlop={12} style={{ marginLeft: 8 }}>
          <Ionicons name="ellipsis-horizontal" size={20} color={K.sub} />
        </TouchableOpacity>
      ) : null}
    </TouchableOpacity>
  );
});

/* ───────── tab Thành viên ───────── */
export default function ClubMembersRN({ club, canManage, my }: { club: any; canManage: boolean; my?: any }) {
  const router = useRouter();
  const { K } = useClubKit();
  const clubId = String(club?._id || "");
  const authUserId = useSelector((s: any) => s.auth?.userInfo?._id);
  const isOwner = my?.membershipRole === "owner" || !!my?.isOwner;
  const canInvite = canManage || (!!my?.isMember && !!club?.allowMemberInvite);

  const { data, isLoading, refetch } = useListMembersQuery({ id: clubId }, { skip: !clubId });
  const [showBanned, setShowBanned] = useState(false);
  const { data: bannedData, refetch: refetchBanned } = useListMembersQuery(
    { id: clubId, params: { status: "banned" } },
    { skip: !clubId || !canManage || !showBanned },
  );
  const direct = !!my?.addsDirectly;
  const { data: invitesData } = useListClubInvitesQuery({ id: clubId }, { skip: !clubId || !canManage });
  const [cancelInvite] = useCancelClubInviteMutation();
  const pendingInvites: any[] = invitesData?.items || [];
  const [kickMember] = useKickMemberMutation();
  const [setRole] = useSetRoleMutation();
  const [banMember] = useBanMemberMutation();
  const [unbanMember] = useUnbanMemberMutation();

  const [filter, setFilter] = useState("");
  const [openAdd, setOpenAdd] = useState(false);
  const [openInvite, setOpenInvite] = useState(false);
  const [menuFor, setMenuFor] = useState<any>(null);

  // Chủ CLB → quản trị → thành viên
  const members: any[] = useMemo(() => {
    const rank: Record<string, number> = { owner: 0, admin: 1 };
    return [...(data?.items || [])].sort((x: any, y: any) => (rank[x.role] ?? 2) - (rank[y.role] ?? 2));
  }, [data]);
  const banned: any[] = bannedData?.items || [];
  const shown = useMemo(() => {
    const q = fold(filter.trim());
    if (!q) return members;
    return members.filter((m) => fold(`${displayNick(m.user)} ${displayName(m.user)}`).includes(q));
  }, [members, filter]);

  const openProfile = useCallback(
    (m: any) => {
      if (m?.user?._id) router.push(`/profile/${m.user._id}` as any);
    },
    [router],
  );

  const run = async (fn: () => Promise<any>, okMsg?: string) => {
    try {
      await fn();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      refetch();
      if (okMsg) Alert.alert("Xong", okMsg);
    } catch (e: any) {
      Alert.alert("Lỗi", e?.data?.message || "Không thực hiện được.");
    }
  };
  const act = (kind: "admin" | "member" | "kick" | "ban") => {
    const m = menuFor;
    setMenuFor(null);
    if (!m?.user?._id) return;
    const userId = m.user._id;
    const name = displayNick(m.user);
    if (kind === "admin" || kind === "member") {
      run(() => setRole({ id: clubId, userId, role: kind }).unwrap());
      return;
    }
    if (kind === "kick") {
      Alert.alert("Mời khỏi CLB", `Đưa ${name} ra khỏi CLB?`, [
        { text: "Huỷ", style: "cancel" },
        { text: "Đồng ý", style: "destructive", onPress: () => run(() => kickMember({ id: clubId, userId }).unwrap()) },
      ]);
      return;
    }
    Alert.alert("Cấm thành viên", `Cấm ${name} khỏi CLB? Người này sẽ không thể tự tham gia lại.`, [
      { text: "Huỷ", style: "cancel" },
      { text: "Cấm", style: "destructive", onPress: () => run(() => banMember({ id: clubId, userId }).unwrap()) },
    ]);
  };
  const doUnban = (m: any) =>
    run(async () => {
      await unbanMember({ id: clubId, userId: m?.user?._id }).unwrap();
      refetchBanned();
    });

  const canActOn = (m: any) => canManage && m.role !== "owner" && String(m?.user?._id) !== String(authUserId) && (isOwner || m.role !== "admin");

  return (
    <View style={{ paddingHorizontal: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
        <Text style={{ color: K.text, fontSize: 17, fontWeight: "800" }}>Thành viên</Text>
        <Text style={{ color: K.sub, fontSize: 15, fontWeight: "700", marginLeft: 8, flex: 1 }}>{members.length || club?.stats?.memberCount || ""}</Text>
        {canInvite ? <KButton title="Mời" icon="qr-code-outline" variant="outline" size="sm" onPress={() => setOpenInvite(true)} /> : null}
        {canManage ? (
          <KButton title={direct ? "Thêm" : "Mời thêm"} icon="person-add-outline" size="sm" onPress={() => setOpenAdd(true)} style={{ marginLeft: 8 }} />
        ) : null}
      </View>

      {members.length > 8 ? (
        <View style={[styles.search, { backgroundColor: K.field, borderColor: K.border, marginBottom: 10 }]}>
          <Ionicons name="search" size={18} color={K.sub} />
          <RNTextInput
            value={filter}
            onChangeText={setFilter}
            autoCorrect={false}
            placeholder="Tìm trong CLB…"
            placeholderTextColor={K.muted}
            style={{ flex: 1, marginLeft: 9, color: K.text, fontSize: 15, paddingVertical: 0 }}
          />
        </View>
      ) : null}

      <KCard pad={0} style={{ paddingHorizontal: 14 }}>
        {isLoading ? (
          <View style={{ paddingVertical: 30 }}>
            <ActivityIndicator color={K.accent} />
          </View>
        ) : shown.length === 0 ? (
          <KEmpty icon="people-outline" title={filter ? "Không tìm thấy thành viên" : "Chưa có thành viên"} />
        ) : (
          shown.map((m, i) => (
            <MemberRow key={String(m._id || m?.user?._id || i)} m={m} last={i === shown.length - 1} canAct={canActOn(m)} onOpen={openProfile} onMenu={setMenuFor} />
          ))
        )}
      </KCard>

      {canManage && pendingInvites.length ? (
        <View style={{ marginTop: 16 }}>
          <KSectionTitle title="Lời mời đang chờ" count={pendingInvites.length} />
          <KCard pad={0} style={{ paddingHorizontal: 14 }}>
            {pendingInvites.map((iv, i) => (
              <View
                key={String(iv._id)}
                style={[styles.mRow, { borderBottomColor: K.line, borderBottomWidth: i === pendingInvites.length - 1 ? 0 : StyleSheet.hairlineWidth }]}
              >
                <KAvatar uri={iv?.user?.avatar} name={displayNick(iv?.user)} size={40} />
                <View style={{ flex: 1, marginHorizontal: 12 }}>
                  <Text numberOfLines={1} style={{ color: K.text, fontSize: 15, fontWeight: "700" }}>
                    {displayNick(iv?.user)}
                  </Text>
                  <Text numberOfLines={1} style={{ color: K.sub, fontSize: 12.5, marginTop: 1 }}>
                    Chờ đồng ý
                  </Text>
                </View>
                <KButton
                  title="Thu hồi"
                  variant="outline"
                  size="sm"
                  onPress={() => run(() => cancelInvite({ id: clubId, inviteId: iv._id }).unwrap())}
                />
              </View>
            ))}
          </KCard>
        </View>
      ) : null}

      {canManage ? (
        <View style={{ marginTop: 14 }}>
          <KSectionTitle
            title="Danh sách bị cấm"
            action={showBanned ? "Ẩn" : "Xem"}
            onAction={() => setShowBanned((v) => !v)}
            style={{ marginBottom: showBanned ? 10 : 0 }}
          />
          {showBanned ? (
            <KCard pad={0} style={{ paddingHorizontal: 14 }}>
              {banned.length === 0 ? (
                <Text style={{ color: K.sub, fontSize: 13.5, paddingVertical: 16, textAlign: "center" }}>Không có ai bị cấm.</Text>
              ) : (
                banned.map((m, i) => (
                  <View key={String(m._id || i)} style={[styles.mRow, { borderBottomColor: K.line, borderBottomWidth: i === banned.length - 1 ? 0 : StyleSheet.hairlineWidth }]}>
                    <KAvatar uri={m?.user?.avatar} name={displayNick(m?.user)} size={40} />
                    <Text numberOfLines={1} style={{ color: K.text, fontSize: 15, fontWeight: "700", flex: 1, marginHorizontal: 12 }}>
                      {displayNick(m?.user)}
                    </Text>
                    <KButton title="Bỏ cấm" variant="outline" size="sm" onPress={() => doUnban(m)} />
                  </View>
                ))
              )}
            </KCard>
          ) : null}
        </View>
      ) : null}

      {/* menu thao tác với một thành viên */}
      <KSheet visible={!!menuFor} onClose={() => setMenuFor(null)} title={menuFor ? displayNick(menuFor.user) : ""}>
        <KRow
          icon="person-circle-outline"
          title="Xem hồ sơ"
          onPress={() => {
            const m = menuFor;
            setMenuFor(null);
            openProfile(m);
          }}
        />
        {isOwner && menuFor?.role === "member" ? <KRow icon="shield-checkmark-outline" title="Đặt làm quản trị" onPress={() => act("admin")} /> : null}
        {isOwner && menuFor?.role === "admin" ? <KRow icon="shield-outline" title="Bỏ quyền quản trị" onPress={() => act("member")} /> : null}
        <KRow icon="exit-outline" title="Mời khỏi CLB" tone="red" onPress={() => act("kick")} />
        <KRow icon="ban-outline" title="Cấm khỏi CLB" tone="red" last onPress={() => act("ban")} />
      </KSheet>

      <AddMemberSheet
        visible={openAdd}
        onClose={() => setOpenAdd(false)}
        clubId={clubId}
        direct={direct}
        onAdded={refetch}
        onInvite={() => {
          setOpenAdd(false);
          setTimeout(() => setOpenInvite(true), 320);
        }}
      />
      <ClubInviteSheet visible={openInvite} onClose={() => setOpenInvite(false)} club={club} canReset={canManage} />
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    borderRadius: RADIUS.field,
    borderWidth: 1.3,
    paddingHorizontal: 13,
  },
  sRow: { flexDirection: "row", alignItems: "center", paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
  mRow: { flexDirection: "row", alignItems: "center", paddingVertical: 11 },
  tile: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    height: 54,
    borderRadius: 16,
    borderWidth: 1,
  },
  urlBox: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    marginTop: 12,
  },
});
