// slices/highlightApiSlice.js — Cắt highlight từ video trận (YouTube của giải). Backend: /api/highlights.
import { apiSlice, BASE_URL } from "./apiSlice";

export const highlightApiSlice = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    createHighlightClip: builder.mutation({
      query: (body) => ({ url: "/api/highlights", method: "POST", body }),
    }),
    getHighlightClip: builder.query({
      query: (id) => ({ url: `/api/highlights/${id}` }),
    }),
    listMyHighlightClips: builder.query({
      query: () => ({ url: "/api/highlights/mine" }),
    }),
    deleteHighlightClip: builder.mutation({
      query: (id) => ({ url: `/api/highlights/${id}`, method: "DELETE" }),
    }),
  }),
  overrideExisting: false,
});

export const {
  useCreateHighlightClipMutation,
  useGetHighlightClipQuery,
  useListMyHighlightClipsQuery,
  useDeleteHighlightClipMutation,
} = highlightApiSlice;

/** Link tải tuyệt đối (máy chủ trả /api/highlights/:id/download?t=…). */
export const highlightFileUrl = (downloadUrl, inline = false) =>
  downloadUrl ? `${String(BASE_URL || "").replace(/\/+$/, "")}${downloadUrl}${inline ? "&inline=1" : ""}` : "";
