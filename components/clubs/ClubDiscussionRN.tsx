// components/clubs/ClubDiscussionRN.tsx — tab "Thảo luận" (mẫu docs/mockups/clb-7-thao-luan-khao-sat.png)
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { useSelector } from "react-redux";
import dayjs from "dayjs";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { Image as ExpoImage } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { TextInput } from "@/components/ui/i18nTextInput";
import { Text } from "@/components/ui/i18nText";
import { normalizeUrl } from "@/utils/normalizeUri";
import { useUploadAvatarMutation } from "@/slices/uploadApiSlice";
import {
  useListPostsQuery,
  useCreatePostMutation,
  useUpdatePostMutation,
  useDeletePostMutation,
  useReactPostMutation,
  useListPostCommentsQuery,
  useCreatePostCommentMutation,
  useDeletePostCommentMutation,
} from "@/slices/clubsApiSlice";
import {
  KAvatar,
  KButton,
  KCard,
  KEmpty,
  KRow,
  KSheet,
  KTag,
  useClubKit,
  useKFieldStyle,
} from "./kit";

const pickUrl = (res: any) =>
  res?.url || res?.secure_url || res?.data?.url || res?.path || "";

const getApiErrMsg = (e: any) =>
  e?.data?.message ||
  e?.error ||
  (typeof e?.data === "string" ? e.data : "Có lỗi xảy ra.");

/** Chờ bảng trượt đóng hẳn rồi mới mở bảng/hộp thoại kế tiếp (iOS không mở chồng được). */
const afterSheet = (fn: () => void) => setTimeout(fn, 320);

/** Thời gian tương đối: "2 giờ trước", "Hôm qua"… */
function timeAgo(v: any) {
  const d = dayjs(v);
  if (!d.isValid()) return "";
  const mins = dayjs().diff(d, "minute");
  if (mins < 1) return "Vừa xong";
  if (mins < 60) return `${mins} phút trước`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = dayjs().startOf("day").diff(d.startOf("day"), "day");
  if (days <= 1) return "Hôm qua";
  if (days < 7) return `${days} ngày trước`;
  return d.format("DD/MM/YYYY");
}

const authorName = (a: any) => a?.nickname || a?.fullName || a?.name || "Người dùng";
const postImages = (p: any): string[] => {
  const arr = Array.isArray(p?.images) ? p.images.filter(Boolean) : [];
  if (arr.length) return arr.map((x: any) => (typeof x === "string" ? x : x?.url)).filter(Boolean);
  return p?.imageUrl ? [p.imageUrl] : [];
};

