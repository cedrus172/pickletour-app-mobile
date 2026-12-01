// components/clubs/ClubAnnouncementsRN.tsx — tab "Bảng tin" (mẫu docs/mockups/clb-2-chi-tiet.png, clb-7-…)
import React, { useCallback, useMemo, useState } from "react";
import { Alert, Switch, TouchableOpacity, View } from "react-native";
import dayjs from "dayjs";
import { Ionicons } from "@expo/vector-icons";
import { TextInput } from "@/components/ui/i18nTextInput";
import { Text } from "@/components/ui/i18nText";
import {
  useListAnnouncementsQuery,
  useCreateAnnouncementMutation,
  useUpdateAnnouncementMutation,
  useDeleteAnnouncementMutation,
} from "@/slices/clubsApiSlice";
import {
  KButton,
  KCard,
  KEmpty,
  KLabel,
  KRow,
  KSectionTitle,
  KSheet,
  useClubKit,
  useKFieldStyle,
} from "./kit";

const getApiErrMsg = (e: any) =>
  e?.data?.message ||
  e?.error ||
  (typeof e?.data === "string" ? e.data : "Có lỗi xảy ra.");

/** Chờ bảng trượt đóng hẳn rồi mới mở bảng/hộp thoại kế tiếp (iOS không mở chồng được). */
const afterSheet = (fn: () => void) => setTimeout(fn, 320);

const AnnouncementCard = React.memo(function AnnouncementCard({
  item,
  canManage,
  onMenu,
}: {
  item: any;
  canManage: boolean;
  onMenu: (item: any) => void;
}) {
  const { K } = useClubKit();
  const [open, setOpen] = useState(false);
  const content = String(item.content || "");
  const long = content.length > 180 || content.split("\n").length > 4;
  const author = item.author?.fullName || item.author?.nickname || "Ban quản trị";

  return (
    <KCard style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        {item.pinned ? (
          <Ionicons name="pin" size={18} color={K.accent} style={{ marginRight: 8, marginTop: 2 }} />
        ) : null}
        <Text style={{ flex: 1, color: K.text, fontSize: 16.5, fontWeight: "800", lineHeight: 22 }}>
          {item.title || "Thông báo"}
        </Text>
        {canManage ? (
          <TouchableOpacity onPress={() => onMenu(item)} hitSlop={12} style={{ marginLeft: 8 }}>
            <Ionicons name="ellipsis-vertical" size={18} color={K.sub} />
          </TouchableOpacity>
        ) : null}
      </View>

      {content ? (
        <TouchableOpacity activeOpacity={long ? 0.7 : 1} disabled={!long} onPress={() => setOpen((v) => !v)}>
          <Text
            numberOfLines={open ? undefined : 4}
            style={{ color: K.text2, fontSize: 14.5, lineHeight: 21, marginTop: 6 }}
          >
            {content}
          </Text>
          {long ? (
            <Text style={{ color: K.accent, fontSize: 13.5, fontWeight: "700", marginTop: 4 }}>
              {open ? "Thu gọn" : "Xem thêm"}
            </Text>
          ) : null}
        </TouchableOpacity>
      ) : null}

      <Text style={{ color: K.sub, fontSize: 12.5, marginTop: 10 }}>
        {author + " · " + dayjs(item.createdAt).format("HH:mm, DD/MM/YYYY")}
      </Text>
    </KCard>
  );
});

