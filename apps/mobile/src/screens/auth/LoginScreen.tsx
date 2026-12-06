import React, { useRef, useState } from 'react';
import { View, type TextInput } from 'react-native';
import { Codes, splitAccount } from '@multicam/shared';
import { useStore } from '@multicam/shared/react';
import { api, errorMessage, isApiError } from '../../services/api';
import { session } from '../../services/session';
import { getServerUrl, normalizeServerUrl, setServerUrl } from '../../services/storage';
import { deviceFields } from '../../hooks';
import { validateAccount, validateLoginPassword } from '../../validation';
import { Banner, Button, Card, Field, Logo, OfflinePill, Row, Screen, Text, Title } from '../../ui/components';
import { colors, typo } from '../../ui/theme';
import type { AuthScreenProps } from '../../navigation/types';

type Errors = { account?: string; password?: string; form?: string };

export function LoginScreen({ navigation }: AuthScreenProps<'Login'>) {
  const { notice } = useStore(session);
  const [server, setServer] = useState(getServerUrl());
  const [serverStatus, setServerStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);
  const passwordRef = useRef<TextInput>(null);

  const ready = !!account.trim() && !!password;

  const edit = (key: 'account' | 'password', setter: (v: string) => void) => (v: string) => {
    setter(v);
    setErrors((e) => (e[key] || e.form ? { ...e, [key]: undefined, form: undefined } : e));
  };

  async function saveServer() {
    const url = normalizeServerUrl(server);
    setServer(url);
    await setServerUrl(url);
    return url;
  }

  async function checkServer() {
    setChecking(true);
    setServerStatus(null);
    try {
      const url = await saveServer();
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch(`${url}/health`, { signal: ctrl.signal });
      clearTimeout(t);
      const json = (await res.json()) as { code?: string };
      setServerStatus(json.code === Codes.OK ? { ok: true, text: 'Đã kết nối' } : { ok: false, text: `Lỗi ${json.code}` });
    } catch {
      setServerStatus({ ok: false, text: 'Không kết nối được' });
    } finally {
      setChecking(false);
    }
  }

  async function onLogin() {
    if (loading) return;
    const next: Errors = {};
    const accountError = validateAccount(account, true);
    if (accountError) next.account = accountError;
    const passwordError = validateLoginPassword(password);
    if (passwordError) next.password = passwordError;
    setErrors(next);
    if (Object.keys(next).length) return;

    setLoading(true);
    try {
      await saveServer();
      const target = splitAccount(account.trim());
      const data = await api.login({ ...target, password, ...deviceFields() });
      await session.signIn({
        role: data.account_role,
        user: data.user,
        deviceId: data.device?.device_id ?? null,
        cameraName: data.device?.camera_name ?? null,
      });
    } catch (e) {
      if (isApiError(e, Codes.USER_NOT_VALIDATED)) {
        const d = e.data as { verify_required?: string; email?: string | null; phone?: string | null } | null;
        if (d?.verify_required === '1') {
          // Tài khoản chưa kích hoạt → sang màn nhập mã xác thực.
          const t = splitAccount(account.trim());
          navigation.navigate('Verify', { email: d.email ?? t.email, phone: d.email ? undefined : (d.phone ?? t.phone), autoSend: true });
          return;
        }
        setErrors({ account: 'Tài khoản không tồn tại' });
      } else if (isApiError(e, Codes.PARAM_VALUE_INVALID)) {
        if (e.field === 'password') setErrors({ password: 'Sai mật khẩu' });
        else if (e.field === 'email' || e.field === 'phone') setErrors({ account: 'Tài khoản không hợp lệ' });
        else setErrors({ form: errorMessage(e) });
      } else if (isApiError(e, Codes.NOT_ACCESS)) {
        setErrors({ form: 'Tài khoản đã bị khóa' });
      } else if (isApiError(e, 'NETWORK')) {
        setErrors({ form: 'Không kết nối được máy chủ' });
      } else {
        setErrors({ form: errorMessage(e) });
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']} ambient="auth">
      <View style={{ alignItems: 'center', marginTop: 40, marginBottom: 8, gap: 14 }}>
        <Logo size={40} />
        <Title>Đăng nhập</Title>
      </View>

      {notice ? <Banner kind="success">{notice}</Banner> : null}

      <Card style={{ gap: 12 }}>
        <Field
          label="Tài khoản"
          value={account}
          onChangeText={edit('account', setAccount)}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="Email hoặc số điện thoại"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          submitBehavior="submit"
          error={errors.account}
        />
        <Field
          ref={passwordRef}
          label="Mật khẩu"
          value={password}
          onChangeText={edit('password', setPassword)}
          secureTextEntry
          autoCapitalize="none"
          maxLength={20}
          returnKeyType="go"
          onSubmitEditing={() => void onLogin()}
          error={errors.password}
        />
        {errors.form ? <Text style={[typo.small, { color: colors.danger }]}>{errors.form}</Text> : null}
        <Button title="Đăng nhập" onPress={() => void onLogin()} loading={loading} ready={ready} style={{ marginTop: 4 }} />
        <Row style={{ justifyContent: 'space-between' }}>
          <Button title="Quên mật khẩu?" variant="ghost" small onPress={() => navigation.navigate('Forgot')} style={{ paddingHorizontal: 8 }} />
          <Button title="Tạo tài khoản" variant="ghost" small onPress={() => navigation.navigate('Signup')} style={{ paddingHorizontal: 8 }} />
        </Row>
      </Card>

      <Card style={{ gap: 12 }}>
        <Field
          label="Máy chủ"
          value={server}
          onChangeText={(v) => {
            setServer(v);
            setServerStatus(null);
          }}
          onBlur={() => void saveServer()}
          autoCapitalize="none"
          keyboardType="url"
          placeholder="http://192.168.1.2:3000"
        />
        <Row>
          <Button title="Kiểm tra" variant="tonal" small onPress={checkServer} loading={checking} />
          {serverStatus ? (
            <Text style={[typo.small, { flex: 1, color: serverStatus.ok ? colors.success : colors.danger }]}>{serverStatus.text}</Text>
          ) : (
            <View style={{ flex: 1 }} />
          )}
          <OfflinePill />
        </Row>
      </Card>
    </Screen>
  );
}
