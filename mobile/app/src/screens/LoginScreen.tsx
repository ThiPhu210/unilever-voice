import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { checkBa, login, setPassword } from '../api';
import { AuthResult } from '../types';
import { Body, Btn, Screen, T } from '../ui/ui';
import { colors } from '../ui/theme';

const MIN_PW = 8;
type Step = 'code' | 'login' | 'create';

/** "1.2.3.4:8000" -> "http://1.2.3.4:8000"; bỏ "/" cuối. */
function normalizeServer(v: string): string {
  const t = v.trim().replace(/\/+$/, '');
  return !t || /^https?:\/\//i.test(t) ? t : `http://${t}`;
}

// Màn hình 1: Đăng nhập bằng mã nhân viên (mã BA) và mật khẩu. Lần đầu: tự đặt mật khẩu. Quên mật khẩu: SA Supervisor đặt lại.
export default function LoginScreen({ server: initialServer, initialCode, notice, onLoggedIn }: {
  server: string; initialCode: string; notice?: string;
  onLoggedIn: (r: AuthResult, server: string) => Promise<void>;
}): React.ReactElement {
  const [step, setStep] = useState<Step>('code');
  const [code, setCode] = useState(initialCode);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [server, setServer] = useState(initialServer);
  const [showServer, setShowServer] = useState(!initialServer);
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const baCode = code.trim();
  const srv = normalizeServer(server);

  const run = async (fn: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(true); setError('');
    try { await fn(); } catch (e: any) { setError(String(e?.message || e)); } finally { setBusy(false); }
  };

  const next = (): Promise<void> => run(async () => {
    if (!baCode) throw new Error('Hãy nhập mã nhân viên');
    if (!srv) { setShowServer(true); throw new Error('Hãy nhập địa chỉ máy chủ'); }
    setServer(srv);
    const { status } = await checkBa(srv, baCode);
    if (status === 'unknown') throw new Error('Mã nhân viên này chưa được cấp. Hãy liên hệ SA Supervisor.');
    setStep(status === 'set_password' ? 'create' : 'login');
  });
  const doLogin = (): Promise<void> => run(async () => {
    if (!pw) throw new Error('Hãy nhập mật khẩu');
    await onLoggedIn(await login(srv, baCode, pw), srv);
  });
  const doCreate = (): Promise<void> => run(async () => {
    if (pw.length < MIN_PW) throw new Error(`Mật khẩu cần ít nhất ${MIN_PW} ký tự`);
    if (pw !== pw2) throw new Error('Hai lần nhập mật khẩu chưa giống nhau');
    await onLoggedIn(await setPassword(srv, baCode, pw), srv);
  });

  const input = { minHeight: 52, borderRadius: 16, borderWidth: 1.5, borderColor: colors.brown, backgroundColor: colors.white, paddingHorizontal: 14, fontSize: 16, color: colors.brown } as const;
  const msg = error || (step === 'code' ? notice : '') || '';

  return (
    <Screen>
      <Body gap={18}>
        <View style={{ alignItems: 'center', gap: 12, paddingTop: 36 }}>
          <View style={{ width: 72, height: 72, borderRadius: 24, backgroundColor: colors.orange, borderWidth: 2, borderColor: colors.brown, alignItems: 'center', justifyContent: 'center' }}>
            <T size={26} weight={800}>AH</T>
          </View>
          <T size={24} weight={800}>An Hoà SA</T>
          <T size={14} color={colors.muted} align="center">
            {step === 'code' ? 'Đăng nhập để bắt đầu ca làm việc'
              : step === 'login' ? `Mã ${baCode}. Nhập mật khẩu để tiếp tục.`
              : `Lần đầu đăng nhập với mã ${baCode}. Hãy tự đặt mật khẩu.`}
          </T>
        </View>

        {msg ? (
          <View accessibilityRole="alert" style={{ padding: 12, borderRadius: 14, backgroundColor: colors.alertBg, borderWidth: 1.5, borderColor: colors.alertText }}>
            <T size={13} weight={600} color={colors.alertText}>{msg}</T>
          </View>
        ) : null}

        {step === 'code' ? (
          <>
            <View style={{ gap: 6 }}>
              <T size={13} weight={600}>Mã nhân viên</T>
              <TextInput value={code} onChangeText={setCode} placeholder="Ví dụ: BA001" autoCapitalize="characters" autoCorrect={false} editable={!busy}
                onSubmitEditing={() => void next()} style={input} accessibilityLabel="Mã nhân viên" />
            </View>
            {showServer ? (
              <View style={{ gap: 6 }}>
                <T size={13} weight={600}>Địa chỉ máy chủ</T>
                <TextInput value={server} onChangeText={setServer} placeholder="http://1.2.3.4" autoCapitalize="none" autoCorrect={false} keyboardType="url"
                  editable={!busy} onSubmitEditing={() => void next()} style={input} accessibilityLabel="Địa chỉ máy chủ" />
              </View>
            ) : null}
          </>
        ) : (
          <View style={{ gap: 6 }}>
            <T size={13} weight={600}>{step === 'create' ? 'Mật khẩu mới (ít nhất 8 ký tự)' : 'Mật khẩu'}</T>
            <View>
              <TextInput value={pw} onChangeText={setPw} secureTextEntry={!showPw} autoCapitalize="none" autoCorrect={false} autoFocus editable={!busy}
                onSubmitEditing={() => void (step === 'login' ? doLogin() : doCreate())} style={[input, { paddingRight: 56 }]} accessibilityLabel="Mật khẩu" />
              <Pressable onPress={() => setShowPw(!showPw)} accessibilityLabel={showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                style={{ position: 'absolute', right: 0, top: 0, width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={showPw ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.brown} />
              </Pressable>
            </View>
            {step === 'create' ? (
              <>
                <T size={13} weight={600} style={{ marginTop: 10 }}>Nhập lại mật khẩu</T>
                <TextInput value={pw2} onChangeText={setPw2} secureTextEntry={!showPw} autoCapitalize="none" autoCorrect={false} editable={!busy}
                  onSubmitEditing={() => void doCreate()} style={input} accessibilityLabel="Nhập lại mật khẩu" />
              </>
            ) : null}
          </View>
        )}

        <Btn label={busy ? 'Đang xử lý…' : step === 'code' ? 'Tiếp tục' : step === 'login' ? 'Đăng nhập' : 'Tạo mật khẩu và vào app'}
          onPress={() => void (step === 'code' ? next() : step === 'login' ? doLogin() : doCreate())} />
        {step !== 'code' ? <Btn label="Dùng mã khác" variant="secondary" onPress={() => { setStep('code'); setPw(''); setPw2(''); setError(''); }} /> : null}
        {step === 'code' && !showServer ? (
          <Pressable onPress={() => setShowServer(true)} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <T size={14} weight={700} color="#B4540A" style={{ textDecorationLine: 'underline' }}>Cài đặt địa chỉ máy chủ</T>
          </Pressable>
        ) : null}
        {step === 'login' ? <T size={13} color={colors.muted} align="center">Quên mật khẩu? Liên hệ SA Supervisor để được cấp lại.</T> : null}
      </Body>
    </Screen>
  );
}
