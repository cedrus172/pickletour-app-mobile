// slices/clubBillsApiSlice.js — Hoá đơn sân gửi cho CLB (CLB duyệt → ghi chi vào quỹ → QR chuyển khoản)
import { apiSlice } from "./apiSlice";

export const clubBillsApiSlice = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    // { items: [{ _id, code, total, items, serviceItems, createdAt, venue, clubBill, qrUrl, bank, memo }], pendingCount, canManage }
    listClubBills: builder.query({
      query: ({ id, status }) => ({
        url: `/api/clubs/${id}/bills`,
        params: status ? { status } : undefined,
      }),
      providesTags: (res, err, { id }) => [{ type: "ClubFinance", id: `BILLS-${id}` }],
    }),
    approveClubBill: builder.mutation({
      query: ({ id, saleId }) => ({ url: `/api/clubs/${id}/bills/${saleId}/approve`, method: "POST" }),
      // duyệt → sinh giao dịch chi trong quỹ nên làm mới cả quỹ
      invalidatesTags: (res, err, { id }) => [
        { type: "ClubFinance", id: `BILLS-${id}` },
        { type: "ClubFinance", id },
        { type: "Club", id: `TODO-${id}` }, // thẻ "Cần xử lý" ở trang CLB
      ],
    }),
    rejectClubBill: builder.mutation({
      query: ({ id, saleId, reason }) => ({
        url: `/api/clubs/${id}/bills/${saleId}/reject`,
        method: "POST",
        body: { reason },
      }),
      invalidatesTags: (res, err, { id }) => [
        { type: "ClubFinance", id: `BILLS-${id}` },
        { type: "ClubFinance", id },
        { type: "Club", id: `TODO-${id}` }, // thẻ "Cần xử lý" ở trang CLB
      ],
    }),
  }),
  overrideExisting: false,
});

export const {
  useListClubBillsQuery,
  useApproveClubBillMutation,
  useRejectClubBillMutation,
} = clubBillsApiSlice;
