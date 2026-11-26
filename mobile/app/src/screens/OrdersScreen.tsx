import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Body, BottomNav, Btn, Card, Pill, Row, Screen, T, Title, useToast } from '../ui/ui';
import { LinesTable, linesSummary } from '../ui/OrderCards';
import { formatVnd } from '../logic/format';
import { isPriceEdited, orderTotal } from '../logic/metrics';
import { ScreenProps } from '../nav';
import { useApp } from '../store';
import { colors } from '../ui/theme';
import { Order } from '../domain';

type Filter = 'all' | 'check' | 'edited' | 'ok';

// Màn hình 6: Danh sách đơn trong ca, có bộ lọc.
export default function OrdersScreen({ navigation }: ScreenProps<'Orders'>): React.ReactElement {
  const { state } = useApp();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState('');

  const orders = state.orders;
  const defs: { id: Filter; label: string; test: (o: Order) => boolean }[] = [
    { id: 'all', label: 'Tất cả', test: () => true },
    { id: 'check', label: 'Cần kiểm tra', test: (o) => o.status === 'check' },
    { id: 'edited', label: 'Giá đã sửa', test: isPriceEdited },
    { id: 'ok', label: 'Đã xác nhận', test: (o) => o.status === 'ok' }
  ];
  const active = defs.find((d) => d.id === filter) ?? defs[0];
  const shown = orders.filter(active.test);
  const totalAmount = orders.reduce((a, o) => a + orderTotal(o), 0);

  return (
    <Screen footer={<BottomNav current="Orders" navigation={navigation} />}>
      <Title>Đơn trong ca</Title>
      <Row style={{ paddingHorizontal: 20, justifyContent: 'space-between', paddingBottom: 8 }}>
        <T size={13} color={colors.muted}>{orders.length} đơn</T>
        <T size={16} weight={800}>{formatVnd(totalAmount)}</T>
      </Row>

      <View style={{ height: 52 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 8, alignItems: 'center' }}>
          {defs.map((d) => {
            const on = d.id === filter;
            return (
              <Pressable key={d.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { setFilter(d.id); setOpenId(''); }}
                style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5, borderColor: colors.brown, backgroundColor: on ? colors.orange : colors.white, justifyContent: 'center' }}>
                <T size={13} weight={700}>{d.label} ({orders.filter(d.test).length})</T>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <Body gap={10}>
        {shown.length === 0 ? <T size={14} color={colors.muted}>Không có đơn nào trong mục này.</T> : null}
        {shown.map((o) => {
          const open = openId === o.id;
          const check = o.status === 'check';
          return (
            <Card key={o.id} borderColor={check ? colors.alertText : colors.cardBorder} style={{ padding: 0 }}>
              <Pressable accessibilityState={{ expanded: open }} onPress={() => setOpenId(open ? '' : o.id)} style={{ padding: 14, gap: 4 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T size={13} weight={700}>{o.time}</T>
                  <Row gap={6}>
                    {isPriceEdited(o) ? <Pill text="Giá đã sửa" bg={colors.pendingBg} color={colors.pendingText} /> : null}
                    <Pill text={check ? 'Cần kiểm tra' : 'Đã xác nhận'} bg={check ? colors.alertBg : colors.okBg} color={check ? colors.alertText : colors.okText} />
                    <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
                  </Row>
                </Row>
                <T size={14} weight={600}>{linesSummary(o.lines)}</T>
                <T size={14} weight={800}>{formatVnd(orderTotal(o))}</T>
              </Pressable>
              {open ? (
                <View style={{ padding: 14, paddingTop: 0, gap: 10 }}>
                  <T size={12} color={colors.muted}>Tạo lúc {o.time}</T>
                  <LinesTable lines={o.lines} />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <T size={13} weight={700}>Tổng đơn</T>
                    <T size={14} weight={800}>{formatVnd(orderTotal(o))}</T>
                  </View>
                  {o.note ? <T size={12} color={colors.muted2}>{o.note}</T> : null}
                  <Row>
                    <Btn flex small label="Nghe lại" variant="secondary" onPress={() => (o.orderId ? navigation.navigate('Confirm', { transcript: '', seconds: 0, editOrderId: o.orderId }) : toast.show('Đơn đang chờ gửi lên máy chủ'))} />
                    <Btn flex small label="Sửa đơn" onPress={() => (o.orderId ? navigation.navigate('Confirm', { transcript: '', seconds: 0, editOrderId: o.orderId }) : toast.show('Đơn đang chờ gửi lên máy chủ'))} />
                  </Row>
                </View>
              ) : null}
            </Card>
          );
        })}
      </Body>
      {toast.node}
    </Screen>
  );
}
