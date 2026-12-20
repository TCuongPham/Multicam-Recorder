import React, { useEffect, useState } from 'react';
import { Alert, AppState, Platform, View } from 'react-native';
import { NavigationContainer, DarkTheme, DefaultTheme, createNavigationContainerRef, useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { useStore } from '@multicam/shared/react';
import {
  useFonts,
  BeVietnamPro_400Regular,
  BeVietnamPro_500Medium,
  BeVietnamPro_600SemiBold,
  BeVietnamPro_700Bold,
} from '@expo-google-fonts/be-vietnam-pro';
import { session } from './services/session';
import { startRuntime } from './services/runtime';
import { startNetwork } from './services/network';
import { onNotificationUrl, setScreenVisibilityCheck, setupNotifications, startPushSync } from './services/push';
import { remoteAgent } from './services/remote';
import { cameraBridge } from './services/recorder';
import { Avatar, Icon, Logo, Loading, OfflinePill, PressableScale, type IconName } from './ui/components';
import { colors, fonts, type } from './ui/theme';
import { consumeReturnToSettings, loadTheme, themeStore } from './services/theme';
import type { AppStackParams, AuthStackParams, TabParams } from './navigation/types';
import { LoginScreen } from './screens/auth/LoginScreen';
import { SignupScreen } from './screens/auth/SignupScreen';
import { VerifyScreen } from './screens/auth/VerifyScreen';
import { ForgotPasswordScreen } from './screens/auth/ForgotPasswordScreen';
import { RoomScreen } from './screens/controller/RoomScreen';
import { ControllerLibraryScreen } from './screens/controller/ControllerLibraryScreen';
import { CameraScreen } from './screens/remote/CameraScreen';
import { RemoteLibraryScreen } from './screens/remote/RemoteLibraryScreen';
import { DeleteAccountScreen } from './screens/remote/DeleteAccountScreen';
import { SettingsScreen } from './screens/common/SettingsScreen';
import { ChangePasswordScreen } from './screens/common/ChangePasswordScreen';
import { PlayerScreen } from './screens/common/PlayerScreen';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } },
});

// TanStack Query: coi ứng dụng "đang focus" theo AppState (tạm dừng polling khi vào nền).
focusManager.setEventListener((handleFocus) => {
  const sub = AppState.addEventListener('change', (state) => {
    if (Platform.OS !== 'web') handleFocus(state === 'active');
  });
  return () => sub.remove();
});

export const navigationRef = createNavigationContainerRef<AppStackParams>();

// Lệnh quay từ Controller tới khi người dùng đang ở tab khác → đưa về tab Quay để camera chạy.
cameraBridge.setOnNeedCamera(() => {
  if (navigationRef.isReady()) navigationRef.navigate('Tabs', { screen: 'Camera' });
});

/** Đang quay thì không cho rời tab Quay (tránh camera bị tạm dừng làm hỏng clip). */
const blockWhileRecording = {
  tabPress: (e: { preventDefault: () => void }) => {
    if (remoteAgent.getState().recordingState === 'recording' || cameraBridge.getState().recording) {
      e.preventDefault();
      Alert.alert('Đang quay', 'Dừng quay trước khi chuyển.');
    }
  },
};

const AuthStack = createNativeStackNavigator<AuthStackParams>();
const AppStack = createNativeStackNavigator<AppStackParams>();
const Tabs = createBottomTabNavigator<TabParams>();

/** Theme của React Navigation theo bảng màu hiện tại (tính lại khi đổi sáng/tối). */
function navTheme(scheme: 'light' | 'dark') {
  const baseTheme = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return {
  ...baseTheme,
  colors: {
    ...baseTheme.colors,
    background: colors.bg,
    card: colors.surface,
    text: colors.text,
    border: colors.border,
    primary: colors.accent,
    notification: colors.rec,
  },
  fonts: {
    regular: { fontFamily: fonts.regular, fontWeight: 'normal' as const },
    medium: { fontFamily: fonts.medium, fontWeight: 'normal' as const },
    bold: { fontFamily: fonts.semibold, fontWeight: 'normal' as const },
    heavy: { fontFamily: fonts.bold, fontWeight: 'normal' as const },
  },
  };
}

const tabIcon =
  (name: IconName) =>
  ({ color }: { color: string }) => <Icon name={name} size={22} color={color} />;

