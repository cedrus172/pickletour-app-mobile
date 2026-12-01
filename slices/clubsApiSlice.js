// src/slices/clubsApiSlice.js
import { apiSlice } from "./apiSlice";

export const clubsApiSlice = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    listClubs: builder.query({
      query: (params = {}) => ({
        url: "/api/clubs",
        params,
      }),
      providesTags: (res) =>
        res?.items
          ? [
              ...res.items.map((c) => ({ type: "Club", id: c._id })),
              { type: "Club", id: "LIST" },
            ]
          : [{ type: "Club", id: "LIST" }],
    }),

    getClub: builder.query({
      query: (id) => `/api/clubs/${id}`,
      providesTags: (res, err, id) => [{ type: "Club", id }],
    }),

    createClub: builder.mutation({
      query: (body) => ({ url: "/api/clubs", method: "POST", body }),
      invalidatesTags: [{ type: "Club", id: "LIST" }],
    }),

    updateClub: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/api/clubs/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "Club", id }],
    }),

    listMembers: builder.query({
      query: ({ id, params = {} }) => ({
        url: `/api/clubs/${id}/members`,
        params,
      }),
      providesTags: (res, err, { id }) => [{ type: "ClubMember", id }],
    }),

    addMember: builder.mutation({
      query: ({ id, userId, nickname, role = "member" }) => ({
        url: `/api/clubs/${id}/members`,
        method: "POST",
        body: userId ? { userId, role } : { nickname, role }, // 👈 hỗ trợ nickname
      }),
      // thêm xong: làm mới danh sách thành viên + số thành viên ở trang CLB
      invalidatesTags: (res, err, { id }) => [
        { type: "ClubMember", id },
        { type: "ClubMember", id: `INVITES-${id}` },
        { type: "Club", id },
      ],
    }),

    setRole: builder.mutation({
      query: ({ id, userId, role }) => ({
        url: `/api/clubs/${id}/members/${userId}/role`,
        method: "PATCH",
        body: { role },
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubMember", id }],
    }),

    kickMember: builder.mutation({
      query: ({ id, userId }) => ({
        url: `/api/clubs/${id}/members/${userId}`,
        method: "DELETE",
      }),
      invalidatesTags: (res, err, { id }) => [
        { type: "ClubMember", id },
        { type: "Club", id },
      ],
    }),

    leaveClub: builder.mutation({
      query: ({ id }) => ({
        url: `/api/clubs/${id}/members/me`,
        method: "DELETE",
      }),
      invalidatesTags: (res, err, { id }) => [
        { type: "ClubMember", id },
        { type: "Club", id },
      ],
    }),

    banMember: builder.mutation({
      query: ({ id, userId }) => ({
        url: `/api/clubs/${id}/members/${userId}/ban`,
        method: "POST",
      }),
      invalidatesTags: (res, err, { id }) => [
        { type: "ClubMember", id },
        { type: "Club", id },
      ],
    }),
    unbanMember: builder.mutation({
      query: ({ id, userId }) => ({
        url: `/api/clubs/${id}/members/${userId}/unban`,
        method: "POST",
      }),
      invalidatesTags: (res, err, { id }) => [
        { type: "ClubMember", id },
        { type: "Club", id },
      ],
    }),

    // Join flow
    requestJoin: builder.mutation({
      query: ({ id, message }) => ({
        url: `/api/clubs/${id}/join`,
        method: "POST",
        body: { message },
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "Club", id }],
    }),

    cancelJoin: builder.mutation({
      query: ({ id }) => ({ url: `/api/clubs/${id}/join`, method: "DELETE" }),
      invalidatesTags: (res, err, { id }) => [{ type: "Club", id }],
    }),

    listJoinRequests: builder.query({
      query: ({ id, params = {} }) => ({
        url: `/api/clubs/${id}/join-requests`,
        params,
      }),
      providesTags: (res, err, { id }) => [{ type: "JoinRequest", id }],
    }),

    acceptJoin: builder.mutation({
      query: ({ id, reqId }) => ({
        url: `/api/clubs/${id}/join-requests/${reqId}/accept`,
        method: "POST",
      }),
      invalidatesTags: (res, err, { id }) => [
        { type: "JoinRequest", id },
        { type: "ClubMember", id },
        { type: "Club", id },
      ],
    }),

    rejectJoin: builder.mutation({
      query: ({ id, reqId }) => ({
        url: `/api/clubs/${id}/join-requests/${reqId}/reject`,
        method: "POST",
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "JoinRequest", id }],
    }),
    // EVENTS
    listEvents: builder.query({
      query: ({ id, page = 1, limit = 20, from, to }) => {
        const p = new URLSearchParams({ page, limit });
        if (from) p.set("from", from);
        if (to) p.set("to", to);
        return { url: `/api/clubs/${id}/events?${p.toString()}` };
      },
      providesTags: (res, err, { id }) => [{ type: "ClubEvent", id }],
    }),
    // tên riêng: tránh trùng createEvent/updateEvent của slices/eventsApiSlice.js (sự kiện sân)
    createClubEvent: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/api/clubs/${id}/events`,
        method: "POST",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubEvent", id }],
    }),
    updateClubEvent: builder.mutation({
      query: ({ id, eventId, ...body }) => ({
        url: `/api/clubs/${id}/events/${eventId}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubEvent", id }],
    }),
    deleteEvent: builder.mutation({
      query: ({ id, eventId }) => ({
        url: `/api/clubs/${id}/events/${eventId}`,
        method: "DELETE",
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubEvent", id }],
    }),
    rsvpEvent: builder.mutation({
      query: ({ id, eventId, status }) => ({
        url: `/api/clubs/${id}/events/${eventId}/rsvp`,
        method: "POST",
        body: { status }, // "going" | "not_going" | "none"
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubEvent", id }],
    }),
    listEventAttendees: builder.query({
      query: ({ id, eventId }) => ({
        url: `/api/clubs/${id}/events/${eventId}/attendees`,
      }),
      providesTags: (res, err, { id }) => [{ type: "ClubEvent", id }],
    }),
    // .ics chỉ cần dùng <a href>, không cần mutation. Nhưng nếu muốn tải blob:
    downloadEventIcs: builder.query({
      query: ({ id, eventId }) => ({
        url: `/api/clubs/${id}/events/${eventId}/ics`,
        responseHandler: (res) => res.blob(),
      }),
    }),

    // ANNOUNCEMENTS
    listAnnouncements: builder.query({
      query: ({ id, page = 1, limit = 10 }) => ({
        url: `/api/clubs/${id}/announcements?page=${page}&limit=${limit}`,
      }),
      providesTags: (res, err, { id }) => [{ type: "ClubAnnouncement", id }],
    }),
    createAnnouncement: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/api/clubs/${id}/announcements`,
        method: "POST",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubAnnouncement", id }],
    }),
    updateAnnouncement: builder.mutation({
      query: ({ id, postId, ...body }) => ({
        url: `/api/clubs/${id}/announcements/${postId}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubAnnouncement", id }],
    }),
    deleteAnnouncement: builder.mutation({
      query: ({ id, postId }) => ({
        url: `/api/clubs/${id}/announcements/${postId}`,
        method: "DELETE",
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubAnnouncement", id }],
    }),

    // POLLS
    listPolls: builder.query({
      query: ({ id, page = 1, limit = 10 }) => ({
        url: `/api/clubs/${id}/polls?page=${page}&limit=${limit}`,
      }),
      providesTags: (res, err, { id }) => [{ type: "ClubPoll", id }],
    }),
    createPoll: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/api/clubs/${id}/polls`,
        method: "POST",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubPoll", id }],
    }),
    votePoll: builder.mutation({
      query: ({ id, pollId, optionIds }) => ({
        url: `/api/clubs/${id}/polls/${pollId}/vote`,
        method: "POST",
        body: { optionIds },
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubPoll", id }],
    }),
    closePoll: builder.mutation({
      query: ({ id, pollId }) => ({
        url: `/api/clubs/${id}/polls/${pollId}/close`,
        method: "POST",
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubPoll", id }],
    }),
    deletePoll: builder.mutation({
      query: ({ id, pollId }) => ({
        url: `/api/clubs/${id}/polls/${pollId}`,
        method: "DELETE",
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubPoll", id }],
    }),

    // DISCUSSION (tường thảo luận)
    listPosts: builder.query({
      query: ({ id, page = 1, limit = 20 }) => ({
        url: `/api/clubs/${id}/posts?page=${page}&limit=${limit}`,
      }),
      providesTags: (res, err, { id }) => [{ type: "ClubPost", id }],
    }),
    createPost: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/api/clubs/${id}/posts`,
        method: "POST",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubPost", id }],
    }),
    updatePost: builder.mutation({
      query: ({ id, postId, ...body }) => ({
        url: `/api/clubs/${id}/posts/${postId}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubPost", id }],
    }),
    deletePost: builder.mutation({
      query: ({ id, postId }) => ({
        url: `/api/clubs/${id}/posts/${postId}`,
        method: "DELETE",
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubPost", id }],
    }),
    reactPost: builder.mutation({
      query: ({ id, postId }) => ({
        url: `/api/clubs/${id}/posts/${postId}/react`,
        method: "POST",
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubPost", id }],
    }),
    listPostComments: builder.query({
      query: ({ id, postId, page = 1, limit = 50 }) => ({
        url: `/api/clubs/${id}/posts/${postId}/comments?page=${page}&limit=${limit}`,
      }),
      providesTags: (res, err, { postId }) => [
        { type: "ClubPostComment", id: postId },
      ],
    }),
    createPostComment: builder.mutation({
      query: ({ id, postId, content }) => ({
        url: `/api/clubs/${id}/posts/${postId}/comments`,
        method: "POST",
        body: { content },
      }),
      invalidatesTags: (res, err, { id, postId }) => [
        { type: "ClubPostComment", id: postId },
        { type: "ClubPost", id },
      ],
    }),
    deletePostComment: builder.mutation({
      query: ({ id, postId, commentId }) => ({
        url: `/api/clubs/${id}/posts/${postId}/comments/${commentId}`,
        method: "DELETE",
      }),
      invalidatesTags: (res, err, { id, postId }) => [
        { type: "ClubPostComment", id: postId },
        { type: "ClubPost", id },
      ],
    }),

    // GALLERY (thư viện ảnh)
    listPhotos: builder.query({
      query: ({ id, page = 1, limit = 40 }) => ({
        url: `/api/clubs/${id}/photos?page=${page}&limit=${limit}`,
      }),
      providesTags: (res, err, { id }) => [{ type: "ClubPhoto", id }],
    }),
    addPhotos: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/api/clubs/${id}/photos`,
        method: "POST",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubPhoto", id }],
    }),
    deletePhoto: builder.mutation({
      query: ({ id, photoId }) => ({
        url: `/api/clubs/${id}/photos/${photoId}`,
        method: "DELETE",
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubPhoto", id }],
    }),

    // FINANCE (quỹ thu/chi)
    listTransactions: builder.query({
      query: ({ id, page = 1, limit = 30, type, category, from, to, member }) => {
        const p = new URLSearchParams({ page, limit });
        if (type) p.set("type", type);
        if (category) p.set("category", category);
        if (from) p.set("from", from);
        if (to) p.set("to", to);
        if (member) p.set("member", member);
        return { url: `/api/clubs/${id}/finance/transactions?${p.toString()}` };
      },
      providesTags: (res, err, { id }) => [{ type: "ClubFinance", id }],
    }),
    financeSummary: builder.query({
      query: ({ id, from, to }) => {
        const p = new URLSearchParams();
        if (from) p.set("from", from);
        if (to) p.set("to", to);
        const qs = p.toString();
        return { url: `/api/clubs/${id}/finance/summary${qs ? `?${qs}` : ""}` };
      },
      providesTags: (res, err, { id }) => [{ type: "ClubFinance", id }],
    }),
    createTransaction: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/api/clubs/${id}/finance/transactions`,
        method: "POST",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubFinance", id }],
    }),
    updateTransaction: builder.mutation({
      query: ({ id, txId, ...body }) => ({
        url: `/api/clubs/${id}/finance/transactions/${txId}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubFinance", id }],
    }),
    deleteTransaction: builder.mutation({
      query: ({ id, txId }) => ({
        url: `/api/clubs/${id}/finance/transactions/${txId}`,
        method: "DELETE",
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubFinance", id }],
    }),

    // DUES (phí hội viên)
    getDuesConfig: builder.query({
      query: ({ id }) => ({ url: `/api/clubs/${id}/dues/config` }),
      providesTags: (res, err, { id }) => [{ type: "ClubDues", id }],
    }),
    setDuesConfig: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/api/clubs/${id}/dues/config`,
        method: "PUT",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubDues", id }],
    }),
    getDuesPeriod: builder.query({
      query: ({ id, key }) => ({ url: `/api/clubs/${id}/dues/period?key=${encodeURIComponent(key)}` }),
      providesTags: (res, err, { id }) => [{ type: "ClubDues", id }],
    }),
    getMyDues: builder.query({
      query: ({ id }) => ({ url: `/api/clubs/${id}/dues/my` }),
      providesTags: (res, err, { id }) => [{ type: "ClubDues", id }],
    }),
    payDues: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/api/clubs/${id}/dues/pay`,
        method: "POST",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [
        { type: "ClubDues", id },
        { type: "ClubFinance", id },
      ],
    }),
    unpayDues: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/api/clubs/${id}/dues/pay`,
        method: "DELETE",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [
        { type: "ClubDues", id },
        { type: "ClubFinance", id },
      ],
    }),

    // SESSIONS (buổi tập + điểm danh)
    listSessions: builder.query({
      query: ({ id, page = 1, limit = 40 }) => ({
        url: `/api/clubs/${id}/sessions?page=${page}&limit=${limit}`,
      }),
      providesTags: (res, err, { id }) => [{ type: "ClubSession", id }],
    }),
    createSession: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/api/clubs/${id}/sessions`,
        method: "POST",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubSession", id }],
    }),
    updateSession: builder.mutation({
      query: ({ id, sessionId, ...body }) => ({
        url: `/api/clubs/${id}/sessions/${sessionId}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubSession", id }],
    }),
    deleteSession: builder.mutation({
      query: ({ id, sessionId }) => ({
        url: `/api/clubs/${id}/sessions/${sessionId}`,
        method: "DELETE",
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubSession", id }],
    }),
    checkinSession: builder.mutation({
      query: ({ id, sessionId, member }) => ({
        url: `/api/clubs/${id}/sessions/${sessionId}/checkin`,
        method: "POST",
        body: member ? { member } : {},
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubSession", id }],
    }),
    listSessionAttendance: builder.query({
      query: ({ id, sessionId }) => ({
        url: `/api/clubs/${id}/sessions/${sessionId}/attendance`,
      }),
      providesTags: (res, err, { id }) => [{ type: "ClubSession", id }],
    }),
    sessionStats: builder.query({
      query: ({ id }) => ({ url: `/api/clubs/${id}/sessions/stats` }),
      providesTags: (res, err, { id }) => [{ type: "ClubSession", id }],
    }),

    // MATCHES (BXH nội bộ)
    listMatches: builder.query({
      query: ({ id, page = 1, limit = 30 }) => ({
        url: `/api/clubs/${id}/matches?page=${page}&limit=${limit}`,
      }),
      providesTags: (res, err, { id }) => [{ type: "ClubMatch", id }],
    }),
    createMatch: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/api/clubs/${id}/matches`,
        method: "POST",
        body,
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubMatch", id }],
    }),
    deleteMatch: builder.mutation({
      query: ({ id, matchId }) => ({
        url: `/api/clubs/${id}/matches/${matchId}`,
        method: "DELETE",
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubMatch", id }],
    }),
    clubLeaderboard: builder.query({
      query: ({ id }) => ({ url: `/api/clubs/${id}/matches/leaderboard` }),
      providesTags: (res, err, { id }) => [{ type: "ClubMatch", id }],
    }),

    // ===== TÍNH NĂNG MỚI (giao diện CLB mới) =====
    // Gợi ý người dùng khi thêm thành viên (quản trị): biệt danh / họ tên / số điện thoại
    // → { items: [{ _id, nickname, name, avatar, province, rating, phoneMasked, status }] }
    suggestMembers: builder.query({
      query: ({ id, q }) => ({
        url: `/api/clubs/${id}/members/suggest`,
        params: { q },
      }),
      keepUnusedDataFor: 30,
      providesTags: (res, err, { id }) => [{ type: "ClubMember", id }],
    }),

    // Mời bằng liên kết / mã QR → { code, url }
    getClubInvite: builder.query({
      query: ({ id }) => ({ url: `/api/clubs/${id}/invite` }),
      providesTags: (res, err, { id }) => [{ type: "Club", id: `INVITE-${id}` }],
    }),
    resetClubInvite: builder.mutation({
      query: ({ id }) => ({ url: `/api/clubs/${id}/invite/reset`, method: "POST" }),
      invalidatesTags: (res, err, { id }) => [{ type: "Club", id: `INVITE-${id}` }],
    }),
    // Vào CLB bằng mã mời (nhận cả mã trần lẫn liên kết có ?invite=…) → { clubId, joined }
    joinClubByCode: builder.mutation({
      query: ({ code }) => ({
        url: "/api/clubs/join-by-code",
        method: "POST",
        body: { code },
      }),
      invalidatesTags: (res) => [
        { type: "Club", id: "LIST" },
        ...(res?.clubId
          ? [
              { type: "Club", id: res.clubId },
              { type: "ClubMember", id: res.clubId },
            ]
          : []),
      ],
    }),

    // Đăng ký / huỷ suất buổi tập → { registered, registeredCount } (đầy suất: 409)
    registerSession: builder.mutation({
      query: ({ id, sessionId }) => ({
        url: `/api/clubs/${id}/sessions/${sessionId}/register`,
        method: "POST",
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubSession", id }],
    }),
    unregisterSession: builder.mutation({
      query: ({ id, sessionId }) => ({
        url: `/api/clubs/${id}/sessions/${sessionId}/register`,
        method: "DELETE",
      }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubSession", id }],
    }),

    // Nhắc đóng phí kỳ { key } → { sent }
    remindDues: builder.mutation({
      query: ({ id, key }) => ({
        url: `/api/clubs/${id}/dues/remind`,
        method: "POST",
        body: { key },
      }),
    }),

    // QR chuyển khoản quỹ CLB → { qrUrl, bankShortName, bankAccountNumber, bankAccountName } (404 nếu chưa cấu hình)
    getClubFundQr: builder.query({
      query: ({ id, amount, memo }) => {
        const params = {};
        if (amount) params.amount = amount;
        if (memo) params.memo = memo;
        return { url: `/api/clubs/${id}/finance/qr`, params };
      },
      providesTags: (res, err, { id }) => [{ type: "Club", id }],
    }),

    // Việc cần xử lý của quản trị → { pendingJoinRequests, unpaidDues, pendingBills }
    // ── Lời mời vào CLB (tài khoản thường thêm thành viên → người được mời phải đồng ý) ──
    listClubInvites: builder.query({
      query: ({ id }) => ({ url: `/api/clubs/${id}/invites` }),
      providesTags: (res, err, { id }) => [{ type: "ClubMember", id: `INVITES-${id}` }],
    }),
    cancelClubInvite: builder.mutation({
      query: ({ id, inviteId }) => ({ url: `/api/clubs/${id}/invites/${inviteId}`, method: "DELETE" }),
      invalidatesTags: (res, err, { id }) => [{ type: "ClubMember", id: `INVITES-${id}` }],
    }),
    listMyClubInvites: builder.query({
      query: () => ({ url: `/api/clubs/invites/mine` }),
      providesTags: [{ type: "Club", id: "MY-INVITES" }],
    }),
    acceptClubInvite: builder.mutation({
      query: ({ inviteId }) => ({ url: `/api/clubs/invites/${inviteId}/accept`, method: "POST" }),
      invalidatesTags: (res) => [
        { type: "Club", id: "MY-INVITES" },
        { type: "Club", id: "LIST" },
        ...(res?.clubId ? [{ type: "Club", id: res.clubId }, { type: "ClubMember", id: res.clubId }] : []),
      ],
    }),
    declineClubInvite: builder.mutation({
      query: ({ inviteId }) => ({ url: `/api/clubs/invites/${inviteId}/decline`, method: "POST" }),
      invalidatesTags: (res, err, arg) => [
        { type: "Club", id: "MY-INVITES" },
        ...(arg?.clubId ? [{ type: "Club", id: arg.clubId }] : []),
      ],
    }),

    getClubTodo: builder.query({
      query: ({ id }) => ({ url: `/api/clubs/${id}/todo` }),
      providesTags: (res, err, { id }) => [
        { type: "JoinRequest", id },
        { type: "ClubDues", id },
        { type: "Club", id: `TODO-${id}` },
      ],
    }),
  }),
  overrideExisting: false,
});

export const {
  useListClubsQuery,
  useGetClubQuery,
  useCreateClubMutation,
  useUpdateClubMutation,
  useListMembersQuery,
  useAddMemberMutation,
  useSetRoleMutation,
  useKickMemberMutation,
  useBanMemberMutation,
  useUnbanMemberMutation,
  useLeaveClubMutation,
  useRequestJoinMutation,
  useCancelJoinMutation,
  useListJoinRequestsQuery,
  useAcceptJoinMutation,
  useRejectJoinMutation,
  // events
  useListEventsQuery,
  useCreateClubEventMutation,
  useUpdateClubEventMutation,
  useDeleteEventMutation,
  useRsvpEventMutation,
  useListEventAttendeesQuery,
  useDownloadEventIcsQuery,

  // announcements
  useListAnnouncementsQuery,
  useCreateAnnouncementMutation,
  useUpdateAnnouncementMutation,
  useDeleteAnnouncementMutation,

  // polls
  useListPollsQuery,
  useCreatePollMutation,
  useVotePollMutation,
  useClosePollMutation,
  useDeletePollMutation,

  // discussion
  useListPostsQuery,
  useCreatePostMutation,
  useUpdatePostMutation,
  useDeletePostMutation,
  useReactPostMutation,
  useListPostCommentsQuery,
  useCreatePostCommentMutation,
  useDeletePostCommentMutation,

  // gallery
  useListPhotosQuery,
  useAddPhotosMutation,
  useDeletePhotoMutation,

  // finance
  useListTransactionsQuery,
  useFinanceSummaryQuery,
  useCreateTransactionMutation,
  useUpdateTransactionMutation,
  useDeleteTransactionMutation,

  // dues
  useGetDuesConfigQuery,
  useSetDuesConfigMutation,
  useGetDuesPeriodQuery,
  useGetMyDuesQuery,
  usePayDuesMutation,
  useUnpayDuesMutation,

  // sessions
  useListSessionsQuery,
  useCreateSessionMutation,
  useUpdateSessionMutation,
  useDeleteSessionMutation,
  useCheckinSessionMutation,
  useListSessionAttendanceQuery,
  useSessionStatsQuery,

  // matches
  useListMatchesQuery,
  useCreateMatchMutation,
  useDeleteMatchMutation,
  useClubLeaderboardQuery,

  // tính năng mới
  useSuggestMembersQuery,
  useLazySuggestMembersQuery,
  useGetClubInviteQuery,
  useResetClubInviteMutation,
  useJoinClubByCodeMutation,
  useRegisterSessionMutation,
  useUnregisterSessionMutation,
  useRemindDuesMutation,
  useGetClubFundQrQuery,
  useGetClubTodoQuery,
  useListClubInvitesQuery,
  useCancelClubInviteMutation,
  useListMyClubInvitesQuery,
  useAcceptClubInviteMutation,
  useDeclineClubInviteMutation,
} = clubsApiSlice;
