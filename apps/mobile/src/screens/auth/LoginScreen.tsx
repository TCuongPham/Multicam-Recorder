import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Codes, splitAccount } from '@multicam/shared';
import { useStore } from '@multicam/shared/react';
import { api, errorMessage, isApiError } from '../../services/api';
import { session } from '../../services/session';
import { DEFAULT_SERVER_URL, getServerUrl, normalizeServerUrl, setServerUrl } from '../../services/storage';
import { discoverServer } from '../../services/discovery';
import { deviceFields } from '../../hooks';
import { Banner, Button, Card, Field, Logo, Row, Screen, Title } from '../../ui/components';
import { colors } from '../../ui/theme';
import type { AuthScreenProps } from '../../navigation/types';

export function LoginScreen({ navigation }: AuthScreenProps<'Login'>) {
  const { notice } = useStore(session);
  const [server, setServer] = useState(getServerUrl());
  const [serverStatus, setServerStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ account?: string; password?: string; form?: string }>({});
  const [loading, setLoading] = useState(false);

  async function saveServer() {
    const url = normalizeServerUrl(server);
    setServer(url);
    await setServerUrl(url);
    return url;
  }

  async function checkServer() {
    setChecking(true);
    setServerStatus(null);
    const started = Date.now();
    let url = '';
    try {
      url = await saveServer();
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(`${url}/health`, { signal: ctrl.signal });
      clearTimeout(t);
      const text = await res.text();
      let code: string | undefined;
      try {
        code = (JSON.parse(text) as { code?: string }).code;
      } catch {
        // Không phải JSON → báo nguyên văn đoạn đầu để biết server nào đang trả lời.
      }
      setServerStatus(
        code === Codes.OK
          ? { ok: true, text: 'Đã kết nối' }
          : { ok: false, text: `HTTP ${res.status}, code ${code ?? '?'}: ${text.slice(0, 80)}` },
      );
    } catch (e) {
      // Hiện lỗi thật (tên, thông điệp, thời gian chờ, URL) để chẩn đoán thay vì câu chung chung.
      const err = e as Error;
      const detail = `${err?.name ?? 'Error'}: ${err?.message ?? String(e)}`;
      setServerStatus({ ok: false, text: `Không kết nối được (${Date.now() - started} ms) ${url}/health — ${detail}` });
    } finally {
      setChecking(false);
    }
  }

  async function findServer() {
    setDiscovering(true);
    setServerStatus({ ok: true, text: 'Đang tìm máy chủ trong mạng Wi-Fi…' });
    try {
      const url = await discoverServer();
      if (url) {
        setServer(url);
        await setServerUrl(url);
        setServerStatus({ ok: true, text: 'Đã tìm thấy và kết nối' });
      } else {
        setServerStatus({ ok: false, text: 'Không tìm thấy máy chủ. Kiểm tra server đã chạy và cùng Wi-Fi, hoặc nhập địa chỉ tay.' });
      }
    } catch (e) {
      setServerStatus({ ok: false, text: (e as Error)?.message ?? 'Không tìm được máy chủ' });
    } finally {
      setDiscovering(false);
    }
  }

  // Lần đầu mở app (chưa từng lưu địa chỉ máy chủ) → tự dò để người dùng khỏi phải gõ IP.
  useEffect(() => {
    if (getServerUrl() === DEFAULT_SERVER_URL) void findServer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onLogin() {
    const next: typeof errors = {};
    if (!account.trim()) next.account = 'Nhập email hoặc số điện thoại';
    if (!password) next.password = 'Nhập mật khẩu';
    setErrors(next);
    if (Object.keys(next).length) return;

    setLoading(true);
    try {
      await saveServer();
      const target = splitAccount(account);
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
          const t = splitAccount(account);
          navigation.navigate('Verify', { email: d.email ?? t.email, phone: d.email ? undefined : (d.phone ?? t.phone), autoSend: true });
          return;
        }
        setErrors({ account: 'Tài khoản không tồn tại' });
      } else if (isApiError(e, Codes.PARAM_VALUE_INVALID) && e.field === 'password') {
        setErrors({ password: 'Sai mật khẩu' });
      } else if (isApiError(e, Codes.NOT_ACCESS) && (e.data as { reason?: string } | null)?.reason === 'locked') {
        setErrors({ form: 'Tài khoản đã bị khóa' });
      } else if (isApiError(e, 'NETWORK')) {
        // Kèm lỗi gốc để biết vì sao không tới được máy chủ.
        setErrors({ form: `${errorMessage(e)} (${getServerUrl()}): ${e.message}` });
      } else {
        setErrors({ form: errorMessage(e) });
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={{ alignItems: 'center', marginTop: 32, marginBottom: 8, gap: 16 }}>
        <Logo size={40} />
        <Title>Đăng nhập</Title>
      </View>

      {notice ? <Banner kind="success">{notice}</Banner> : null}

      <Card>
        <Field
          label="Email hoặc số điện thoại"
          value={account}
          onChangeText={setAccount}
          autoCapitalize="none"
          keyboardType="email-address"
          error={errors.account}
        />
        <Field label="Mật khẩu" value={password} onChangeText={setPassword} secureTextEntry error={errors.password} />
        {errors.form ? <Text style={{ color: colors.danger }}>{errors.form}</Text> : null}
        <Button title="Đăng nhập" onPress={onLogin} loading={loading} style={{ marginTop: 4 }} />
        <Row style={{ justifyContent: 'space-between' }}>
          <Button title="Quên mật khẩu?" variant="ghost" small onPress={() => navigation.navigate('Forgot')} style={{ paddingHorizontal: 8 }} />
          <Button title="Tạo tài khoản" variant="ghost" small onPress={() => navigation.navigate('Signup')} style={{ paddingHorizontal: 8 }} />
        </Row>
      </Card>

      <Card>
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
          placeholder="http://192.168.1.x:3000"
        />
        <Row>
          <Button title="Tự tìm" variant="tonal" small onPress={findServer} loading={discovering} disabled={checking} />
          <Button title="Kiểm tra" variant="tonal" small onPress={checkServer} loading={checking} disabled={discovering} />
          {serverStatus ? (
            <Text style={{ flex: 1, color: serverStatus.ok ? colors.success : colors.danger, fontSize: 13 }}>{serverStatus.text}</Text>
          ) : null}
        </Row>
      </Card>
    </Screen>
  );
}
