import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type AuthStackParams = {
  Login: undefined;
  Signup: undefined;
  Verify: { email?: string; phone?: string; autoSend?: boolean };
  Forgot: undefined;
};

export type TabParams = {
  Room: undefined;
  Camera: undefined;
  Library: undefined;
  Settings: undefined;
};

export type AppStackParams = {
  Tabs: NavigatorScreenParams<TabParams> | undefined;
  Player: { title: string; videoId?: string; uri?: string; local?: LocalClipDetail };
  ChangePassword: undefined;
  DeleteAccount: undefined;
};

export type AuthScreenProps<K extends keyof AuthStackParams> = NativeStackScreenProps<AuthStackParams, K>;
export type AppScreenProps<K extends keyof AppStackParams> = NativeStackScreenProps<AppStackParams, K>;

/** Thông tin clip cục bộ (đọc từ <baseName>.json) để màn xem hiển thị như clip đã tải lên. */
export interface LocalClipDetail {
  camera_name: string;
  duration_ms: number;
  size: number;
  resolution: string;
  fps: number;
  recorded_at: string;
  session_id: string | null;
  uploaded: boolean;
}
