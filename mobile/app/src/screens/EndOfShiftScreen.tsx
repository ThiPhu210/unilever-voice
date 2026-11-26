import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Body, Btn, Card, Pill, Row, Screen, Sheet, T, useToast } from '../ui/ui';
import { LinesTable, linesSummary } from '../ui/OrderCards';
import { formatVnd } from '../logic/format';
import { isPriceEdited, orderTotal } from '../logic/metrics';
import { remainingReviews, requiredReviewOrders } from '../logic/rules';
import { ScreenProps } from '../nav';
import { useApp } from '../store';
import { colors } from '../ui/theme';

// Màn hình 7: Kiểm tra cuối ca.
// Nhóm bắt buộc: đơn Cần kiểm tra và đơn Giá đã sửa. Nhóm còn lại không bắt buộc, hiện gọn một dòng.
// Chưa xử lý xong nhóm bắt buộc thì chưa nộp được báo cáo.
export default function EndOfShiftScreen({ navigation }: ScreenProps<'EndOfShift'>): React.ReactElement {
  const { state, toggleReview, flush } = useApp();
  const toast = useToast();
  const [blockedOpen, setBlockedOpen] = useState(false);
  const [openRest, setOpenRest] = useState('');
  const [heard, setHeard] = useState<Record<string, boolean>>({}); // "đã nghe lại" của nhóm không bắt buộc

  const priority = requiredReviewOrders(state.orders);
  const priorityIds = new Set(priority.map((o) => o.id));
  const rest = state.orders.filter((o) => !priorityIds.has(o.id));
  const remaining = remainingReviews(state.orders, state.reviewed);
  const done = priority.length - remaining;

  const next = (): void => {
    if (state.pending > 0) {
      toast.show('Đang gửi ' + state.pending + ' bản ghi...');
      flush().then((err) => { if (err) toast.show(err); });
      return;
    }
    if (remaining > 0) { setBlockedOpen(true); return; }
    navigation.navigate('Report');
  };

  return (
    <Screen
      footer={
        <View style={{ padding: 16, paddingHorizontal: 20, backgroundColor: colors.white, borderTopWidth: 1.5, borderColor: colors.brown, gap: 8 }}>
          <T size={12} weight={600} align="center" color={remaining === 0 ? colors.okText : colors.alertText}>
            {remaining === 0 ? 'Sẵn sàng nộp báo cáo cuối ca' : `Cần xử lý xong ${remaining} đơn trên để nộp báo cáo`}
          </T>
          <Btn label="Tiếp tục nộp báo cáo" variant={remaining === 0 ? 'primary' : 'blocked'} onPress={next} />
        </View>
      }
    >
      <Body gap={14}>
        <Row style={{ paddingTop: 12 }}>
          <Pressable accessibilityLabel="Quay lại" onPress={() => navigation.goBack()} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="chevron-back" size={24} color={colors.brown} />
          </Pressable>
          <T size={22} weight={800}>Kiểm tra cuối ca</T>
        </Row>

        <Card highlight style={{ gap: 8 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={14} weight={700}>Đơn cần xử lý</T>
            <T size={14} weight={800}>{done} / {priority.length}</T>
          </Row>
          <View style={{ height: 10, borderRadius: 999, backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.brown, overflow: 'hidden' }}>
            <View style={{ width: `${priority.length === 0 ? 100 : Math.round((done / priority.length) * 100)}%`, height: '100%', backgroundColor: colors.orangeDeep }} />
          </View>
          <T size={12} color={colors.muted2}>{remaining === 0 ? 'Đã kiểm tra xong các đơn cần xử lý.' : `Còn ${remaining} đơn cần nghe lại hoặc sửa.`}</T>
        </Card>

        <T size={14} weight={700}>Bắt buộc kiểm tra ({priority.length})</T>
        {priority.map((o) => {
          const checked = !!state.reviewed[o.id];
          const check = o.status === 'check';
          const label = checked ? 'Đã kiểm tra' : check ? 'Cần kiểm tra' : 'Giá đã sửa';
          return (
            <Card key={o.id} borderColor={checked ? colors.okDot : check ? colors.alertText : colors.dashed} style={{ gap: 8 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T size={13} weight={700}>{o.time}</T>
                <Pill text={label} bg={checked ? colors.okBg : check ? colors.alertBg : colors.pendingBg} color={checked ? colors.okText : check ? colors.alertText : colors.pendingText} />
              </Row>
              <T size={14} weight={600}>{linesSummary(o.lines)}</T>
              <T size={14} weight={800}>{formatVnd(orderTotal(o))}</T>
              {o.note ? <T size={12} color={colors.muted2}>{o.note}</T> : null}
              <Row>
                <Btn flex small label="Nghe lại" variant="secondary" onPress={() => (o.orderId ? navigation.navigate('Confirm', { transcript: '', seconds: 0, editOrderId: o.orderId }) : toast.show('Đơn đang chờ gửi lên máy chủ'))} />
                <Btn flex small label="Sửa đơn" variant="secondary" onPress={() => (o.orderId ? navigation.navigate('Confirm', { transcript: '', seconds: 0, editOrderId: o.orderId }) : toast.show('Đơn đang chờ gửi lên máy chủ'))} />
              </Row>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: checked }}
                onPress={() => { toggleReview(o).catch((e: any) => toast.show(String(e?.message || e))); }}
                style={{ minHeight: 44, borderRadius: 999, borderWidth: 1.5, borderColor: colors.brown, backgroundColor: checked ? colors.okBg : colors.orange, alignItems: 'center', justifyContent: 'center' }}
              >
                <T size={13} weight={700}>{checked ? 'Đã kiểm tra · chạm để bỏ đánh dấu' : 'Đánh dấu đã kiểm tra'}</T>
              </Pressable>
            </Card>
          );
        })}

        <T size={14} weight={700}>Các đơn còn lại ({rest.length}, không bắt buộc)</T>
        {rest.map((o) => {
          const open = openRest === o.id;
          const h = !!heard[o.id];
          return (
            <Card key={o.id} borderColor={h ? colors.okDot : colors.cardBorder} style={{ padding: 0 }}>
              <Row style={{ padding: 8 }}>
                <Pressable accessibilityState={{ expanded: open }} onPress={() => setOpenRest(open ? '' : o.id)} style={{ flex: 1, minHeight: 44, justifyContent: 'center', paddingLeft: 6 }}>
                  <T size={13} weight={700}>{o.time} · {formatVnd(orderTotal(o))}</T>
                  <T size={12} color={colors.muted} numberOfLines={1}>{linesSummary(o.lines)}</T>
                </Pressable>
                <Pressable
                  accessibilityLabel={(h ? 'Bỏ đánh dấu đã nghe lại đơn lúc ' : 'Đánh dấu đã nghe lại đơn lúc ') + o.time}
                  onPress={() => setHeard({ ...heard, [o.id]: !h })}
                  style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: colors.brown, backgroundColor: h ? colors.okBg : colors.white, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Ionicons name="checkmark" size={20} color={h ? colors.okText : colors.muted} />
                </Pressable>
              </Row>
              {open ? <View style={{ padding: 14, paddingTop: 4 }}><LinesTable lines={o.lines} />{isPriceEdited(o) ? null : null}</View> : null}
            </Card>
          );
        })}
      </Body>

      <Sheet visible={blockedOpen} onClose={() => setBlockedOpen(false)}>
        <T size={18} weight={700}>Chưa thể nộp báo cáo</T>
        <T size={14} color={colors.muted2}>Bạn còn {remaining} đơn Cần kiểm tra hoặc Giá đã sửa chưa đánh dấu đã kiểm tra. Hãy nghe lại, sửa nếu cần rồi đánh dấu.</T>
        <Btn label="Quay lại kiểm tra" onPress={() => setBlockedOpen(false)} />
      </Sheet>
      {toast.node}
    </Screen>
  );
}
