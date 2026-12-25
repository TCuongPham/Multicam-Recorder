import React, { useState } from 'react';
import { Codes, VERIFY_RESEND_SECONDS, confirmPasswordErrors, passwordSchema, splitAccount, verifyCodeSchema } from '@multicam/shared';
import { api, errorMessage, isApiError } from '../../services/api';
import { session } from '../../services/session';
import { useCountdown } from '../../hooks';
import { firstIssue, validateAccount } from '../../validation';
import { Banner, Button, Card, Field, Muted, Screen, Text } from '../../ui/components';
import { colors, type, typo } from '../../ui/theme';
import type { AuthScreenProps } from '../../navigation/types';

type Errors = Record<string, string | undefined>;

export function ForgotPasswordScreen({ navigation }: AuthScreenProps<'Forgot'>) {
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [account, setAccount] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [hint, setHint] = useState<{ masked: string; code: string } | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);
  const { remaining, start } = useCountdown();

  const clear = (key: string) => setErrors((e) => (e[key] || e.form ? { ...e, [key]: undefined, form: undefined } : e));

  async function requestCode() {
    if (loading) return;
    const accountError = validateAccount(account);
    if (accountError) {
      setErrors({ account: accountError });
      return;
    }
    setErrors({});
    setLoading(true);
    try {
      const res = await api.getVerifyCode({ ...splitAccount(account.trim()), purpose: 'forgot_password' });
      setHint({ masked: res.masked_target, code: res.code_verify });
      start(VERIFY_RESEND_SECONDS);
      setStep('reset');
    } catch (e) {
      if (isApiError(e, Codes.LIMITED_ACCESS)) {
        start(Number((e.data as { retry_after?: number } | null)?.retry_after) || VERIFY_RESEND_SECONDS);
        setStep('reset');
        setErrors({ form: 'Đã gửi mã trước đó' });
      } else if (isApiError(e, Codes.USER_NOT_VALIDATED)) {
        const verify = (e.data as { verify_required?: string } | null)?.verify_required === '1';
        setErrors({ account: verify ? 'Tài khoản chưa kích hoạt' : 'Tài khoản không tồn tại' });
      } else if (isApiError(e, 'NETWORK')) {
        setErrors({ form: 'Không kết nối được máy chủ' });
      } else {
        setErrors({ account: errorMessage(e) });
      }
    } finally {
      setLoading(false);
    }
  }

  async function reset() {
    if (loading) return;
    const next: Errors = confirmPasswordErrors(newPassword, confirm);
    const c = firstIssue(verifyCodeSchema.safeParse(code.trim()), 'Mã gồm 6 số');
    if (c) next.code = c;
    const p = firstIssue(passwordSchema.safeParse(newPassword), 'Mật khẩu không hợp lệ');
    if (p) next.password = p;
    setErrors(next);
    if (Object.keys(next).length) return;
    setLoading(true);
    try {
      await api.forgotPassword({ ...splitAccount(account.trim()), code_verify: code.trim(), new_password: newPassword });
      session.setNotice('Đã đặt lại mật khẩu');
      navigation.popTo('Login');
    } catch (e) {
      if (isApiError(e, Codes.VERIFY_CODE_INCORRECT)) {
        setErrors({ code: 'Sai mã' });
        setCode('');
      } else if (isApiError(e) && e.field === 'new_password') {
        setErrors({ password: errorMessage(e) });
      } else {
        setErrors({ form: errorMessage(e) });
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen ambient="auth">
      {step === 'reset' && hint ? (
        <>
          <Muted>Đã gửi mã tới {hint.masked}</Muted>
          <Banner kind="info">
            <Text style={typo.small}>
              Mã thử nghiệm: <Text style={{ ...type(600), letterSpacing: 2, color: colors.accent }}>{hint.code}</Text>
            </Text>
          </Banner>
        </>
      ) : null}
      <Card style={{ gap: 12 }}>
        <Field
          label="Email hoặc số điện thoại"
          value={account}
          onChangeText={(v) => {
            setAccount(v);
            clear('account');
          }}
          autoCapitalize="none"
          keyboardType="email-address"
          editable={step === 'request'}
          error={errors.account}
        />
        {step === 'request' ? (
          <>
            {errors.form ? <Text style={[typo.small, { color: colors.danger }]}>{errors.form}</Text> : null}
            <Button title="Gửi mã" onPress={() => void requestCode()} loading={loading} ready={!!account.trim()} style={{ marginTop: 4 }} />
          </>
        ) : (
          <>
            <Field
              label="Mã 6 số"
              value={code}
              onChangeText={(v) => {
                setCode(v.replace(/\D/g, ''));
                clear('code');
              }}
              keyboardType="number-pad"
              maxLength={6}
              error={errors.code}
            />
            <Field
              label="Mật khẩu mới"
              value={newPassword}
              onChangeText={(v) => {
                setNewPassword(v);
                clear('password');
              }}
              secureTextEntry
              autoCapitalize="none"
              maxLength={20}
              placeholder="6–20 ký tự"
              error={errors.password}
            />
            <Field
              label="Xác nhận mật khẩu mới"
              value={confirm}
              onChangeText={(v) => {
                setConfirm(v);
                clear('confirm_password');
              }}
              secureTextEntry
              autoCapitalize="none"
              maxLength={20}
              error={errors.confirm_password}
            />
            {errors.form ? <Text style={[typo.small, { color: colors.danger }]}>{errors.form}</Text> : null}
            <Button
              title="Đặt lại mật khẩu"
              onPress={() => void reset()}
              loading={loading}
              ready={code.length === 6 && !!newPassword && !!confirm}
              style={{ marginTop: 4 }}
            />
            <Button
              title={remaining > 0 ? `Gửi lại sau ${remaining}s` : 'Gửi lại'}
              variant="ghost"
              disabled={remaining > 0 || loading}
              onPress={() => void requestCode()}
            />
          </>
        )}
      </Card>
    </Screen>
  );
}
