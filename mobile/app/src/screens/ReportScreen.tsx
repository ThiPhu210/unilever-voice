import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Body, Btn, Card, Row, Screen, Sheet, T, useToast } from '../ui/ui';
import { formatDecimal1, formatVnd } from '../logic/format';
import { computeShiftMetrics } from '../logic/metrics';
import { customersError, nextShift, remainingReviews } from '../logic/rules';
import { ScreenProps } from '../nav';
import { useActiveShift, useApp } from '../store';
import { colors } from '../ui/theme';

// Màn hình 8: Tổng kết và nộp báo cáo của từng ca.
// SA nhập số khách tiếp cận (bắt buộc, không ít hơn tổng đơn). Các chỉ số còn lại tự tính.
// Server phải kiểm tra lại các quy tắc này khi nhận báo cáo (POST /shifts/{id}/report).
export default function ReportScreen({ navigation }: ScreenProps<'Report'>): React.ReactElement {
  const { state, submitReport, signOut } = useApp();
  const active = useActiveShift();
  const toast = useToast();
  const [customers, setCustomers] = useState('');
  const [tried, setTried] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [submittedName, setSubmittedName] = useState('');

  const m = computeShiftMetrics(state.orders, state.mtdBefore);
  const n = parseInt(customers, 10) || 0;
  const err = customersError(n, m.totalOrders);
  const showErr = err === 'too_few' || (err === 'missing' && tried);
  const setN = (v: number): void => setCustomers(v > 0 ? String(Math.min(9999, v)) : '');

  if (submittedName) {
    const after = nextShift(state.shifts);
    return (
      <Screen>
        <Body>
          <Card highlight style={{ gap: 12, marginTop: 40 }}>
            <Ionicons name="checkmark-circle" size={44} color={colors.okText} />
            <T size={20} weight={800}>Đã nộp báo cáo {submittedName.toLowerCase()}</T>
            <T size={14}>Báo cáo đã gửi cho SA Supervisor. Bạn không sửa được báo cáo này nữa.</T>
            {after ? (
              <Btn label={`Sang ${after.name.toLowerCase()}`} onPress={() => navigation.reset({ index: 0, routes: [{ name: 'StartShift' }] })} />
            ) : (
              <Btn label="Đăng xuất" onPress={() => signOut()} />
            )}
          </Card>
        </Body>
      </Screen>
    );
  }

  if (!active) {
    return <Screen><Body><T size={14}>Không có ca nào đang làm để nộp báo cáo.</T><Btn label="Về Bắt đầu ca" onPress={() => navigation.reset({ index: 0, routes: [{ name: 'StartShift' }] })} /></Body></Screen>;
  }

  const submit = (): void => {
    setTried(true);
    if (state.pending > 0) { toast.show('Còn ' + state.pending + ' bản ghi chưa gửi xong, hãy kết nối mạng rồi thử lại'); return; }
    if (remainingReviews(state.orders, state.reviewed) > 0) { toast.show('Còn đơn chưa kiểm tra xong'); return; }
    if (err === 'missing') { toast.show('Hãy điền số lượng khách hàng tiếp cận'); return; }
    if (err === 'too_few') { toast.show('Số khách tiếp cận phải từ ' + m.totalOrders + ' trở lên'); return; }
    setConfirming(true);
  };

  const confirm = (): void => {
    const name = active.name;
    submitReport(n)
      .then(() => { setConfirming(false); setSubmittedName(name); })
      .catch((e: any) => { setConfirming(false); toast.show(String(e?.message || e)); });   // server kiểm tra lại các quy tắc
  };

  const rows: [string, string][] = [
    ['Tổng đơn', String(m.totalOrders)],
    ['Doanh số của ca', formatVnd(m.sales)],
    ['Giá trị giỏ hàng trung bình', formatVnd(m.avgCart)],
    ['Số sản phẩm trung bình / giỏ hàng', formatDecimal1(m.avgQty)],
    ['Doanh số cộng dồn MTD', formatVnd(m.mtd)],
    ['Doanh số sản phẩm Premium', `${formatVnd(m.premiumSales)} (${Math.round(m.premiumShare * 100)}%)`]
  ];
  const border = showErr ? colors.alertText : colors.brown;

  return (
    <Screen footer={<View style={{ padding: 16, paddingHorizontal: 20, backgroundColor: colors.white, borderTopWidth: 1.5, borderColor: colors.brown }}><Btn label="Nộp báo cáo" onPress={submit} /></View>}>
      <Row style={{ paddingHorizontal: 8, paddingTop: 12 }}>
        <Pressable accessibilityLabel="Quay lại" onPress={() => navigation.goBack()} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chevron-back" size={24} color={colors.brown} />
        </Pressable>
        <T size={22} weight={800}>Tổng kết {active.name.toLowerCase()}</T>
      </Row>
      <Body>
        <View style={{ gap: 6 }}>
          <T size={14} weight={700}>Số lượng khách hàng tiếp cận</T>
          <Row>
            <Pressable accessibilityLabel="Giảm" onPress={() => setN(n - 1)} style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 1.5, borderColor: colors.brown, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="remove" size={22} color={colors.brown} />
            </Pressable>
            <TextInput
              value={customers}
              onChangeText={(t: string) => setCustomers(t.replace(/\D/g, '').slice(0, 4))}
              keyboardType="number-pad"
              placeholder="0"
              accessibilityLabel="Số lượng khách hàng tiếp cận"
              style={{ flex: 1, minHeight: 52, borderRadius: 16, borderWidth: 1.5, borderColor: border, backgroundColor: colors.white, textAlign: 'center', fontSize: 22, fontWeight: '800', color: colors.brown }}
            />
            <Pressable accessibilityLabel="Tăng" onPress={() => setN(n + 1)} style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 1.5, borderColor: colors.brown, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="add" size={22} color={colors.brown} />
            </Pressable>
          </Row>
          <T size={12} color={showErr ? colors.alertText : colors.muted}>
            {err === 'too_few' ? `Số khách tiếp cận không thể ít hơn tổng đơn (${m.totalOrders}).`
              : err === 'missing' && tried ? 'Hãy điền số lượng khách hàng tiếp cận trước khi nộp.'
              : 'Gồm tất cả khách bạn đã tư vấn hoặc mời dùng thử trong ca.'}
          </T>
        </View>

        <Card highlight style={{ gap: 10 }}>
          {rows.map(([k, v]) => (
            <Row key={k} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <T size={13} color={colors.muted2} style={{ flex: 1 }}>{k}</T>
              <T size={14} weight={800} align="right" style={{ flex: 1 }}>{v}</T>
            </Row>
          ))}
        </Card>
      </Body>

      <Sheet visible={confirming} onClose={() => setConfirming(false)}>
        <T size={18} weight={700}>Nộp báo cáo {active.name.toLowerCase()}?</T>
        <T size={14} color={colors.muted2}>Sau khi nộp, bạn không sửa được báo cáo. Báo cáo được gửi cho {state.user?.supervisor || 'SA Supervisor'} cùng các đoạn ghi âm của ca.</T>
        <Row>
          <Btn flex label="Quay lại" variant="secondary" onPress={() => setConfirming(false)} />
          <Btn flex label="Nộp báo cáo" onPress={confirm} />
        </Row>
      </Sheet>
      {toast.node}
    </Screen>
  );
}