/* ───────── Lưới ảnh của bài viết ───────── */
const ImageGrid = React.memo(function ImageGrid({
  images,
  onOpen,
}: {
  images: string[];
  onOpen: (uri: string) => void;
}) {
  const { K } = useClubKit();
  if (!images.length) return null;
  const cell = (uri: string, style: any, overlay?: number) => (
    <TouchableOpacity
      key={uri + String(overlay ?? "")}
      activeOpacity={0.9}
      onPress={() => onOpen(uri)}
      style={[{ borderRadius: 14, overflow: "hidden", backgroundColor: K.cardAlt }, style]}
    >
      <ExpoImage source={{ uri: normalizeUrl(uri) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
      {overlay ? (
        <View style={[StyleSheet.absoluteFill, styles.moreOverlay]}>
          <Text style={styles.moreText}>+{overlay}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );

  if (images.length === 1) {
    return <View style={{ marginTop: 10 }}>{cell(images[0], { width: "100%", aspectRatio: 16 / 10 })}</View>;
  }
  if (images.length === 2) {
    return (
      <View style={{ flexDirection: "row", gap: 6, marginTop: 10, height: 180 }}>
        {cell(images[0], { flex: 1 })}
        {cell(images[1], { flex: 1 })}
      </View>
    );
  }
  const extra = images.length - 3;
  return (
    <View style={{ flexDirection: "row", gap: 6, marginTop: 10, height: 220 }}>
      {cell(images[0], { flex: 1.7 })}
      <View style={{ flex: 1, gap: 6 }}>
        {cell(images[1], { flex: 1 })}
        {cell(images[2], { flex: 1 }, extra > 0 ? extra : undefined)}
      </View>
    </View>
  );
});

/* ───────── Thẻ bài viết ───────── */
const PostCard = React.memo(function PostCard({
  post,
  isMember,
  isAdminAuthor,
  canMenu,
  onReact,
  onComments,
  onMenu,
  onOpenImage,
}: {
  post: any;
  isMember: boolean;
  isAdminAuthor: boolean;
  canMenu: boolean;
  onReact: (post: any) => void;
  onComments: (post: any) => void;
  onMenu: (post: any) => void;
  onOpenImage: (uri: string) => void;
}) {
  const { K } = useClubKit();
  const images = useMemo(() => postImages(post), [post]);
  const liked = !!post.myReaction;
  return (
    <KCard style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <KAvatar uri={post.author?.avatar} name={authorName(post.author)} size={44} />
        <View style={{ flex: 1, marginLeft: 11 }}>
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}>
            <Text numberOfLines={1} style={{ color: K.text, fontSize: 15.5, fontWeight: "800", flexShrink: 1 }}>
              {authorName(post.author)}
            </Text>
            {isAdminAuthor ? <KTag label="Quản trị" style={{ marginLeft: 8, height: 21 }} /> : null}
            {post.pinned ? <Ionicons name="pin" size={14} color={K.accent} style={{ marginLeft: 6 }} /> : null}
          </View>
          <Text style={{ color: K.sub, fontSize: 12.5, marginTop: 2 }}>
            {timeAgo(post.createdAt)}
            {post.visibility === "members" ? " · Chỉ thành viên" : ""}
          </Text>
        </View>
        {canMenu ? (
          <TouchableOpacity onPress={() => onMenu(post)} hitSlop={12}>
            <Ionicons name="ellipsis-vertical" size={18} color={K.sub} />
          </TouchableOpacity>
        ) : null}
      </View>

      {post.content ? (
        <Text style={{ color: K.text, fontSize: 15, lineHeight: 22, marginTop: 10 }}>{post.content}</Text>
      ) : null}
      <ImageGrid images={images} onOpen={onOpenImage} />

      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12 }}>
        <TouchableOpacity
          onPress={() => onReact(post)}
          disabled={!isMember}
          hitSlop={8}
          style={{ flexDirection: "row", alignItems: "center", marginRight: 26, opacity: isMember ? 1 : 0.6 }}
        >
          <Ionicons name={liked ? "heart" : "heart-outline"} size={21} color={liked ? K.red : K.text2} />
          <Text style={{ color: liked ? K.red : K.text2, fontSize: 14, fontWeight: "700", marginLeft: 6 }}>
            {post.reactionCount || 0}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => onComments(post)} hitSlop={8} style={{ flexDirection: "row", alignItems: "center" }}>
          <Ionicons name="chatbubble-outline" size={19} color={K.text2} />
          <Text style={{ color: K.text2, fontSize: 14, fontWeight: "700", marginLeft: 6 }}>{post.commentCount || 0}</Text>
        </TouchableOpacity>
      </View>
    </KCard>
  );
});

