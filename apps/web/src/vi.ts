/** Every string shown to the user. Add a language by adding a sibling file. */
export const text = {
  start: {
    title: "Chat với một người lạ",
    intro:
      "Không cần tài khoản. Bạn được ghép ngẫu nhiên với một người cũng đang tìm.",
    rules: [
      "Tôn trọng người ở đầu bên kia.",
      "Đừng gửi mật khẩu, tiền hay thông tin cá nhân.",
      "Tin nhắn không được lưu lại. Riêng khi có người báo cáo, 50 tin gần nhất được giữ 30 ngày để xem xét.",
    ],
    age: "Tôi đã đủ 18 tuổi",
    find: "Tìm người lạ",
    notice: {
      replaced: "strangr đang mở ở một tab khác, nên tab này đã dừng.",
      banned: "Bạn đang bị tạm ngưng vì bị báo cáo vi phạm. Hãy quay lại sau.",
    },
  },
  waiting: {
    title: "Đang tìm người lạ...",
    connecting: "Đang kết nối...",
    slow: "Đang khởi động server, có thể mất một phút...",
    limited: "Bạn tìm hơi nhanh. Chờ một chút nhé...",
    cancel: "Hủy",
  },
  chat: {
    stranger: "Người lạ",
    log: "Tin nhắn",
    matched: "Đã ghép với một người lạ. Chào một câu đi!",
    menu: "Tùy chọn",
    leave: "Rời đi",
    block: "Chặn",
    blockFailed: "Chưa chặn được. Hãy thử lại.",
    skip: "Bỏ qua",
    placeholder: "Nhập tin nhắn",
    send: "Gửi",
    me: "Bạn",
    pending: "Đang gửi",
    failed: "Chưa gửi được",
    findNext: "Tìm người mới",
    ended: {
      left: "Người lạ đã rời đi.",
      disconnected: "Người lạ bị mất kết nối.",
      connection_lost: "Bạn bị mất kết nối, nên cuộc chat đã kết thúc.",
      blocked: "Đã chặn. Bạn sẽ không gặp lại người này.",
      reported:
        "Đã gửi báo cáo và chặn người này. Cảm ơn bạn đã giúp giữ an toàn.",
    },
  },
  report: {
    open: "Báo cáo",
    title: "Báo cáo người lạ",
    description:
      "Cuộc chat sẽ kết thúc, người này bị chặn, và 50 tin gần nhất được gửi kèm để xem xét.",
    reasons: {
      minor: "Có dấu hiệu dưới 18 tuổi",
      sexual: "Nội dung tình dục không mong muốn",
      harassment: "Quấy rối, đe dọa hoặc thù ghét",
      spam: "Quảng cáo hoặc lừa đảo",
      other: "Lý do khác",
    },
    note: "Ghi chú (không bắt buộc)",
    submit: "Gửi báo cáo",
    cancel: "Hủy",
    failed:
      "Chưa gửi được. Báo cáo chỉ nhận trong 5 phút sau khi cuộc chat kết thúc.",
  },
};
