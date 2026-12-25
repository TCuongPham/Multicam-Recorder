// iOS SDK 27 buộc app dùng vòng đời UIScene; thiếu SceneDelegate thì UIKit dừng app ngay khi mở.
// Expo chỉ hỗ trợ sẵn từ SDK 57 trở lên, nên plugin này bổ sung phần còn thiếu mỗi lần prebuild.
// AppDelegate vẫn tạo window và khởi động React Native như cũ (expo-dev-client cần window từ sớm),
// SceneDelegate chỉ gắn window đó vào scene và chuyển tiếp các sự kiện UIKit không còn gửi cho AppDelegate.
// Khi nâng lên Expo SDK 58+ thì xóa plugin này vì template đã có SceneDelegate.
const { withAppDelegate, withInfoPlist } = require('expo/config-plugins');

// Viết chung file AppDelegate.swift để không phải sửa project Xcode.
const SCENE_DELEGATE = `
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  private var appDelegate: AppDelegate? { UIApplication.shared.delegate as? AppDelegate }

  func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
    // Window không thuộc scene nào thì chỉ hiện màn hình đen.
    window = appDelegate?.window
    window?.windowScene = scene as? UIWindowScene
    window?.makeKeyAndVisible()
    self.scene(scene, openURLContexts: options.urlContexts)
  }

  // AppDelegate tự chuyển link tới expo-dev-client và Linking của React Native.
  func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
    contexts.forEach { _ = appDelegate?.application(.shared, open: $0.url, options: [:]) }
  }

  func sceneDidBecomeActive(_ scene: UIScene) { appDelegate?.applicationDidBecomeActive(.shared) }
  func sceneWillResignActive(_ scene: UIScene) { appDelegate?.applicationWillResignActive(.shared) }
  func sceneWillEnterForeground(_ scene: UIScene) { appDelegate?.applicationWillEnterForeground(.shared) }
  func sceneDidEnterBackground(_ scene: UIScene) { appDelegate?.applicationDidEnterBackground(.shared) }
}
`;

module.exports = function withSceneLifecycle(config) {
  config = withInfoPlist(config, (cfg) => {
    cfg.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'Default Configuration',
            UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).SceneDelegate',
          },
        ],
      },
    };
    return cfg;
  });
  return withAppDelegate(config, (cfg) => {
    if (!cfg.modResults.contents.includes('class SceneDelegate')) cfg.modResults.contents += SCENE_DELEGATE;
    return cfg;
  });
};