/* ───────── Bình luận (trong bảng trượt) ───────── */
const CommentsList = React.memo(function CommentsList({
  clubId,
  postId,
  canManage,
  authUserId,
}: {
  clubId: string;
  postId: string;
  canManage: boolean;
  authUserId?: string;
}) {
  const { K } = useClubKit();
  const { data, isFetching } = useListPostCommentsQuery({ id: clubId, postId });
  const [delComment] = useDeletePostCommentMutation();
  const comments = data?.items || [];

  const remove = (c: any) =>
    Alert.alert("Xoá bình luận", "Xoá bình luận này?", [
      { text: "Huỷ", style: "cancel" },
      {
        text: "Xoá",
        style: "destructive",
        onPress: async () => {
          try {
            await delComment({ id: clubId, postId, commentId: c._id }).unwrap();
          } catch (e) {
            Alert.alert("Lỗi", getApiErrMsg(e));
          }
        },
      },
    ]);

  if (isFetching && comments.length === 0) {
    return <ActivityIndicator color={K.accent} style={{ marginVertical: 24 }} />;
  }
  if (!comments.length) {
    return (
      <Text style={{ color: K.sub, textAlign: "center", paddingVertical: 24, fontSize: 14 }}>
        Chưa có bình luận nào
      </Text>
    );
  }
  return (
    <View>
      {comments.map((c: any) => {
        const canDel = String(c.author?._id) === String(authUserId) || canManage;
        return (
          <View key={c._id} style={{ flexDirection: "row", marginBottom: 12 }}>
            <KAvatar uri={c.author?.avatar} name={authorName(c.author)} size={34} />
            <View
              style={{
                flex: 1,
                marginLeft: 10,
                backgroundColor: K.field,
                borderRadius: 14,
                paddingHorizontal: 12,
                paddingVertical: 9,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Text numberOfLines={1} style={{ color: K.text, fontSize: 13.5, fontWeight: "800", flexShrink: 1 }}>
                  {authorName(c.author)}
                </Text>
                <Text style={{ color: K.sub, fontSize: 11.5, marginLeft: 8 }}>{timeAgo(c.createdAt)}</Text>
                <View style={{ flex: 1 }} />
                {canDel ? (
                  <TouchableOpacity onPress={() => remove(c)} hitSlop={10}>
                    <Ionicons name="trash-outline" size={15} color={K.muted} />
                  </TouchableOpacity>
                ) : null}
              </View>
              <Text style={{ color: K.text2, fontSize: 14.5, lineHeight: 20, marginTop: 3 }}>{c.content}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
});

const CommentComposer = React.memo(function CommentComposer({
  clubId,
  postId,
}: {
  clubId: string;
  postId: string;
}) {
  const { K } = useClubKit();
  const fieldStyle = useKFieldStyle();
  const [createComment, { isLoading }] = useCreatePostCommentMutation();
  const [text, setText] = useState("");

  const submit = async () => {
    const t = text.trim();
    if (!t) return;
    try {
      await createComment({ id: clubId, postId, content: t }).unwrap();
      setText("");
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };

  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <TextInput
        style={[fieldStyle, { flex: 1 }]}
        value={text}
        onChangeText={setText}
        placeholder="Viết bình luận…"
        placeholderTextColor={K.muted}
        returnKeyType="send"
        onSubmitEditing={submit}
      />
      <TouchableOpacity
        onPress={submit}
        disabled={isLoading || !text.trim()}
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          marginLeft: 8,
          backgroundColor: K.accent,
          alignItems: "center",
          justifyContent: "center",
          opacity: isLoading || !text.trim() ? 0.5 : 1,
        }}
      >
        {isLoading ? (
          <ActivityIndicator size="small" color={K.onAccent} />
        ) : (
          <Ionicons name="send" size={18} color={K.onAccent} />
        )}
      </TouchableOpacity>
    </View>
  );
});

/* ───────── Xem ảnh lớn ───────── */
const Lightbox = React.memo(function Lightbox({ uri, onClose }: { uri: string | null; onClose: () => void }) {
  return (
    <Modal visible={!!uri} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.lightbox}>
        {uri ? (
          <ExpoImage source={{ uri: normalizeUrl(uri) }} style={styles.lightboxImg} contentFit="contain" />
        ) : null}
        <TouchableOpacity style={styles.lightboxClose} onPress={onClose} hitSlop={12}>
          <Ionicons name="close" size={26} color="#fff" />
        </TouchableOpacity>
      </View>
    </Modal>
  );
});

export default function ClubDiscussionRN({
  club,
  canManage,
}: {
  club: any;
  canManage: boolean;
}) {
  const { K } = useClubKit();
  const fieldStyle = useKFieldStyle();
  const clubId = club?._id;
  const isMember = !!club?._my?.isMember;
  const authUser = useSelector((s: any) => s.auth?.userInfo);
  const authUserId = authUser?._id;

  const { data, isLoading, isFetching } = useListPostsQuery(
    { id: clubId },
    { skip: !clubId }
  );
  const [createPost, { isLoading: posting }] = useCreatePostMutation();
  const [uploadAvatar, { isLoading: uploadingImg }] = useUploadAvatarMutation();
  const [react] = useReactPostMutation();
  const [delPost] = useDeletePostMutation();
  const [updatePost, { isLoading: savingEdit }] = useUpdatePostMutation();

  // Soạn bài
  const [composeOpen, setComposeOpen] = useState(false);
  const [content, setContent] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  // Bảng trượt theo bài
  const [menuPost, setMenuPost] = useState<any>(null);
  const [editPost, setEditPost] = useState<any>(null);
  const [editText, setEditText] = useState("");
  const [commentsPostId, setCommentsPostId] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const items: any[] = data?.items || [];

  // Người đăng là chủ CLB / quản trị → nhãn "Quản trị"
  const adminIds = useMemo(() => {
    const s = new Set<string>();
    const add = (v: any) => {
      const id = typeof v === "string" ? v : v?._id;
      if (id) s.add(String(id));
    };
    add(club?.owner);
    (club?.admins || []).forEach(add);
    return s;
  }, [club?.owner, club?.admins]);

  const pickImage = async () => {
    if (Platform.OS !== "android") {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return;
    }
    const rs = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.9,
      allowsMultipleSelection: false,
    });
    if (rs.canceled || !rs.assets?.[0]) return;
    const asset = rs.assets[0];
    const file: any = {
      uri: asset.uri,
      name: (asset as any).fileName || `post-${Date.now()}.jpg`,
      type: asset.mimeType || "image/jpeg",
    };
    try {
      const res: any = await uploadAvatar(file).unwrap();
      const url = pickUrl(res);
      if (url) setImageUrl(url);
      else Alert.alert("Lỗi", "Server không trả URL ảnh.");
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };

  const submit = async () => {
    if (!content.trim() && !imageUrl.trim()) {
      Alert.alert("Thiếu nội dung", "Nhập nội dung hoặc thêm ảnh.");
      return;
    }
    try {
      await createPost({
        id: clubId,
        content,
        imageUrl: imageUrl.trim() || undefined,
      }).unwrap();
      setContent("");
      setImageUrl("");
      setComposeOpen(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };

  const onReact = useCallback(
    async (post: any) => {
      try {
        await react({ id: clubId, postId: post._id }).unwrap();
        Haptics.selectionAsync();
      } catch (e: any) {
        if (e?.status === 401) Alert.alert("Thông báo", "Bạn cần đăng nhập.");
        else Alert.alert("Lỗi", getApiErrMsg(e));
      }
    },
    [react, clubId]
  );
  const onComments = useCallback((post: any) => setCommentsPostId(String(post._id)), []);
  const onMenu = useCallback((post: any) => setMenuPost(post), []);
  const onOpenImage = useCallback((uri: string) => setPreview(uri), []);
  const closePreview = useCallback(() => setPreview(null), []);

  const doPin = async (post: any) => {
    try {
      await updatePost({ id: clubId, postId: post._id, pinned: !post.pinned }).unwrap();
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };
  const startEdit = (post: any) => {
    setEditText(post.content || "");
    setEditPost(post);
  };
  const saveEdit = async () => {
    if (!editPost) return;
    try {
      await updatePost({ id: clubId, postId: editPost._id, content: editText }).unwrap();
      setEditPost(null);
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };
  const doDelete = (post: any) =>
    Alert.alert("Xoá bài viết", "Xoá bài viết này?", [
      { text: "Huỷ", style: "cancel" },
      {
        text: "Xoá",
        style: "destructive",
        onPress: async () => {
          try {
            await delPost({ id: clubId, postId: post._id }).unwrap();
          } catch (e) {
            Alert.alert("Lỗi", getApiErrMsg(e));
          }
        },
      },
    ]);
  const pickMenu = (fn: (p: any) => void) => {
    const p = menuPost;
    setMenuPost(null);
    if (p) afterSheet(() => fn(p));
  };

  const menuIsAuthor = !!menuPost && String(menuPost.author?._id) === String(authUserId);

  return (
    <View style={{ paddingHorizontal: 16, marginTop: 8 }}>
      {/* Ô soạn bài */}
      {isMember ? (
        <KCard style={{ marginBottom: 12 }} pad={14}>
          <TouchableOpacity activeOpacity={0.8} onPress={() => setComposeOpen(true)} style={{ flexDirection: "row", alignItems: "center" }}>
            <KAvatar uri={authUser?.avatar} name={authorName(authUser)} size={44} />
            <Text style={{ flex: 1, marginLeft: 12, color: K.sub, fontSize: 15.5 }}>Chia sẻ điều gì đó với CLB…</Text>
          </TouchableOpacity>
          <View style={{ flexDirection: "row", marginTop: 12 }}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                setComposeOpen(true);
                afterSheet(pickImage);
              }}
              style={[styles.composeChip, { borderColor: K.line }]}
            >
              <Ionicons name="image-outline" size={18} color={K.accent} />
              <Text style={{ color: K.text, fontSize: 14, fontWeight: "700", marginLeft: 7 }}>Ảnh</Text>
            </TouchableOpacity>
          </View>
        </KCard>
      ) : (
        <KCard style={{ marginBottom: 12 }} pad={14}>
          <Text style={{ color: K.sub, fontSize: 14 }}>Tham gia câu lạc bộ để đăng bài và bình luận.</Text>
        </KCard>
      )}

      {items.map((p: any) => {
        const isAuthor = String(p.author?._id) === String(authUserId);
        return (
          <PostCard
            key={p._id}
            post={p}
            isMember={isMember}
            isAdminAuthor={adminIds.has(String(p.author?._id))}
            canMenu={isAuthor || canManage}
            onReact={onReact}
            onComments={onComments}
            onMenu={onMenu}
            onOpenImage={onOpenImage}
          />
        );
      })}

      {!isLoading && !isFetching && items.length === 0 ? (
        <KEmpty icon="chatbubbles-outline" title="Chưa có bài viết nào" subtitle={isMember ? "Hãy là người đầu tiên chia sẻ" : undefined} />
      ) : null}
      {isLoading ? <ActivityIndicator color={K.accent} style={{ marginVertical: 24 }} /> : null}

      {/* Soạn bài */}
      <KSheet
        visible={composeOpen}
        onClose={() => setComposeOpen(false)}
        title="Bài viết mới"
        footer={
          <View style={{ flexDirection: "row", gap: 10 }}>
            <KButton
              title={uploadingImg ? "Đang tải…" : "Ảnh"}
              icon="image-outline"
              variant="outline"
              size="lg"
              disabled={uploadingImg}
              onPress={pickImage}
            />
            <KButton title="Đăng bài" size="lg" flex loading={posting} disabled={uploadingImg} onPress={submit} />
          </View>
        }
      >
        <TextInput
          style={[fieldStyle, { minHeight: 120, paddingTop: 12, paddingBottom: 12, textAlignVertical: "top" }]}
          value={content}
          onChangeText={setContent}
          multiline
          placeholder="Chia sẻ điều gì đó với câu lạc bộ…"
          placeholderTextColor={K.muted}
        />
        {imageUrl ? (
          <View style={{ marginTop: 12, borderRadius: 14, overflow: "hidden", backgroundColor: K.cardAlt }}>
            <ExpoImage source={{ uri: normalizeUrl(imageUrl) }} style={{ width: "100%", height: 190 }} contentFit="cover" />
            <TouchableOpacity style={styles.removeImgBtn} onPress={() => setImageUrl("")} hitSlop={8}>
              <Ionicons name="close" size={17} color="#fff" />
            </TouchableOpacity>
          </View>
        ) : null}
      </KSheet>

      {/* Menu của một bài viết */}
      <KSheet visible={!!menuPost} onClose={() => setMenuPost(null)} title="Bài viết">
        {canManage ? (
          <KRow
            icon={menuPost?.pinned ? "pin-outline" : "pin"}
            title={menuPost?.pinned ? "Bỏ ghim" : "Ghim bài viết"}
            onPress={() => pickMenu(doPin)}
          />
        ) : null}
        {menuIsAuthor || canManage ? (
          <KRow icon="create-outline" title="Sửa bài viết" onPress={() => pickMenu(startEdit)} />
        ) : null}
        {menuIsAuthor || canManage ? (
          <KRow icon="trash-outline" title="Xoá bài viết" tone="red" last onPress={() => pickMenu(doDelete)} />
        ) : null}
      </KSheet>

      {/* Sửa bài viết */}
      <KSheet
        visible={!!editPost}
        onClose={() => setEditPost(null)}
        title="Sửa bài viết"
        footer={<KButton title="Lưu" size="lg" loading={savingEdit} onPress={saveEdit} />}
      >
        <TextInput
          style={[fieldStyle, { minHeight: 120, paddingTop: 12, paddingBottom: 12, textAlignVertical: "top" }]}
          value={editText}
          onChangeText={setEditText}
          multiline
          placeholderTextColor={K.muted}
        />
      </KSheet>

      {/* Bình luận */}
      <KSheet
        visible={!!commentsPostId}
        onClose={() => setCommentsPostId(null)}
        title="Bình luận"
        footer={
          isMember && commentsPostId ? (
            <CommentComposer clubId={clubId} postId={commentsPostId} />
          ) : undefined
        }
      >
        {commentsPostId ? (
          <CommentsList clubId={clubId} postId={commentsPostId} canManage={canManage} authUserId={authUserId} />
        ) : null}
      </KSheet>

      <Lightbox uri={preview} onClose={closePreview} />
    </View>
  );
}

const styles = StyleSheet.create({
  composeChip: {
    flexDirection: "row",
    alignItems: "center",
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
  },
  moreOverlay: {
    backgroundColor: "rgba(2,8,20,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  moreText: { color: "#fff", fontSize: 22, fontWeight: "800" },
  removeImgBtn: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  lightbox: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.94)",
    alignItems: "center",
    justifyContent: "center",
  },
  lightboxImg: { width: "100%", height: "82%" },
  lightboxClose: {
    position: "absolute",
    top: 54,
    right: 18,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
});
