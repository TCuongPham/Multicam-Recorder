// Apple ID miễn phí (Personal Team) không ký được quyền Push Notifications (aps-environment),
// mà plugin expo-notifications luôn thêm quyền này → Xcode báo lỗi khi build.
// Khi build bằng tài khoản miễn phí, đặt biến môi trường IOS_FREE_SIGNING=1 để bỏ quyền đó.
// Thông báo đẩy từ xa sẽ không hoạt động trong bản build này (app tự báo "chưa cấu hình"),
// mọi tính năng khác giữ nguyên. Tài khoản Apple Developer trả phí thì không cần đặt biến này.
// Phải đứng TRƯỚC expo-notifications trong mảng plugins của app.json: mod entitlements chạy theo
// thứ tự ngược danh sách, nên đứng trước thì chạy sau và xóa được quyền mà expo-notifications thêm.
const { withEntitlementsPlist } = require('expo/config-plugins');

module.exports = function withFreeSigning(config) {
  if (process.env.IOS_FREE_SIGNING !== '1') return config;
  return withEntitlementsPlist(config, (cfg) => {
    delete cfg.modResults['aps-environment'];
    return cfg;
  });
};
