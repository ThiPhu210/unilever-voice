import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Body, Btn, Card, Pill, Row, Screen, T, useToast } from '../ui/ui';
import { hhmmFromUtc, viDate } from '../logic/dates';
import { canLogout, nextShift, startBlock } from '../logic/rules';
import { ScreenProps } from '../nav';
import { useApp } from '../store';
import { colors } from '../ui/theme';
import { Shift } from '../domain';

// Màn hình 2: Bắt đầu ca. Hiện siêu thị, các ca trong ngày và kiểm tra trước khi bắt đầu.
// Ca 2 bị khóa cho đến khi báo cáo ca 1 được nộp.
export default function StartShiftScreen({ navigation }: ScreenProps<'StartShift'>): React.ReactElement {
  const { state, startShift, signOut, allowMic } = useApp();
  const toast = useToast();
  const next = nextShift(state.shifts);
  const block = next ? startBlock(state.shifts, next.id, state.micAllowed) : null;
  const ready = !!next && block === null;

  const reason = (): string =>
    block === 'previous_not_submitted' ? 'Hãy nộp báo cáo ca trước khi bắt đầu ca này'
    : block === 'mic' ? 'Hãy cho phép micro trước khi bắt đầu ca'
    : 'Hôm nay bạn đã nộp báo cáo đủ các ca';

  const hint = !next ? 'Hôm nay bạn đã nộp báo cáo đủ các ca'
    : block === 'previous_not_submitted' ? 'Cần nộp báo cáo ca trước khi bắt đầu ' + next.name.toLowerCase()
    : block === 'mic' ? 'Cần cho phép micro để bắt đầu ca'
    : 'Mọi thứ đã sẵn sàng';

  const start = (): void => {
    if (!next || !ready) { toast.show(reason()); return; }
    startShift().then(() => navigation.replace('Home')).catch((e: any) => toast.show(String(e?.message || e)));
  };

  const switchAccount = (): void => {
    if (!canLogout(state.shifts)) { toast.show('Hãy nộp báo cáo ca đang làm trước khi đổi tài khoản'); return; }
    signOut();
  };

  const badge = (s: Shift): { text: string; bg: string; color: string } =>
    s.status === 'submitted' ? { text: 'Đã nộp báo cáo', bg: colors.okBg, color: colors.okText }
    : s.status === 'in_progress' ? { text: 'Chưa nộp báo cáo', bg: colors.pendingBg, color: colors.pendingText }
    : block === 'previous_not_submitted' && s.id === next?.id ? { text: 'Chờ nộp báo cáo ca trước', bg: colors.white, color: colors.brown }
    : { text: 'Chưa bắt đầu', bg: colors.white, color: colors.brown };

  const checklist = [
    { ok: state.micAllowed, title: 'Micro', sub: state.micAllowed ? 'Đã được phép sử dụng' : 'Cần cho phép để ghi âm đơn hàng' },
    { ok: !state.error, title: 'Kết nối máy chủ', sub: state.error || 'Đang kết nối' },
    { ok: state.pending === 0, title: 'Bản ghi chờ gửi', sub: state.pending === 0 ? 'Không có bản ghi nào chờ gửi' : state.pending + ' bản ghi chưa gửi lên máy chủ' }
  ];

  return (
    <Screen
      footer={
        <View style={{ padding: 12, paddingHorizontal: 20, backgroundColor: colors.white, borderTopWidth: 1.5, borderColor: colors.brown, gap: 8 }}>
          <T size={12} weight={600} color={ready ? colors.okText : colors.alertText} align="center">{hint}</T>
          {next ? (
            <Btn label={`Bắt đầu ${next.name.toLowerCase()}`} onPress={start} variant={ready ? 'primary' : 'blocked'} />
          ) : (
            <Btn label="Đăng xuất" onPress={switchAccount} variant="secondary" />
          )}
        </View>
      }
    >
      <Body>
        <Row style={{ justifyContent: 'space-between' }}>
          <View>
            <T size={12} color={colors.muted}>{viDate(new Date())}</T>
            <T size={18} weight={700}>Chào {state.user?.fullName ?? ''}</T>
          </View>
          <Btn label="Đổi tài khoản" onPress={switchAccount} variant="secondary" small />
        </Row>

        <T size={22} weight={800}>Bắt đầu ca làm việc</T>

        <Card style={{ padding: 12 }}>
          <Row style={{ alignItems: 'flex-start', gap: 8 }}>
            <Ionicons name="location-outline" size={18} color={colors.brown} />
            <View>
              <T size={14} weight={700}>{state.store.name || 'Chưa có điểm bán'}</T>
              <T size={12} color={colors.muted2}>Hôm nay bạn có tối đa {state.shifts.length} ca</T>
            </View>
          </Row>
        </Card>

        {state.shifts.map((s) => {
          const b = badge(s);
          const isNext = s.id === next?.id;
          return (
            <Card key={s.id} highlight={isNext} style={{ gap: 8 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View>
                  <T size={isNext ? 24 : 16} weight={800}>{s.name}</T>
                  <T size={isNext ? 16 : 13} weight={isNext ? 700 : 600} color={isNext ? colors.brown : colors.muted2}>{s.startedAt ? 'Bắt đầu lúc ' + hhmmFromUtc(s.startedAt) : 'Chưa bắt đầu'}</T>
                </View>
                <Pill text={b.text} bg={b.bg} color={b.color} border={b.color} />
              </Row>
              {s.status === 'in_progress' ? (
                <Btn label={`Đi nộp báo cáo ${s.name.toLowerCase()}`} onPress={() => navigation.navigate('EndOfShift')} small />
              ) : null}
            </Card>
          );
        })}

        <View style={{ gap: 8 }}>
          <T size={14} weight={700}>Chuẩn bị trước khi bắt đầu {next ? next.name.toLowerCase() : 'ca'}</T>
          <Card style={{ padding: 0 }}>
            {checklist.map((c, i) => (
              <Row key={c.title} style={{ padding: 14, paddingHorizontal: 16, borderTopWidth: i === 0 ? 0 : 1, borderColor: colors.divider }}>
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.ok ? colors.okBg : colors.alertBg, borderWidth: 1.5, borderColor: c.ok ? colors.okText : colors.alertText, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={c.ok ? 'checkmark' : 'alert'} size={18} color={c.ok ? colors.okText : colors.alertText} />
                </View>
                <View style={{ flex: 1 }}>
                  <T size={14} weight={600}>{c.title}</T>
                  <T size={12} color={c.ok ? colors.muted : colors.alertText}>{c.sub}</T>
                </View>
                {!c.ok && c.title === 'Micro' ? <Btn label="Cho phép" onPress={() => { allowMic().then(() => toast.show('Đã cập nhật quyền micro')).catch(() => {}); }} small /> : null}
              </Row>
            ))}
          </Card>
        </View>

        <View style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: 16, backgroundColor: colors.white, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.brown }}>
          <Ionicons name="information-circle-outline" size={20} color={colors.brown} />
          <T size={13} style={{ flex: 1 }}>Khi ghi âm đơn hàng, app ghi lại cả lời xác nhận của khách. Bạn nhớ báo khách trước khi bắt đầu nhé.</T>
        </View>
      </Body>
      {toast.node}
    </Screen>
  );
}
