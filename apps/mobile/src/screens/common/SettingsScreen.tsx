import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Switch, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type * as ImagePickerModule from 'expo-image-picker';
import * as Device from 'expo-device';
import { cameraNameSchema, fieldErrors, updateProfileSchema } from '@multicam/shared';
import { useStore } from '@multicam/shared/react';
import { errorMessage } from '../../services/api';
import { session } from '../../services/session';
import { signOut } from '../../services/runtime';
import { getServerUrl } from '../../services/storage';
import { remoteAgent } from '../../services/remote';
import { resolveCameraName } from '../../services/recorder';
import { renameCamera } from '../../services/device';
import { AvatarTooLargeError, refreshMe, removeAvatar, saveProfile, uploadAvatar } from '../../services/profile';
import { disablePush, enablePush, isPushEnabled } from '../../services/push';
import { setDarkMode, themeStore } from '../../services/theme';
import { firstIssue } from '../../validation';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Field,
  Icon,
  LockedRow,
  Muted,
  OfflinePill,
  PressableScale,
  Row,
  Screen,
  SectionTitle,
  Segmented,
  Text,
  type IconName,
} from '../../ui/components';
import { colors, radius, spacing, type, typo, themedStyles } from '../../ui/theme';
import type { AppStackParams } from '../../navigation/types';

function InfoRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Muted>{label}</Muted>
      <Text style={[typo.small, { flexShrink: 1, textAlign: 'right' }]} selectable numberOfLines={1}>
        {value || '—'}
      </Text>
    </View>
  );
}

/** Một dòng thao tác kiểu danh sách cài đặt: biểu tượng · nhãn (· mô tả) · mũi tên. */
function ActionRow({
  icon,
  label,
  description,
  danger,
  loading,
  onPress,
}: {
  icon: IconName;
  label: string;
  description?: string;
  danger?: boolean;
  loading?: boolean;
  onPress: () => void;
}) {
  const fg = danger ? colors.danger : colors.text;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={loading}
      pressedStyle={{ backgroundColor: colors.surface2 }}
      style={styles.action}
    >
      <Icon name={icon} size={20} color={fg} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.actionText, { color: fg }]}>{label}</Text>
        {description ? <Muted>{description}</Muted> : null}
      </View>
      {loading ? <ActivityIndicator size="small" color={colors.muted} /> : <Icon name="chevron-right" size={18} color={colors.muted} />}
    </PressableScale>
  );
}

/** expo-image-picker nạp khi cần (bản dev build cũ chưa có module native thì báo cần cập nhật). */
function loadImagePicker(): typeof ImagePickerModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-image-picker') as typeof ImagePickerModule;
  } catch {
    return null;
  }
}

