import React, { useEffect, useState } from 'react';
import { Modal, Pressable, Switch, View } from 'react-native';
import { deleteVoiceprint, voiceprintStatus } from '../api';
import { saveSettings } from '../storage';
import { downloadOfflineModel, offlineStatus, OfflineStatus } from '../stt';
import EnrollScreen from './EnrollScreen';
import { hhmmFromUtc } from '../logic/dates';
import { Ionicons } from '@expo/vector-icons';
import { Body, BottomNav, Btn, Card, Pill, Row, Screen, Sheet, T, Title, useToast } from '../ui/ui';
import { canLogout } from '../logic/rules';
import { ScreenProps } from '../nav';
import { useApp } from '../store';
import { colors } from '../ui/theme';

// Màn hình 9: Tài khoản và cài đặt. Không đăng xuất được khi có ca đã bắt đầu mà chưa nộp báo cáo.
export default function AccountScreen({ navigation }: ScreenProps<'Account'>): React.ReactElement {
  const { state, server, setServer, setUi, signOut } = useApp();
  const toast = useToast();
  const [loggingOut, setLoggingOut] = useState(false);
  const allowed = canLogout(state.shifts);
  const { settings } = state;

  const links: [string, string][] = [
    ['Liên hệ SA Supervisor', 'Gọi hoặc nhắn SA Supervisor (sẽ nối ở bước sau)'],
    ['Hướng dẫn sử dụng', 'Mở hướng dẫn sử dụng (sẽ thiết kế ở bước sau)'],
    ['Đổi mật khẩu', 'Mở màn hình Đổi mật khẩu (sẽ thiết kế ở bước sau)']
  ];

  const logout = (): void => {
    setLoggingOut(false);
    signOut();
  };

  const [offline, setOffline] = useState<OfflineStatus | null>(null);
  const [offlineMsg, setOfflineMsg] = useState('');
  const [dl, setDl] = useState(false);
  const [enrolled, setEnrolled] = useState<boolean | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const checkOffline = (): void => { offlineStatus().then(setOffline).catch(() => {}); };
  useEffect(() => { checkOffline(); }, []);
  useEffect(() => { voiceprintStatus(server).then((r) => setEnrolled(r.enrolled)).catch(() => setEnrolled(null)); }, [server.token]);  // eslint-disable-line react-hooks/exhaustive-deps
  const toggleOffline = async (v: boolean): Promise<void> => {
    const next = { ...server, offlineStt: v };
    await saveSettings(next);
    setServer(next);
  };
  const getModel = async (): Promise<void> => {
    setDl(true);
    try { setOfflineMsg(await downloadOfflineModel()); } catch (e: any) { setOfflineMsg('Không tải được: ' + String(e?.message || e)); }
    finally { setDl(false); checkOffline(); }
  };
  const removeVoice = (): void => { deleteVoiceprint(server).then(() => setEnrolled(false)).catch((e: any) => toast.show(String(e?.message || e))); };

  return (
    <Screen footer={<BottomNav current="Account" navigation={navigation} />}>
      <Title>Tài khoản và cài đặt</Title>
      <Body>
        <Card highlight style={{ gap: 14 }}>
          <Row gap={14}>
            <View style={{ width: 60, height: 60, borderRadius: 20, backgroundColor: colors.orange, borderWidth: 2, borderColor: colors.brown, alignItems: 'center', justifyContent: 'center' }}>
              <T size={22} weight={800}>MA</T>
            </View>
            <View style={{ flex: 1 }}>
              <T size={20} weight={800}>{state.user?.fullName}</T>
              <T size={13} color={colors.muted2}>Sales Advisor · Mã {state.user?.employeeId}</T>
            </View>
          </Row>
          <View style={{ gap: 6, paddingTop: 12, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: colors.brown }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <T size={13} color={colors.muted2}>Ca hôm nay</T>
              <View>
                {state.shifts.map((s) => <T key={s.id} size={13} weight={700} align="right">{s.name} · {s.startedAt ? hhmmFromUtc(s.startedAt) : 'chưa bắt đầu'}</T>)}
              </View>
            </Row>
            <Row style={{ justifyContent: 'space-between' }}>
              <T size={13} color={colors.muted2}>Siêu thị</T>
              <T size={13} weight={700}>{state.store.name}</T>
            </Row>
            {state.user?.supervisor ? (
              <Row style={{ justifyContent: 'space-between' }}>
                <T size={13} color={colors.muted2}>SA Supervisor</T>
                <T size={13} weight={700}>{state.user.supervisor}</T>
              </Row>
            ) : null}
          </View>
        </Card>

        <View style={{ gap: 8 }}>
          <T size={14} weight={700}>Cài đặt</T>
          <Card style={{ padding: 0 }}>
            <Row style={{ padding: 12, paddingHorizontal: 16, minHeight: 56 }}>
              <View style={{ flex: 1 }}>
                <T size={14} weight={600}>Thông báo nhắc việc</T>
                <T size={12} color={colors.muted}>Nhắc nộp báo cáo, nhắc kiểm tra đơn</T>
              </View>
              <Pressable
                accessibilityRole="switch"
                accessibilityLabel="Thông báo nhắc việc"
                accessibilityState={{ checked: settings.notify }}
                onPress={() => setUi({ notify: !settings.notify })}
                style={{ width: 56, height: 44, justifyContent: 'center' }}
              >
                <View style={{ width: 56, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: colors.brown, backgroundColor: settings.notify ? colors.orange : colors.disabledBg }} />
                <View style={{ position: 'absolute', top: 11, left: settings.notify ? 31 : 3, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.brown }} />
              </Pressable>
            </Row>

            <View style={{ padding: 12, paddingHorizontal: 16, gap: 10, borderTopWidth: 1, borderColor: colors.divider }}>
              <T size={14} weight={600}>Cỡ chữ</T>
              <Row>
                <Btn flex small label="Vừa" variant={settings.largeText ? 'secondary' : 'primary'} onPress={() => setUi({ largeText: false })} />
                <Btn flex small label="Lớn" variant={settings.largeText ? 'primary' : 'secondary'} onPress={() => setUi({ largeText: true })} />
              </Row>
              <View style={{ padding: 10, borderRadius: 14, backgroundColor: colors.bg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.dashed }}>
                <T size={14} weight={600}>OMO Matic cửa trên 800g × 2 · 168.000đ</T>
              </View>
            </View>

            <Row style={{ padding: 12, paddingHorizontal: 16, borderTopWidth: 1, borderColor: colors.divider, minHeight: 56 }}>
              <View style={{ flex: 1 }}>
                <T size={14} weight={600}>Micro</T>
                <T size={12} color={colors.muted}>Dùng để ghi âm đơn hàng</T>
              </View>
              <Pill text={state.micAllowed ? 'Đã cho phép' : 'Chưa cho phép'} bg={state.micAllowed ? colors.okBg : colors.alertBg} color={state.micAllowed ? colors.okText : colors.alertText} />
            </Row>
          </Card>
        </View>

        <View style={{ gap: 8 }}>
          <T size={14} weight={700}>Nhận dạng giọng nói</T>
          <Card style={{ gap: 10 }}>
            <Pill text={!offline ? 'Đang kiểm tra...' : !offline.supported ? 'Máy không hỗ trợ offline' : offline.installed ? 'Đã cài gói tiếng Việt' : 'Chưa cài gói tiếng Việt'}
              bg={offline?.installed ? colors.okBg : colors.alertBg} color={offline?.installed ? colors.okText : colors.alertText} />
            <Row>
              <T size={14} weight={700} style={{ flex: 1 }}>Nhận dạng offline trên máy</T>
              <Switch value={!!server.offlineStt} onValueChange={(v) => { void toggleOffline(v); }} disabled={!offline?.installed} accessibilityLabel="Nhận dạng offline" />
            </Row>
            <T size={12} color={colors.muted}>Nhanh hơn, dùng được khi mất mạng và không gửi âm thanh cho Google/Apple. Cần tải gói tiếng Việt một lần.</T>
            {offline?.supported && !offline.installed ? <Btn small variant="secondary" label={dl ? 'Đang tải...' : 'Tải gói tiếng Việt'} onPress={() => { void getModel(); }} /> : null}
            {offline?.reason ? <T size={12} color={colors.muted}>Lý do: {offline.reason}.</T> : null}
            {offlineMsg ? <T size={12} color={colors.muted2}>{offlineMsg}</T> : null}
          </Card>
          <T size={14} weight={700} style={{ marginTop: 8 }}>Giọng nói của bạn</T>
          <Card style={{ gap: 10 }}>
            <T size={13} color={colors.muted2}>Đăng ký dấu giọng giúp hệ thống phân biệt lời bạn và lời khách. Chỉ lưu vector đặc trưng, không lưu âm thanh.</T>
            <Pill text={enrolled === null ? 'Chưa rõ' : enrolled ? 'Đã đăng ký' : 'Chưa đăng ký'} bg={enrolled ? colors.okBg : colors.alertBg} color={enrolled ? colors.okText : colors.alertText} />
            <Row>
              <Btn flex small label={enrolled ? 'Đăng ký lại' : 'Đăng ký dấu giọng'} onPress={() => setEnrolling(true)} />
              {enrolled ? <Btn flex small variant="secondary" label="Xoá dấu giọng" onPress={removeVoice} /> : null}
            </Row>
          </Card>
        </View>

        <View style={{ gap: 8 }}>
          <T size={14} weight={700}>Hỗ trợ</T>
          <Card style={{ padding: 0 }}>
            {links.map(([label, msg], i) => (
              <Pressable key={label} onPress={() => toast.show(msg)} style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, borderTopWidth: i === 0 ? 0 : 1, borderColor: colors.divider }}>
                <T size={14} weight={600} style={{ flex: 1 }}>{label}</T>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            ))}
          </Card>
        </View>

        <Btn label="Đăng xuất" variant="danger" onPress={() => setLoggingOut(true)} />
        <T size={11} color={colors.muted} align="center">An Hoà SA · {server.server.replace(/^https?:\/\//, '')}</T>
      </Body>

      <Sheet visible={loggingOut} onClose={() => setLoggingOut(false)}>
        <T size={18} weight={700}>{allowed ? 'Đăng xuất?' : 'Chưa thể đăng xuất'}</T>
        <T size={14} color={colors.muted2}>
          {allowed
            ? 'Bạn có thể đăng xuất an toàn. Mọi ca đã bắt đầu đều đã nộp báo cáo.'
            : 'Bạn cần nộp báo cáo cuối ca trước khi đăng xuất. Hãy kiểm tra lại các đơn rồi nộp báo cáo.'}
        </T>
        {!allowed ? (
          <View style={{ padding: 10, borderRadius: 14, backgroundColor: colors.orangeLight, borderWidth: 1.5, borderColor: colors.brown }}>
            <T size={13} weight={600}>{state.shifts.filter((s) => s.status === 'in_progress').map((s) => s.name).join(', ')} chưa nộp báo cáo.</T>
          </View>
        ) : null}
        <Row>
          <Btn flex label="Ở lại" variant="secondary" onPress={() => setLoggingOut(false)} />
          {allowed ? (
            <Btn flex label="Đăng xuất" onPress={logout} />
          ) : (
            <Btn flex label="Đi nộp báo cáo" onPress={() => { setLoggingOut(false); navigation.navigate('EndOfShift'); }} />
          )}
        </Row>
      </Sheet>
      <Modal visible={enrolling} animationType="slide" onRequestClose={() => setEnrolling(false)}>
        <EnrollScreen settings={server} alreadyEnrolled={!!enrolled} onClose={(e) => { setEnrolling(false); if (e) setEnrolled(true); }} />
      </Modal>
      {toast.node}
    </Screen>
  );
}
