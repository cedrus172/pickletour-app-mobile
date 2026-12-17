// components/shop/ShopeeShopView.tsx — Gian hàng GOATWIN ở chế độ "Shopee": sản phẩm lấy từ shop Shopee
// (backend /api/shop/shopee qua Shopee Affiliate Open API), bấm sản phẩm → mở Shopee để đặt hàng.
import React, { useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { Image as ExpoImage } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@/components/ui/i18nText";
import type { ThemeTokens } from "@/hooks/useThemeTokens";
import { useGetShopeeProductsQuery } from "@/slices/shopApiSlice";
import { GW_RED, fmtVnd } from "@/components/shop/ShopUi";

export const SHOPEE_ORANGE = "#EE4D2D";

const SORTS = [
  { key: "", label: "Bán chạy" },
  { key: "discount", label: "Giảm nhiều" },
  { key: "asc", label: "Giá thấp" },
  { key: "desc", label: "Giá cao" },
];

const fmtSold = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(".", ",")}k` : String(n));

function openShopee(url?: string) {
  if (url) Linking.openURL(url).catch(() => {});
}

function ShopeeCard({ p, C, width }: { p: any; C: ThemeTokens; width: number }) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${p.name}, ${fmtVnd(p.price)}. Mở Shopee để đặt hàng`}
      onPress={() => openShopee(p.url)}
      style={({ pressed }) => [styles.card, { width, backgroundColor: C.card, borderColor: C.border, opacity: pressed ? 0.85 : 1 }]}
    >
      <View style={{ width: "100%", aspectRatio: 1, backgroundColor: "#fff" }}>
        {p.image ? <ExpoImage source={{ uri: p.image }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} /> : null}
        {p.discount ? (
          <View style={styles.discount}>
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 11.5 }}>-{p.discount}%</Text>
          </View>
        ) : null}
      </View>
      <View style={{ padding: 10, gap: 5, flex: 1 }}>
        <Text style={{ color: C.text, fontWeight: "700", fontSize: 13.5, minHeight: 36 }} numberOfLines={2}>
          {p.name}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: 6 }}>
          <Text style={{ color: GW_RED, fontWeight: "900", fontSize: 15 }}>
            {fmtVnd(p.price)}
            {p.priceMax ? <Text style={{ color: GW_RED, fontWeight: "700", fontSize: 12 }}> – {fmtVnd(p.priceMax)}</Text> : null}
          </Text>
          {p.compareAtPrice > p.price && !p.priceMax ? (
            <Text style={{ color: C.sub, fontSize: 11.5, textDecorationLine: "line-through" }}>{fmtVnd(p.compareAtPrice)}</Text>
          ) : null}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: "auto" }}>
          {p.rating ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
              <Ionicons name="star" size={11} color="#F5A524" />
              <Text style={{ color: C.sub, fontSize: 11.5 }}>{Number(p.rating).toFixed(1)}</Text>
            </View>
          ) : null}
          {p.sales ? <Text style={{ color: C.sub, fontSize: 11.5 }}>Đã bán {fmtSold(p.sales)}</Text> : null}
        </View>
        <View style={[styles.buy, { backgroundColor: SHOPEE_ORANGE }]}>
          <Ionicons name="bag-handle" size={13} color="#fff" />
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 12.5 }}>Mua trên Shopee</Text>
        </View>
      </View>
    </Pressable>
  );
}

export default function ShopeeShopView({ shop, C }: { shop: any; C: ThemeTokens }) {
  const { width } = useWindowDimensions();
  const [sort, setSort] = useState("");
  const { data, isFetching, isLoading, refetch } = useGetShopeeProductsQuery(undefined);
  const shopUrl: string = data?.shopUrl || shop?.shopeeUrl || "https://shopee.vn/goatwin1";
  const cardW = Math.floor((Math.min(width, 720) - 16 * 2 - 12) / 2);

  const products: any[] = useMemo(() => {
    const list = [...(data?.products || [])];
    if (sort === "asc") list.sort((a, b) => a.price - b.price);
    else if (sort === "desc") list.sort((a, b) => b.price - a.price);
    else if (sort === "discount") list.sort((a, b) => (b.discount || 0) - (a.discount || 0));
    return list;
  }, [data?.products, sort]);

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 30, gap: 14, maxWidth: 720, width: "100%", alignSelf: "center" }}
      refreshControl={<RefreshControl refreshing={isFetching && !isLoading} onRefresh={refetch} tintColor={C.primary} />}
    >
      {shop.heroImage ? (
        <View style={styles.heroImgBox}>
          <ExpoImage source={{ uri: shop.heroImage }} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="left center" transition={200} />
          <View style={styles.heroCopy}>
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 14.5 }} numberOfLines={2}>
              {shop.partnerText}
            </Text>
            <Text style={{ color: "rgba(255,255,255,0.85)", fontSize: 11.5 }} numberOfLines={2}>
              Đặt hàng & thanh toán an toàn trên Shopee
            </Text>
          </View>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Mở gian hàng GOATWIN trên Shopee"
        onPress={() => openShopee(shopUrl)}
        style={({ pressed }) => [styles.shopBtn, { opacity: pressed ? 0.85 : 1 }]}
      >
        <Ionicons name="storefront" size={18} color="#fff" />
        <Text style={{ color: "#fff", fontWeight: "900", fontSize: 14.5, flex: 1 }}>Xem cả gian hàng GOATWIN trên Shopee</Text>
        <Ionicons name="open-outline" size={17} color="#fff" />
      </Pressable>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {SORTS.map((s) => {
          const on = sort === s.key;
          return (
            <Pressable
              key={s.key || "top"}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => setSort(s.key)}
              style={[styles.cat, { borderColor: on ? SHOPEE_ORANGE : C.border, backgroundColor: on ? SHOPEE_ORANGE : "transparent" }]}
            >
              <Text style={{ color: on ? "#fff" : C.text, fontWeight: "700", fontSize: 13.5 }}>{s.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {isLoading ? (
        <ActivityIndicator color={C.primary} style={{ marginTop: 30 }} />
      ) : products.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          {products.map((p) => (
            <ShopeeCard key={p.id} p={p} C={C} width={cardW} />
          ))}
        </View>
      ) : (
        <Text style={{ color: C.sub, textAlign: "center", marginTop: 30 }}>
          Chưa tải được sản phẩm. Bấm nút phía trên để xem gian hàng trên Shopee.
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  discount: { position: "absolute", top: 8, left: 8, backgroundColor: SHOPEE_ORANGE, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  buy: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, height: 30, borderRadius: 9, marginTop: 4 },
  heroImgBox: { aspectRatio: 2.56, borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: "rgba(225,29,42,0.55)", backgroundColor: "#0A0A0E", justifyContent: "center" },
  heroCopy: { position: "absolute", left: "44%", right: 10, gap: 6 },
  shopBtn: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, height: 48, borderRadius: 14, backgroundColor: SHOPEE_ORANGE },
  cat: { paddingHorizontal: 16, height: 36, borderRadius: 18, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