function HeaderLogo() {
  return (
    <View style={{ marginLeft: 16 }}>
      <Logo />
    </View>
  );
}

/** Góc phải thanh tiêu đề: viên Ngoại tuyến + ảnh đại diện (nhấn → Cài đặt). */
function HeaderRight() {
  const { info } = useStore(session);
  const navigation = useNavigation<{ navigate: (name: 'Settings') => void }>();
  return (
    <View style={{ marginRight: 16, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <OfflinePill />
      <PressableScale accessibilityRole="button" accessibilityLabel="Tài khoản" hitSlop={8} onPress={() => navigation.navigate('Settings')}>
        <Avatar user={info?.user} size={30} />
      </PressableScale>
    </View>
  );
}

// Hàm (không phải hằng số) để đọc màu hiện tại mỗi lần dựng navigator.
const headerOptions = () => ({
  headerTitleAlign: 'center' as const,
  headerStyle: { backgroundColor: colors.bg },
  headerTintColor: colors.text,
  headerTitleStyle: { ...type(600), fontSize: 17, color: colors.text },
  headerShadowVisible: false,
});

const tabOptions = () => ({
  ...headerOptions(),
  headerLeft: () => <HeaderLogo />,
  headerRight: () => <HeaderRight />,
  tabBarActiveTintColor: colors.accent,
  tabBarInactiveTintColor: colors.muted,
  tabBarStyle: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border, elevation: 0 },
  tabBarLabelStyle: { ...type(500), fontSize: 12 },
});

function ControllerTabs() {
  return (
    <Tabs.Navigator screenOptions={tabOptions()}>
      <Tabs.Screen
        name="Room"
        component={RoomScreen}
        options={{ title: 'Phòng', tabBarIcon: tabIcon('grid') }}
      />
      <Tabs.Screen
        name="Library"
        component={ControllerLibraryScreen}
        options={{ title: 'Thư viện', tabBarIcon: tabIcon('library') }}
      />
      <Tabs.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ title: 'Cài đặt', tabBarIcon: tabIcon('settings') }}
      />
    </Tabs.Navigator>
  );
}

function RemoteTabs() {
  return (
    <Tabs.Navigator screenOptions={tabOptions()}>
      <Tabs.Screen
        name="Camera"
        component={CameraScreen}
        options={{ title: 'Quay', headerShown: false, tabBarIcon: tabIcon('camera') }}
      />
      <Tabs.Screen
        name="Library"
        component={RemoteLibraryScreen}
        listeners={blockWhileRecording}
        options={{ title: 'Thư viện', tabBarIcon: tabIcon('library') }}
      />
      <Tabs.Screen
        name="Settings"
        component={SettingsScreen}
        listeners={blockWhileRecording}
        options={{ title: 'Cài đặt', tabBarIcon: tabIcon('settings') }}
      />
    </Tabs.Navigator>
  );
}

function SignedInStack({ role }: { role: 'controller' | 'remote' }) {
  return (
    <AppStack.Navigator screenOptions={{ ...headerOptions(), headerBackButtonDisplayMode: 'minimal' as const, contentStyle: { backgroundColor: colors.bg } }}>
      <AppStack.Screen name="Tabs" component={role === 'controller' ? ControllerTabs : RemoteTabs} options={{ headerShown: false }} />
      <AppStack.Screen name="Player" component={PlayerScreen} options={({ route }) => ({ title: route.params.title })} />
      <AppStack.Screen name="ChangePassword" component={ChangePasswordScreen} options={{ title: 'Đổi mật khẩu' }} />
      {role === 'remote' ? (
        <AppStack.Screen name="DeleteAccount" component={DeleteAccountScreen} options={{ title: 'Xóa tài khoản' }} />
      ) : null}
    </AppStack.Navigator>
  );
}

function AuthNavigator() {
  return (
    <AuthStack.Navigator screenOptions={{ ...headerOptions(), headerBackButtonDisplayMode: 'minimal' as const, contentStyle: { backgroundColor: colors.bg } }}>
      <AuthStack.Screen name="Login" component={LoginScreen} options={{ title: 'Đăng nhập', headerShown: false }} />
      <AuthStack.Screen name="Signup" component={SignupScreen} options={{ title: 'Tạo tài khoản' }} />
      <AuthStack.Screen name="Verify" component={VerifyScreen} options={{ title: 'Nhập mã' }} />
      <AuthStack.Screen name="Forgot" component={ForgotPasswordScreen} options={{ title: 'Đặt lại mật khẩu' }} />
    </AuthStack.Navigator>
  );
}

