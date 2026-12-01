// components/clubs/ClubGalleryRN.tsx — tab "Ảnh"
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  StyleSheet,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { useSelector } from "react-redux";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { Image as ExpoImage } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { normalizeUrl } from "@/utils/normalizeUri";
import { useUploadAvatarMutation } from "@/slices/uploadApiSlice";
import {
  useListPhotosQuery,
  useAddPhotosMutation,
  useDeletePhotoMutation,
} from "@/slices/clubsApiSlice";
import { KButton, KEmpty, KSectionTitle, useClubKit } from "./kit";

const getApiErrMsg = (e: any) =>
  e?.data?.message ||
  e?.error ||
  (typeof e?.data === "string" ? e.data : "Có lỗi xảy ra.");
const pickUrl = (res: any) =>
  res?.url || res?.secure_url || res?.data?.url || res?.path || "";

const GAP = 6;
const COLS = 3;

export default function ClubGalleryRN({
  club,
  canManage,
}: {
  club: any;
  canManage: boolean;
}) {
  const { K } = useClubKit();
  // Ô ảnh theo bề rộng hiện tại (màn rộng thêm cột) thay vì đo một lần lúc khởi động
  const { width: winW } = useWindowDimensions();
  const cols = winW >= 840 ? 6 : winW >= 600 ? 5 : COLS;
  const cell = Math.floor((Math.min(winW, 1040) - 32 - GAP * (cols - 1)) / cols);
  const clubId = club?._id;
  const isMember = !!club?._my?.isMember;
  const authUserId = useSelector((s: any) => s.auth?.userInfo?._id);

  const { data, isLoading } = useListPhotosQuery({ id: clubId }, { skip: !clubId });
  const [uploadAvatar, { isLoading: uploading }] = useUploadAvatarMutation();
  const [addPhotos, { isLoading: adding }] = useAddPhotosMutation();
  const [deletePhoto] = useDeletePhotoMutation();
  const [preview, setPreview] = useState<string | null>(null);

  const items: any[] = data?.items || [];
  const busy = uploading || adding;

  const pickAndUpload = async () => {
    if (Platform.OS !== "android") {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return;
    }
    const rs = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.9,
      allowsMultipleSelection: true,
      selectionLimit: 10,
    });
    if (rs.canceled || !rs.assets?.length) return;
    try {
      const urls: string[] = [];
      for (const asset of rs.assets) {
        const file: any = {
          uri: asset.uri,
          name: (asset as any).fileName || `photo-${Date.now()}.jpg`,
          type: asset.mimeType || "image/jpeg",
        };
        const res: any = await uploadAvatar(file).unwrap();
        const url = pickUrl(res);
        if (url) urls.push(url);
      }
      if (urls.length) {
        await addPhotos({ id: clubId, photos: urls.map((u) => ({ url: u })) }).unwrap();
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else Alert.alert("Lỗi", "Tải ảnh thất bại.");
    } catch (e) {
      Alert.alert("Lỗi", getApiErrMsg(e));
    }
  };

  const remove = (p: any) =>
    Alert.alert("Xoá ảnh", "Xoá ảnh này?", [
      { text: "Huỷ", style: "cancel" },
      {
        text: "Xoá",
        style: "destructive",
        onPress: async () => {
          try {
            await deletePhoto({ id: clubId, photoId: p._id }).unwrap();
          } catch (e) {
            Alert.alert("Lỗi", getApiErrMsg(e));
          }
        },
      },
    ]);

  return (
    <View style={{ paddingHorizontal: 16, marginTop: 8 }}>
      <KSectionTitle title="Thư viện ảnh" count={items.length || undefined} />

      {isMember ? (
        <KButton
          title={busy ? "Đang tải ảnh lên…" : "Thêm ảnh"}
          icon="images-outline"
          variant="outline"
          disabled={busy}
          onPress={pickAndUpload}
          style={{ marginBottom: 12 }}
        />
      ) : null}

      {isLoading ? (
        <ActivityIndicator color={K.accent} style={{ marginVertical: 24 }} />
      ) : items.length === 0 ? (
        <KEmpty
          icon="images-outline"
          title="Chưa có ảnh nào"
          subtitle={isMember ? "Thêm ảnh buổi tập, giải đấu của CLB" : undefined}
        />
      ) : (
        <View style={styles.grid}>
          {items.map((p: any) => {
            const canDel = String(p.uploadedBy?._id) === String(authUserId) || canManage;
            return (
              <View key={p._id} style={{ width: cell, height: cell }}>
                <TouchableOpacity
                  activeOpacity={0.9}
                  onPress={() => setPreview(p.url)}
                  style={[styles.thumbWrap, { backgroundColor: K.cardAlt }]}
                >
                  <ExpoImage
                    source={{ uri: normalizeUrl(p.url) }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    transition={150}
                  />
                </TouchableOpacity>
                {canDel ? (
                  <TouchableOpacity style={styles.delBtn} onPress={() => remove(p)} hitSlop={6}>
                    <Ionicons name="close" size={14} color="#fff" />
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      <Modal
        visible={!!preview}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setPreview(null)}
      >
        <View style={styles.lightbox}>
          {preview ? (
            <ExpoImage source={{ uri: normalizeUrl(preview) }} style={styles.lightboxImg} contentFit="contain" />
          ) : null}
          <TouchableOpacity style={styles.lightboxClose} onPress={() => setPreview(null)} hitSlop={12}>
            <Ionicons name="close" size={26} color="#fff" />
          </TouchableOpacity>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  thumbWrap: { flex: 1, borderRadius: 12, overflow: "hidden" },
  delBtn: {
    position: "absolute",
    top: 5,
    right: 5,
    width: 22,
    height: 22,
    borderRadius: 11,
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
