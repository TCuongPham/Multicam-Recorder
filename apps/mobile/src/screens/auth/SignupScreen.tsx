import React, { useState } from 'react';
import { Codes, confirmPasswordErrors, fieldErrors, signupSchema } from '@multicam/shared';
import { api, errorMessage, isApiError } from '../../services/api';
import { Button, Card, Field, Row, Screen, Text } from '../../ui/components';
import { colors, typo } from '../../ui/theme';
import type { AuthScreenProps } from '../../navigation/types';

type Form = { last_name: string; first_name: string; email: string; phone: string; password: string; confirm_password: string };

export function SignupScreen({ navigation }: AuthScreenProps<'Signup'>) {
  const [form, setForm] = useState<Form>({ last_name: '', first_name: '', email: '', phone: '', password: '', confirm_password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const ready = Object.values(form).every((v) => v.trim().length > 0);

  const set = (k: keyof Form) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => (e[k] ? { ...e, [k]: '' } : e));
    setFormError(null);
  };

  async function onSubmit() {
    if (loading) return;
    setFormError(null);
    const parsed = signupSchema.safeParse(form);
    const mismatch = confirmPasswordErrors(form.password, form.confirm_password);
    if (!parsed.success || mismatch.confirm_password) {
      setErrors({ ...(parsed.success ? {} : fieldErrors(parsed.error)), ...mismatch });
      return;
    }
    setErrors({});
    setLoading(true);
    try {
      const res = await api.signup(parsed.data);
      navigation.replace('Verify', { email: res.email, autoSend: true });
    } catch (e) {
      if (isApiError(e) && e.field) {
        const msg = e.code === Codes.USER_EXISTED ? 'Đã được đăng ký' : errorMessage(e);
        setErrors({ [e.field]: msg });
      } else {
        setFormError(errorMessage(e));
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen ambient="auth">
      <Card style={{ gap: 12 }}>
        <Row style={{ alignItems: 'flex-start' }}>
          <Field style={{ flex: 1 }} label="Họ" value={form.last_name} onChangeText={set('last_name')} maxLength={50} error={errors.last_name} />
          <Field style={{ flex: 1 }} label="Tên" value={form.first_name} onChangeText={set('first_name')} maxLength={50} error={errors.first_name} />
        </Row>
        <Field
          label="Email"
          value={form.email}
          onChangeText={set('email')}
          autoCapitalize="none"
          keyboardType="email-address"
          error={errors.email}
        />
        <Field
          label="Số điện thoại"
          value={form.phone}
          onChangeText={(v) => set('phone')(v.replace(/\D/g, ''))}
          keyboardType="phone-pad"
          placeholder="0912345678"
          maxLength={10}
          error={errors.phone}
        />
        <Field
          label="Mật khẩu"
          value={form.password}
          onChangeText={set('password')}
          secureTextEntry
          autoCapitalize="none"
          maxLength={20}
          error={errors.password}
          placeholder="6–20 ký tự"
        />
        <Field
          label="Xác nhận mật khẩu"
          value={form.confirm_password}
          onChangeText={set('confirm_password')}
          secureTextEntry
          autoCapitalize="none"
          maxLength={20}
          error={errors.confirm_password}
        />
        {formError ? <Text style={[typo.small, { color: colors.danger }]}>{formError}</Text> : null}
        <Button title="Tạo tài khoản" onPress={() => void onSubmit()} loading={loading} ready={ready} style={{ marginTop: 4 }} />
      </Card>
      <Button title="Đã có tài khoản? Đăng nhập" variant="ghost" small onPress={() => navigation.popTo('Login')} style={{ alignSelf: 'center' }} />
    </Screen>
  );
}
