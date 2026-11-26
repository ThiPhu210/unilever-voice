import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { BottomNav, Body, Btn, Card, HardShadow, Pill, Row, Screen, T, useToast } from '../ui/ui';
import { LinesTable, linesSummary } from '../ui/OrderCards';
import { greeting, hhmmFromUtc, hoursMinutes, minutesSince } from '../logic/dates';
import { formatDecimal1, formatMillions, formatVnd } from '../logic/format';
import { computeShiftMetrics, orderTotal } from '../logic/metrics';
import { ScreenProps } from '../nav';
import { useActiveShift, useApp } from '../store';
import { colors } from '../ui/theme';

// Màn hình 3: Trang chủ. Thẻ ca, bốn ô số liệu của ca đang làm, nút micro, đơn gần đây.
export default function HomeScreen({ navigation }: ScreenProps<'Home'>): React.ReactElement {
  const { state } = useApp();
  const shift = useActiveShift();
  const toast = useToast();
  const [openId, setOpenId] = useState('');
  const now = new Date();

  if (!shift) {
    return (
      <Screen footer={<BottomNav current="Home" navigation={navigation} />}>
        <Body>
          <Card highlight style={{ gap: 12 }}>
            <T size={18} weight={800}>Chưa có ca đang làm</T>
            <T size={14}>Bạn cần bắt đầu ca trước khi ghi âm đơn hàng.</T>
            <Btn label="Đến màn hình Bắt đầu ca" onPress={() => navigation.replace('StartShift')} />
          </Card>
        </Body>
      </Screen>
    );
  }

  const m = computeShiftMetrics(state.orders, state.mtdBefore);
    const recent = state.orders.slice(0, 3);
  const tiles: { label: string; value: string; unit: string }[] = [
    { label: 'Đơn đã bán', value: String(m.totalOrders), unit: '' },
    { label: 'Doanh số', value: formatMillions(m.sales).replace(' tr', ''), unit: ' tr' },
    { label: 'Giá trị giỏ hàng', value: formatVnd(m.avgCart).replace('đ', ''), unit: 'đ / giỏ' },
    { label: 'Số lượng sản phẩm / giỏ hàng', value: formatDecimal1(m.avgQty), unit: ' sản phẩm' }
  ];

  return (
    <Screen footer={<BottomNav current="Home" navigation={navigation} />}>
      <Body gap={18}>
        <Row>
          <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.orange, borderWidth: 2, borderColor: colors.brown, alignItems: 'center', justifyContent: 'center' }}>
            <T size={16} weight={800}>AH</T>
          </View>
          <View style={{ flex: 1 }}>
            <T size={12} color={colors.muted}>{greeting(now)}</T>
            <T size={18} weight={700} numberOfLines={1}>{state.user?.fullName ?? ''}</T>
          </View>
          <Pressable accessibilityLabel="Thông báo" onPress={() => toast.show('Thông báo trong app sẽ thiết kế sau')} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.brown, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="notifications-outline" size={20} color={colors.brown} />
          </Pressable>
        </Row>

        <Card highlight style={{ borderRadius: 26, gap: 10 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={13} weight={600}>{shift.name}{shift.startedAt ? ' · từ ' + hhmmFromUtc(shift.startedAt) : ''}</T>
            <Row gap={6} style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.brown }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.okDot }} />
              <T size={12} weight={600}>Đang trong ca</T>
            </Row>
          </Row>
          <T size={17} weight={700}>{state.store.name || 'Chưa có điểm bán'}</T>
          <T size={12} color={colors.muted2}>Đã làm {hoursMinutes(minutesSince(state.activeShift?.started_at ?? '', now))}{state.pending > 0 ? ' · ' + state.pending + ' bản ghi chờ gửi' : ''}</T>
        </Card>

        <View style={{ gap: 10 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={14} weight={700}>Số liệu {shift.name.toLowerCase()}</T>
            <T size={12} color={colors.muted}>{state.shifts.filter((s) => s.status === 'submitted').map((s) => s.name + ' đã nộp báo cáo').join(', ')}</T>
          </Row>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {tiles.map((t) => (
              <View key={t.label} style={{ width: '48%', flexGrow: 1, padding: 12, borderRadius: 18, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.cardBorder, gap: 2 }}>
                <T size={12} color={colors.muted}>{t.label}</T>
                <T size={22} weight={800}>{t.value}<T size={12} weight={600}>{t.unit}</T></T>
              </View>
            ))}
          </View>
        </View>

        <View style={{ borderRadius: 28, padding: 20, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.brown, alignItems: 'center', gap: 12 }}>
          <HardShadow radius={48}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Bắt đầu ghi âm đơn hàng"
              onPress={() => navigation.navigate('Record')}
              style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: colors.orange, borderWidth: 2, borderColor: colors.brown, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name="mic" size={40} color={colors.brown} />
            </Pressable>
          </HardShadow>
          <T size={16} weight={700}>Chạm để báo đơn</T>
          <T size={13} color={colors.muted} align="center">Nói tên sản phẩm và số lượng, ví dụ “hai gói OMO”</T>
        </View>

        <View style={{ gap: 10 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={16} weight={700}>Đơn gần đây</T>
            <Pressable onPress={() => navigation.navigate('Orders')} style={{ minHeight: 44, justifyContent: 'center' }}>
              <T size={13} weight={600} color="#B4540A" style={{ textDecorationLine: 'underline' }}>Xem tất cả</T>
            </Pressable>
          </Row>
          {recent.map((o) => {
            const open = openId === o.id;
            const check = o.status === 'check';
            return (
              <Card key={o.id} borderColor={check ? colors.alertText : colors.cardBorder} style={{ padding: 0 }}>
                <Pressable onPress={() => setOpenId(open ? '' : o.id)} accessibilityState={{ expanded: open }} style={{ padding: 14, gap: 4 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T size={13} weight={700}>{o.time}</T>
                    <Pill text={check ? 'Cần kiểm tra' : 'Đã xác nhận'} bg={check ? colors.alertBg : colors.okBg} color={check ? colors.alertText : colors.okText} />
                  </Row>
                  <T size={14} weight={600}>{linesSummary(o.lines)}</T>
                  <T size={14} weight={800}>{formatVnd(orderTotal(o))}</T>
                </Pressable>
                {open ? (
                  <View style={{ padding: 14, paddingTop: 0, gap: 10 }}>
                    <LinesTable lines={o.lines} />
                    <Row>
                      <Btn flex small label="Nghe lại" variant="secondary" onPress={() => (o.orderId ? navigation.navigate('Confirm', { transcript: '', seconds: 0, editOrderId: o.orderId }) : toast.show('Đơn đang chờ gửi lên máy chủ'))} />
                      <Btn flex small label="Sửa đơn" onPress={() => (o.orderId ? navigation.navigate('Confirm', { transcript: '', seconds: 0, editOrderId: o.orderId }) : toast.show('Đơn đang chờ gửi lên máy chủ'))} />
                    </Row>
                  </View>
                ) : null}
              </Card>
            );
          })}
        </View>
      </Body>
      {toast.node}
    </Screen>
  );
}
