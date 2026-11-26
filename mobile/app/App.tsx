import {
  BeVietnamPro_400Regular,
  BeVietnamPro_500Medium,
  BeVietnamPro_600SemiBold,
  BeVietnamPro_700Bold,
  BeVietnamPro_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/be-vietnam-pro';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { setUnauthorizedHandler } from './src/api';
import { Navigator } from './src/nav';
import AccountScreen from './src/screens/AccountScreen';
import ConfirmScreen from './src/screens/ConfirmScreen';
import EndOfShiftScreen from './src/screens/EndOfShiftScreen';
import HomeScreen from './src/screens/HomeScreen';
import LoginScreen from './src/screens/LoginScreen';
import OrdersScreen from './src/screens/OrdersScreen';
import RecordScreen from './src/screens/RecordScreen';
import ReportScreen from './src/screens/ReportScreen';
import StartShiftScreen from './src/screens/StartShiftScreen';
import { AppProvider, useApp } from './src/store';
import { clearToken, loadSettings, saveSettings } from './src/storage';
import { AuthResult, Settings } from './src/types';
import { colors } from './src/ui/theme';

const SCREENS = {
  StartShift: StartShiftScreen, Home: HomeScreen, Record: RecordScreen, Confirm: ConfirmScreen,
  Orders: OrdersScreen, EndOfShift: EndOfShiftScreen, Report: ReportScreen, Account: AccountScreen,
};

export default function App(): React.ReactElement {
  const [loaded] = useFonts({
    BeVietnamPro_400Regular, BeVietnamPro_500Medium, BeVietnamPro_600SemiBold, BeVietnamPro_700Bold, BeVietnamPro_800ExtraBold,
  });
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {loaded ? <Root /> : <Loading />}
    </SafeAreaProvider>
  );
}

const Loading = (): React.ReactElement => (
  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
    <ActivityIndicator color={colors.brown} />
  </View>
);

function Root(): React.ReactElement {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [notice, setNotice] = useState<string | undefined>();

  useEffect(() => { loadSettings().then(setSettings); }, []);

  /** Đăng xuất (SA bấm, hoặc server báo token hết hạn): xoá token, về màn đăng nhập. Bản ghi chưa gửi vẫn giữ trên máy. */
  const signOut = useCallback(async (msg?: string) => {
    await clearToken();
    setSettings((s) => (s ? { ...s, token: '' } : s));
    setNotice(msg);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => { void signOut('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.'); });
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  async function handleLoggedIn(r: AuthResult, server: string): Promise<void> {
    if (!settings) return;
    const sameBa = settings.saId.toLowerCase() === r.sa_id.toLowerCase();
    const next: Settings = {
      ...settings, server, token: r.token, saId: r.sa_id, saName: r.sa_name || r.sa_id,
      store: sameBa && settings.store ? settings.store : (r.store || ''),
    };
    await saveSettings(next);
    setNotice(undefined);
    setSettings(next);
  }

  if (!settings) return <Loading />;
  if (!settings.token) {
    return <LoginScreen server={settings.server} initialCode={settings.saId} notice={notice} onLoggedIn={handleLoggedIn} />;
  }
  return (
    <AppProvider server={settings} setServer={setSettings} onSignOut={() => { void signOut(); }}>
      <Gate />
    </AppProvider>
  );
}

/** Đợi tải xong ca hôm nay rồi mới vào: đang có ca mở thì vào thẳng Trang chủ, chưa thì vào Bắt đầu ca. */
function Gate(): React.ReactElement {
  const { state } = useApp();
  if (!state.ready) return <Loading />;
  return <Navigator initial={state.activeShift ? 'Home' : 'StartShift'} screens={SCREENS} />;
}
