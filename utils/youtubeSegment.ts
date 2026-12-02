// utils/youtubeSegment.ts — Video trận nằm trong một clip YouTube dài (live "xuyên suốt" nhiều trận): máy chủ đưa
// link nhúng YouTube kèm ?start=<giây>&end=<giây>. Link dạng đó được phát bằng trình phát "chỉ trận này" trên web
// (https://pickletour.vn/yt-player.html): thanh thời gian chỉ dài đúng trận, không tua ra ngoài, hết trận thì dừng.
// App nhúng trang đó trong WebView (baseUrl pickletour.vn) như mọi link nhúng khác.
const PLAYER_ORIGIN = "https://pickletour.vn";
const YT_EMBED_RE = /^https?:\/\/(?:www\.)?(?:youtube(?:-nocookie)?\.com)\/embed\/([A-Za-z0-9_-]{6,20})(?:[?#]|$)/i;

const param = (url: string, key: string) => {
  const m = new RegExp(`[?&]${key}=([^&#]*)`).exec(url);
  return m ? decodeURIComponent(m[1]) : "";
};

/** Link trình phát "chỉ trận này" cho link nhúng YouTube có cả start và end; "" nếu không áp dụng. */
export function youtubeSegmentPlayerUrl(
  embedUrl: unknown,
  opts: { autoplay?: boolean; fullscreenButton?: boolean; badge?: boolean; cut?: boolean } = {},
): string {
  const raw = String(embedUrl || "").trim();
  const m = YT_EMBED_RE.exec(raw);
  if (!m) return "";
  const s = Math.max(0, Math.floor(Number(param(raw, "start")) || 0));
  const e = Math.max(0, Math.floor(Number(param(raw, "end")) || 0));
  if (!e || e <= s + 5) return "";
  // pv = phiên bản trang trình phát (đổi khi sửa trang để WebView không dùng bản cũ trong bộ đệm).
  let url = `${PLAYER_ORIGIN}/yt-player.html?pv=5&v=${encodeURIComponent(m[1])}&s=${s}&e=${e}`;
  if (opts.autoplay === false || param(raw, "autoplay") === "0") url += "&autoplay=0";
  // App có nút toàn màn hình riêng (mở trang xem ngang) → ẩn nút của trang web.
  if (opts.fullscreenButton !== true) url += "&fs=0";
  // Trang xem ngang của app đã có thanh tiêu đề riêng → ẩn nhãn "Chỉ trận này" của trình phát.
  if (opts.badge === false) url += "&badge=0";
  // cut=1: app xử lý yêu cầu cắt highlight (components/highlight/HighlightCutModal.tsx) → trình phát hiện nút ✂.
  if (opts.cut) url += "&cut=1";
  return url;
}