/** Nhấn thông báo → mở tab tương ứng (data.url: '/library', '/camera', '/room'). */
function openNotificationUrl(url: string, tries = 0) {
  const s = session.getState();
  if (s.status === 'loading' || !navigationRef.isReady()) {
    if (tries < 30) setTimeout(() => openNotificationUrl(url, tries + 1), 300);
    return;
  }
  if (s.status !== 'signedIn' || !s.info) return;
  const role = s.info.role;
  // Đang quay thì không rời tab Quay.
  if (role === 'remote' && (remoteAgent.getState().recordingState === 'recording' || cameraBridge.getState().recording)) return;
  let screen: keyof TabParams | null = null;
  if (url.startsWith('/library')) screen = 'Library';
  else if (url.startsWith('/camera')) screen = role === 'remote' ? 'Camera' : null;
  else if (url.startsWith('/room')) screen = role === 'controller' ? 'Room' : 'Camera';
  if (screen) navigationRef.navigate('Tabs', { screen });
}

/** Thông báo cục bộ: bỏ qua khi đang mở sẵn màn hình hiển thị nội dung đó. */
setScreenVisibilityCheck((url) => {
  if (!url || !navigationRef.isReady()) return false;
  const route = navigationRef.getCurrentRoute()?.name;
  if (url.startsWith('/room')) return route === 'Room';
  if (url.startsWith('/camera')) return route === 'Camera';
  if (url.startsWith('/library')) return route === 'Library';
  return false;
});

function Root() {
  const s = useStore(session);
  const { scheme } = useStore(themeStore);

  useEffect(() => {
    setupNotifications();
    void session.restore().then(() => {
      // Sau loadSettings (địa chỉ máy chủ) mới gửi bù các lần đăng xuất lúc mất mạng.
      startNetwork();
      startRuntime();
      startPushSync();
    });
    return onNotificationUrl((url) => openNotificationUrl(url));
  }, []);

  useEffect(() => {
    // Vừa đổi sáng/tối trong Cài đặt: cây màn hình được dựng lại → mở lại tab Cài đặt.
    if (!consumeReturnToSettings() || session.getState().status !== 'signedIn') return;
    const t = setTimeout(() => {
      if (navigationRef.isReady()) navigationRef.navigate('Tabs', { screen: 'Settings' });
    }, 0);
    return () => clearTimeout(t);
  }, [scheme]);

  useEffect(() => {
    // Đăng xuất / hết phiên: bỏ cache truy vấn của tài khoản cũ.
    if (s.status === 'signedOut') queryClient.clear();
  }, [s.status]);

  if (s.status === 'loading') return <Loading />;
  // key theo vai trò + thiết bị để dựng lại toàn bộ cây khi đổi tài khoản.
  // + scheme: đổi sáng/tối thì dựng lại màn hình để nhận màu mới.
  if (s.status === 'signedIn' && s.info) return <SignedInStack key={`${s.info.role}:${s.info.deviceId}:${scheme}`} role={s.info.role} />;
  return <AuthNavigator key={scheme} />;
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    BeVietnamPro_400Regular,
    BeVietnamPro_500Medium,
    BeVietnamPro_600SemiBold,
    BeVietnamPro_700Bold,
  });
  useEffect(() => {
    if (fontError) console.warn('Không nạp được font Be Vietnam Pro, dùng font hệ thống', fontError);
  }, [fontError]);
  const { scheme } = useStore(themeStore);
  const [themeReady, setThemeReady] = useState(false);
  useEffect(() => {
    void loadTheme().finally(() => setThemeReady(true));
  }, []);
  // Giữ màn chờ tới khi font + chế độ màu nạp xong (lỗi font thì vẫn chạy tiếp với font hệ thống).
  if ((!fontsLoaded && !fontError) || !themeReady) return <Loading />;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <NavigationContainer ref={navigationRef} theme={navTheme(scheme)}>
          <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
          <Root />
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
