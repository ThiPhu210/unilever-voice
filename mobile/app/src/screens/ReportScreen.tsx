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

  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const subtitle = [active.name, `${dd}/${mm}/${now.getFullYear()}`, state.store.name].filter(Boolean).join(' · ');
  const rows: { label: string; sub: string; value: string }[] = [
    { label: 'Giá trị giỏ hàng trung bình', sub: 'Doanh số ÷ tổng đơn', value: formatVnd(m.avgCart) },
    { label: 'Số sản phẩm trung bình / giỏ hàng', sub: `${m.totalQty} sản phẩm trong ${m.totalOrders} đơn`, value: formatDecimal1(m.avgQty) },
    { label: 'Doanh số cộng dồn MTD', sub: `Từ 01/${mm} đến nay, đã gồm ca này`, value: formatVnd(m.mtd) },
    { label: 'Doanh số sản phẩm Premium', sub: `${Math.round(m.premiumShare * 100)}% doanh số ca · SKU do hệ thống đánh dấu`, value: formatVnd(m.premiumSales) },
  ];
  const border = showErr ? colors.alertText : colors.brown;
  const stepper = (name: string, icon: 'remove' | 'add', onPress: () => void, fill: boolean): React.ReactElement => (
    <Pressable accessibilityLabel={name} onPress={onPress} style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 1.5, borderColor: colors.brown, backgroundColor: fill ? colors.orange : colors.white, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={22} color={colors.brown} />
    </Pressable>
  );

  return (
    <Screen footer={<View style={{ padding: 16, paddingHorizontal: 20, backgroundColor: colors.white, borderTopWidth: 1.5, borderColor: colors.brown }}><Btn label="Nộp báo cáo" onPress={submit} /></View>}>
      <Row style={{ paddingHorizontal: 20, paddingTop: 12, gap: 12 }}>
        <Pressable accessibilityLabel="Quay lại" onPress={() => navigation.goBack()} style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: colors.brown, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chevron-back" size={22} color={colors.brown} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <T size={19} weight={800}>Tổng kết và nộp báo cáo</T>
          <T size={12} color={colors.muted2}>{subtitle}</T>
        </View>
      </Row>
      <Body>
        <Card borderColor={showErr ? colors.alertText : undefined} style={{ gap: 10 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={15} weight={700} style={{ flex: 1 }}>Số lượng khách hàng tiếp cận</T>
            <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, borderWidth: 1.5, borderColor: colors.brown, backgroundColor: colors.orangeLight }}>
              <T size={11} weight={700}>SA tự điền</T>
            </View>
          </Row>
          <Row>
            {stepper('Giảm', 'remove', () => setN(n - 1), false)}
            <TextInput
              value={customers}
              onChangeText={(t: string) => setCustomers(t.replace(/\D/g, '').slice(0, 4))}
              keyboardType="number-pad"
              placeholder="0"
              accessibilityLabel="Số lượng khách hàng tiếp cận"
              style={{ flex: 1, minHeight: 52, borderRadius: 16, borderWidth: 1.5, borderColor: border, backgroundColor: colors.white, textAlign: 'center', fontSize: 24, fontWeight: '800', color: colors.brown }}
            />
            {stepper('Tăng', 'add', () => setN(n + 1), true)}
          </Row>
          <T size={12} color={showErr ? colors.alertText : colors.muted}>
            {err === 'too_few' ? `Số khách tiếp cận không thể ít hơn tổng đơn (${m.totalOrders}).`
              : err === 'missing' && tried ? 'Hãy điền số lượng khách hàng tiếp cận trước khi nộp.'
              : 'Gồm tất cả khách bạn đã tư vấn hoặc mời dùng thử trong ca.'}
          </T>
        </Card>

        <Row style={{ alignItems: 'stretch' }}>
          <View style={{ flex: 1 }}>
            <Card highlight style={{ gap: 6 }}>
              <T size={12} color={colors.muted2}>Tổng đơn</T>
              <T size={28} weight={800}>{m.totalOrders}</T>
            </Card>
          </View>
          <View style={{ flex: 1 }}>
            <Card highlight style={{ gap: 6 }}>
              <T size={12} color={colors.muted2}>Doanh số của ca</T>
              <T size={20} weight={800}>{formatVnd(m.sales)}</T>
            </Card>
          </View>
        </Row>

        <Card style={{ padding: 0, overflow: 'hidden' }}>
          {rows.map((r, i) => (
            <Row key={r.label} style={{ justifyContent: 'space-between', alignItems: 'flex-start', padding: 14, borderTopWidth: i === 0 ? 0 : 1, borderColor: colors.divider }}>
              <View style={{ flex: 1.3, gap: 2 }}>
                <T size={14} weight={700}>{r.label}</T>
                <T size={11} color={colors.muted}>{r.sub}</T>
              </View>
              <T size={15} weight={800} align="right" style={{ flex: 1 }}>{r.value}</T>
            </Row>
          ))}
        </Card>
        <T size={11} color={colors.muted} align="center">Các chỉ số trên được tự động tính từ đơn đã ghi nhận.</T>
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