export function SettingsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParams>>();
  const { info } = useStore(session);
  const agent = useStore(remoteAgent);
  const isRemote = info?.role === 'remote';
  const user = info?.user ?? null;

  // ----- Hồ sơ -----
  const [lastName, setLastName] = useState(user?.last_name ?? '');
  const [firstName, setFirstName] = useState(user?.first_name ?? '');
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);

  useEffect(() => {
    setLastName(user?.last_name ?? '');
    setFirstName(user?.first_name ?? '');
  }, [user?.last_name, user?.first_name]);

  useFocusEffect(
    useCallback(() => {
      void refreshMe();
    }, []),
  );

  const profileDirty = lastName.trim() !== (user?.last_name ?? '') || firstName.trim() !== (user?.first_name ?? '');
  const profileReady = profileDirty && !!lastName.trim() && !!firstName.trim();

  async function onSaveProfile() {
    if (profileSaving) return;
    setProfileSaved(false);
    const parsed = updateProfileSchema.safeParse({ first_name: firstName, last_name: lastName });
    if (!parsed.success) {
      setProfileErrors(fieldErrors(parsed.error));
      return;
    }
    if (!profileDirty) return;
    setProfileErrors({});
    setProfileSaving(true);
    try {
      await saveProfile(parsed.data.first_name, parsed.data.last_name);
      setProfileSaved(true);
    } catch (e) {
      setProfileErrors({ form: errorMessage(e) });
    } finally {
      setProfileSaving(false);
    }
  }

  async function pickAvatar() {
    const picker = loadImagePicker();
    if (!picker) {
      Alert.alert('Cần cập nhật ứng dụng');
      return;
    }
    let result: ImagePickerModule.ImagePickerResult;
    try {
      // Cắt vuông + nén JPEG để ảnh nhỏ (giới hạn 2 MB).
      result = await picker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.6, exif: false });
    } catch (e) {
      Alert.alert('Không mở được thư viện ảnh', errorMessage(e));
      return;
    }
    const asset = result.canceled ? null : result.assets?.[0];
    if (!asset) return;
    setAvatarBusy(true);
    try {
      await uploadAvatar(asset.uri, asset.mimeType, asset.fileSize);
    } catch (e) {
      Alert.alert(e instanceof AvatarTooLargeError ? 'Ảnh tối đa 2 MB' : 'Không đổi được ảnh', e instanceof AvatarTooLargeError ? undefined : errorMessage(e));
    } finally {
      setAvatarBusy(false);
    }
  }

  async function deleteAvatar() {
    setAvatarBusy(true);
    try {
      await removeAvatar();
    } catch (e) {
      Alert.alert('Không xóa được ảnh', errorMessage(e));
    } finally {
      setAvatarBusy(false);
    }
  }

  function onAvatarPress() {
    if (avatarBusy) return;
    Alert.alert('Ảnh đại diện', undefined, [
      { text: 'Chọn ảnh', onPress: () => void pickAvatar() },
      ...(user?.avatar_url ? [{ text: 'Xóa ảnh', style: 'destructive' as const, onPress: () => void deleteAvatar() }] : []),
      { text: 'Hủy', style: 'cancel' as const },
    ]);
  }

  // ----- Tên camera (Remote): một nguồn duy nhất = tên thiết bị trên server -----
  const [cameraName, setName] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraSaving, setCameraSaving] = useState(false);
  const [cameraSaved, setCameraSaved] = useState(false);
  const syncedName = info?.cameraName ?? '';

  useEffect(() => {
    if (isRemote) void resolveCameraName().then(setName);
  }, [isRemote, syncedName]);

  const cameraReady = !!cameraName.trim() && cameraName.trim() !== syncedName;

  async function onSaveCamera() {
    if (cameraSaving) return;
    setCameraSaved(false);
    const err = firstIssue(cameraNameSchema.safeParse(cameraName), 'Nhập tên camera');
    if (err) {
      setCameraError(err);
      return;
    }
    setCameraError(null);
    setCameraSaving(true);
    try {
      const saved = await renameCamera(cameraName);
      setName(saved);
      setCameraSaved(true);
    } catch (e) {
      setCameraError(errorMessage(e));
    } finally {
      setCameraSaving(false);
    }
  }

  const theme = useStore(themeStore);

  // ----- Thông báo -----
  const [pushOn, setPushOn] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [pushNote, setPushNote] = useState<string | null>(null);

  useEffect(() => {
    void isPushEnabled().then(setPushOn);
  }, []);

  async function togglePush(next: boolean) {
    setPushBusy(true);
    setPushMessage(null);
    setPushNote(null);
    setPushOn(next);
    const r = next ? await enablePush() : await disablePush();
    setPushBusy(false);
    if (!r.ok) {
      setPushOn(!next);
      setPushMessage(r.message);
    } else if ((r as { note?: string }).note) {
      setPushNote((r as { note?: string }).note ?? null);
    }
  }

  // ----- Đăng xuất -----
  const [loggingOut, setLoggingOut] = useState(false);
  function confirmLogout() {
    Alert.alert('Đăng xuất?', isRemote && agent.inRoom ? 'Máy sẽ rời phòng.' : undefined, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Đăng xuất',
        style: 'destructive',
        onPress: async () => {
          setLoggingOut(true);
          await signOut();
        },
      },
    ]);
  }

  const fullName = user ? `${user.last_name} ${user.first_name}`.trim() : '';
  const roleLabel = info?.role === 'controller' ? 'Controller' : 'Remote';

  return (
    <Screen>
      {/* ----- Đầu trang hồ sơ ----- */}
      <Card style={styles.header}>
        <PressableScale accessibilityRole="button" accessibilityLabel="Đổi ảnh đại diện" onPress={onAvatarPress} disabled={avatarBusy}>
          <Avatar user={user} size={64} />
          <View style={styles.avatarBadge}>
            {avatarBusy ? <ActivityIndicator size="small" color={colors.primaryInk} /> : <Icon name="camera" size={14} color={colors.primaryInk} />}
          </View>
        </PressableScale>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={typo.section} numberOfLines={1}>
            {fullName || 'Tài khoản'}
          </Text>
          <Row style={{ gap: 6 }}>
            <Badge text={roleLabel} color={colors.accent} bg={colors.accentSoft} />
            <OfflinePill />
          </Row>
        </View>
      </Card>

      {/* ----- Hồ sơ ----- */}
      <Card style={{ gap: 12 }}>
        <SectionTitle>Hồ sơ</SectionTitle>
        <Row style={{ alignItems: 'flex-start' }}>
          <Field
            style={{ flex: 1 }}
            label="Họ"
            value={lastName}
            maxLength={50}
            onChangeText={(v) => {
              setLastName(v);
              setProfileSaved(false);
              setProfileErrors((e) => (e.last_name || e.form ? { ...e, last_name: '', form: '' } : e));
            }}
            error={profileErrors.last_name}
          />
          <Field
            style={{ flex: 1 }}
            label="Tên"
            value={firstName}
            maxLength={50}
            onChangeText={(v) => {
              setFirstName(v);
              setProfileSaved(false);
              setProfileErrors((e) => (e.first_name || e.form ? { ...e, first_name: '', form: '' } : e));
            }}
            error={profileErrors.first_name}
          />
        </Row>
        <View>
          <LockedRow label="Email" value={user?.email} />
          <LockedRow label="Số điện thoại" value={user?.phone} />
          <LockedRow label="Vai trò" value={roleLabel} />
        </View>
        {profileErrors.form ? <Text style={[typo.small, { color: colors.danger }]}>{profileErrors.form}</Text> : null}
        {profileSaved ? <Text style={[typo.small, { color: colors.success }]}>Đã lưu</Text> : null}
        <Button title="Lưu hồ sơ" onPress={() => void onSaveProfile()} loading={profileSaving} ready={profileReady} />
      </Card>

      {/* ----- Tên camera (Remote) ----- */}
      {isRemote ? (
        <Card style={{ gap: 12 }}>
          <SectionTitle>Camera</SectionTitle>
          <Field
            label="Tên camera"
            value={cameraName}
            onChangeText={(v) => {
              setName(v);
              setCameraSaved(false);
              setCameraError(null);
            }}
            maxLength={40}
            placeholder="Cam trái"
            error={cameraError}
            hint={cameraSaved ? 'Đã lưu' : null}
          />
          <Button title="Lưu tên camera" onPress={() => void onSaveCamera()} loading={cameraSaving} ready={cameraReady} />
        </Card>
      ) : null}

      {/* ----- Giao diện ----- */}
      <Card>
        <Row style={{ gap: spacing.md }}>
          <Icon name="moon" size={20} color={colors.text} />
          <Text style={[styles.actionText, { flex: 1 }]}>Chế độ tối</Text>
          <Switch
            value={theme.scheme === 'dark'}
            onValueChange={(on) => void setDarkMode(on)}
            trackColor={{ false: colors.surface3, true: colors.primary }}
            thumbColor="#FFFFFF"
            ios_backgroundColor={colors.surface3}
            accessibilityLabel="Chế độ tối"
          />
        </Row>
      </Card>

      {/* ----- Thông báo ----- */}
      <Card style={{ gap: 6 }}>
        <Row style={{ gap: spacing.md }}>
          <Icon name="bell" size={20} color={colors.text} />
          <Text style={[styles.actionText, { flex: 1 }]}>Thông báo</Text>
          {pushBusy ? <ActivityIndicator size="small" color={colors.muted} /> : null}
          <Switch
            value={pushOn}
            disabled={pushBusy}
            onValueChange={(v) => void togglePush(v)}
            trackColor={{ false: colors.surface3, true: colors.primary }}
            thumbColor="#FFFFFF"
            ios_backgroundColor={colors.surface3}
            accessibilityLabel="Thông báo"
          />
        </Row>
        {pushMessage ? <Text style={[typo.caption, { color: colors.warning }]}>{pushMessage}</Text> : null}
        {pushNote && pushOn ? <Text style={[typo.caption, { color: colors.muted }]}>{pushNote}</Text> : null}
        {info?.user ? (
          <Text style={[typo.caption, { color: colors.muted }]}>
            Tài khoản{' '}
            <Text style={[typo.caption, { color: colors.text, ...type(600) }]}>
              {info.user.email || info.user.phone || `${info.user.last_name} ${info.user.first_name}`}
            </Text>{' '}
            ({info.role === 'controller' ? 'Controller' : 'Remote'}) -{' '}
            <Text style={[typo.caption, { color: colors.text, ...type(600) }]}>{Device.deviceName || Device.modelName || 'máy này'}</Text>
          </Text>
        ) : null}
      </Card>

      <Card style={{ gap: 6 }}>
        <InfoRow label="Máy chủ" value={getServerUrl()} />
        <InfoRow label="Mã thiết bị" value={info?.deviceId} />
      </Card>

      <Card style={{ padding: spacing.xs, gap: 0 }}>
        <ActionRow icon="key" label="Đổi mật khẩu" onPress={() => navigation.navigate('ChangePassword')} />
        <ActionRow icon="logout" label="Đăng xuất" onPress={confirmLogout} loading={loggingOut} />
        {/* Ẩn mục xóa tài khoản khi account_role = controller. */}
        {isRemote ? (
          <ActionRow
            icon="trash"
            label="Xóa tài khoản"
            description="Xóa vĩnh viễn tài khoản và video."
            danger
            onPress={() => navigation.navigate('DeleteAccount')}
          />
        ) : null}
      </Card>
    </Screen>
  );
}

const styles = themedStyles(() => ({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  avatarBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
  },
  actionText: { ...type(500), fontSize: 15, lineHeight: 21, color: colors.text },
}));