export default function ClubAnnouncementsRN({
  club,
  canManage,
}: {
  club: any;
  canManage: boolean;
}) {
  const { K } = useClubKit();
  const fieldStyle = useKFieldStyle();
  const clubId = club?._id;
  const { data, isFetching, refetch } = useListAnnouncementsQuery(
    { id: clubId },
    { skip: !clubId }
  );
  const [createA, { isLoading: creating }] = useCreateAnnouncementMutation();
  const [updateA, { isLoading: updating }] = useUpdateAnnouncementMutation();
  const [deleteA] = useDeleteAnnouncementMutation();

  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [pinned, setPinned] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [menuItem, setMenuItem] = useState<any>(null);

  const items = useMemo(
    () =>
      (data?.items || [])
        .slice()
        .sort(
          (a: any, b: any) =>
            (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) ||
            +new Date(b.createdAt) - +new Date(a.createdAt)
        ),
    [data]
  );

  const resetForm = () => {
    setTitle("");
    setContent("");
    setPinned(false);
    setEditId(null);
  };
  const closeForm = () => {
    setFormOpen(false);
    resetForm();
  };
  const openCreate = () => {
    resetForm();
    setFormOpen(true);
  };

  const submit = async () => {
    const t = (title || content.split("\n")[0]).trim();
    if (!t) {
      Alert.alert("Thiếu nội dung", "Nhập tiêu đề hoặc nội dung thông báo.");
      return;
    }
    try {
      if (editId) {
        await updateA({
          id: clubId,
          postId: editId,
          title: t,
          content: content.trim(),
          pinned,
        }).unwrap();
      } else {
        await createA({
          id: clubId,
          title: t,
          content: content.trim(),
          pinned,
        }).unwrap();
      }
      closeForm();
      refetch();
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };

  const startEdit = (p: any) => {
    setEditId(p._id);
    setTitle(p.title || "");
    setContent(p.content || "");
    setPinned(!!p.pinned);
    setFormOpen(true);
  };

  const togglePin = async (p: any) => {
    try {
      await updateA({ id: clubId, postId: p._id, pinned: !p.pinned }).unwrap();
      refetch();
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };

  const remove = (p: any) => {
    Alert.alert("Xoá thông báo", "Bạn chắc chắn muốn xoá thông báo này?", [
      { text: "Huỷ", style: "cancel" },
      {
        text: "Xoá",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteA({ id: clubId, postId: p._id }).unwrap();
            refetch();
          } catch (e) {
            Alert.alert("Lỗi", getApiErrMsg(e));
          }
        },
      },
    ]);
  };

  const onMenu = useCallback((p: any) => setMenuItem(p), []);
  const pickMenu = (fn: (p: any) => void) => {
    const p = menuItem;
    setMenuItem(null);
    if (p) afterSheet(() => fn(p));
  };

  return (
    <View style={{ paddingHorizontal: 16, marginTop: 8 }}>
      <KSectionTitle title="Bảng tin" />

      {canManage ? (
        <KButton
          title="Đăng thông báo"
          icon="megaphone-outline"
          variant="outline"
          onPress={openCreate}
          style={{ marginBottom: 12 }}
        />
      ) : null}

      {items.map((p: any) => (
        <AnnouncementCard key={p._id} item={p} canManage={canManage} onMenu={onMenu} />
      ))}

      {!items.length && !isFetching ? (
        <KEmpty
          icon="notifications-off-outline"
          title="Chưa có thông báo nào"
          subtitle={canManage ? "Đăng thông báo đầu tiên cho CLB" : undefined}
        />
      ) : null}
      {!items.length && isFetching ? (
        <Text style={{ color: K.sub, textAlign: "center", paddingVertical: 20 }}>Đang tải…</Text>
      ) : null}

      {/* Menu quản trị cho một thông báo */}
      <KSheet visible={!!menuItem} onClose={() => setMenuItem(null)} title="Thông báo">
        <KRow
          icon={menuItem?.pinned ? "pin-outline" : "pin"}
          title={menuItem?.pinned ? "Bỏ ghim" : "Ghim lên đầu"}
          onPress={() => pickMenu(togglePin)}
        />
        <KRow icon="create-outline" title="Sửa thông báo" onPress={() => pickMenu(startEdit)} />
        <KRow icon="trash-outline" title="Xoá thông báo" tone="red" last onPress={() => pickMenu(remove)} />
      </KSheet>

      {/* Form đăng / sửa thông báo */}
      <KSheet
        visible={formOpen}
        onClose={closeForm}
        title={editId ? "Sửa thông báo" : "Đăng thông báo"}
        footer={
          <KButton
            title={editId ? "Lưu thay đổi" : "Đăng thông báo"}
            size="lg"
            loading={creating || updating}
            onPress={submit}
          />
        }
      >
        <KLabel>Tiêu đề</KLabel>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="VD: Lịch tập tuần này…"
          placeholderTextColor={K.muted}
          style={fieldStyle}
        />
        <KLabel>Nội dung</KLabel>
        <TextInput
          value={content}
          onChangeText={setContent}
          multiline
          placeholder="Chi tiết…"
          placeholderTextColor={K.muted}
          style={[fieldStyle, { minHeight: 120, paddingTop: 12, paddingBottom: 12, textAlignVertical: "top" }]}
        />
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 14, marginBottom: 6 }}>
          <Ionicons name="pin" size={18} color={K.accent} style={{ marginRight: 10 }} />
          <Text style={{ flex: 1, color: K.text, fontSize: 15, fontWeight: "600" }}>Ghim lên đầu</Text>
          <Switch
            value={pinned}
            onValueChange={setPinned}
            trackColor={{ false: K.field, true: K.accent }}
            thumbColor="#FFFFFF"
            ios_backgroundColor={K.field}
          />
        </View>
      </KSheet>
    </View>
  );
}
