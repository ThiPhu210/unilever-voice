import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { downloadAudio } from '../api';
import AudioPlayer from '../AudioPlayer';
import { cachedCatalog } from '../catalogStore';
import { plain } from '../format';
import { Body, Btn, Scroller, Card, Pill, Row, Screen, T, useToast } from '../ui/ui';
import { hhmm } from '../logic/dates';
import { formatVnd } from '../logic/format';
import { ScreenProps } from '../nav';
import { useApp } from '../store';
import { colors } from '../ui/theme';
import { DraftLine, Order, OrderLine } from '../domain';

const toOrderLine = (l: DraftLine): OrderLine => ({
  skuId: l.skuId,
  name: l.name,
  unitPrice: l.unitPrice,
  originalPrice: l.originalPrice,
  qty: l.qty,
  premium: l.premium,
  uncertain: !l.confirmed
});

const fromOrderLine = (l: OrderLine, i: number): DraftLine => ({
  id: 'e' + i,
  skuId: l.skuId ?? '',
  name: l.name,
  candidates: [],
  unitPrice: l.unitPrice,
  originalPrice: l.originalPrice,
  qty: l.qty,
  confirmed: !l.uncertain,
  premium: l.premium
});

const QTY_MAX = 999;
const inputBox = { minHeight: 44, borderRadius: 12, borderWidth: 1.5, borderColor: colors.brown, paddingHorizontal: 12, fontSize: 16, color: colors.brown, backgroundColor: colors.white } as const;

/** Ô số lượng: gõ trực tiếp (1–999) hoặc dùng nút +/-. Đang gõ rỗng thì chưa đổi số, rời ô mà rỗng/0 thì trả về số cũ. */
function QtyInput({ value, onChange, onFocus, label }: { value: number; onChange: (n: number) => void; onFocus: () => void; label: string }): React.ReactElement {
  const [text, setText] = useState(String(value));
  useEffect(() => { if (parseInt(text, 10) !== value && text !== '') setText(String(value)); }, [value]);  // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <TextInput
      value={text}
      onChangeText={(x: string) => {
        const d = x.replace(/\D/g, '').slice(0, 3);
        setText(d);
        const n = parseInt(d, 10);
        if (n >= 1) onChange(Math.min(QTY_MAX, n));
      }}
      onFocus={onFocus}
      onBlur={() => { if (!(parseInt(text, 10) >= 1)) setText(String(value)); }}
      keyboardType="number-pad"
      selectTextOnFocus
      maxLength={3}
      accessibilityLabel={label}
      style={{ ...inputBox, minWidth: 64, textAlign: 'center', fontWeight: '800' }}
    />
  );
}

// Màn hình 5: Xác nhận đơn. SA nghe lại, chỉnh số lượng, sửa đơn giá (không cần lý do), chọn lại sản phẩm chưa rõ.
// Đơn còn sản phẩm chưa chắc chắn vẫn lưu được và bị đánh dấu "Cần kiểm tra".
export default function ConfirmScreen({ navigation, route }: ScreenProps<'Confirm'>): React.ReactElement {
  const { transcript, seconds, editOrderId, draft } = route.params;
  const { state, server, saveRecording, editOrder } = useApp();
  const toast = useToast();
  const existing = editOrderId ? state.orders.find((o) => o.orderId === editOrderId) : undefined;
  const [audioUri, setAudioUri] = useState<string | null>(draft?.uri ?? null);
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState('');
  const [skuList, setSkuList] = useState<{ sku_id: string; name: string; premium?: boolean }[]>([]);
  const [saving, setSaving] = useState(false);

  const [lines, setLines] = useState<DraftLine[] | null>(null);
  const [editId, setEditId] = useState('');
  const [draftPrice, setDraftPrice] = useState('');
  const [saved, setSaved] = useState<Order | null>(null);
  const [kbd, setKbd] = useState(false);
  const scroller = useRef<Scroller>(null);
  const ys = useRef<Record<string, number>>({});

  useEffect(() => {
    const a = Keyboard.addListener('keyboardDidShow', () => setKbd(true));
    const b = Keyboard.addListener('keyboardDidHide', () => setKbd(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  // Ô nhập nằm trong danh sách cuộn: cuộn thẻ đang sửa lên trên bàn phím
  const reveal = (id: string): void => { setTimeout(() => scroller.current?.scrollTo({ y: Math.max(0, (ys.current[id] ?? 0) - 8), animated: true }), 300); };

  useEffect(() => {
    cachedCatalog().then((c) => { if (c) setSkuList(Object.values(c.skus)); }).catch(() => {});
  }, []);

  useEffect(() => {
    if (existing) {
      setLines(existing.lines.map(fromOrderLine));
      if (existing.sessionId && existing.hasAudio) downloadAudio(server, existing.sessionId).then(setAudioUri).catch(() => {});
      return;
    }
    const cat = skuList.length ? Object.fromEntries(skuList.map((x) => [x.sku_id, x])) : {};
    const items = (draft?.orders ?? []).flatMap((o) => o.items);
    setLines(items.map((it, i) => ({
      id: 'd' + i, skuId: it.sku_id, name: it.sku_name,
      candidates: (it.candidates ?? []).filter((c) => c.sku_id !== it.sku_id).map((c) => ({ skuId: c.sku_id, name: c.name })),
      unitPrice: it.price_missing ? 0 : it.price, originalPrice: it.price_missing ? 0 : it.price, qty: it.qty,
      confirmed: !it.need_confirm, premium: !!(cat as any)[it.sku_id]?.premium,
    })));
  }, [existing?.id, skuList.length]);  // eslint-disable-line react-hooks/exhaustive-deps

  const matches = useMemo(() => {
    const q = plain(query);
    return (q ? skuList.filter((x) => plain(x.name).includes(q)) : skuList).slice(0, 30);
  }, [query, skuList]);

  if (!lines) {
    return <Screen><Body><T size={14} color={colors.muted}>Đang chuẩn bị đơn…</T></Body></Screen>;
  }

  const patch = (id: string, p: Partial<DraftLine>): void => setLines(lines.map((l) => (l.id === id ? { ...l, ...p } : l)));
  const uncertain = lines.filter((l) => !l.confirmed);
  const cc = (draft?.orders ?? []).map((o) => o.customer_confirm);
  const closing: 'yes' | 'no' | 'none' = cc.includes('yes') ? 'yes' : cc.includes('no') ? 'no' : 'none';
  const totalQty = lines.reduce((a, l) => a + l.qty, 0);
  const totalMoney = lines.reduce((a, l) => a + l.qty * l.unitPrice, 0);

  const savePrice = (l: DraftLine): void => {
    const n = parseInt(draftPrice, 10);
    if (!(n > 0)) { toast.show('Nhập đơn giá lớn hơn 0'); return; }
    patch(l.id, { unitPrice: n }); // originalPrice giữ nguyên: server lưu cả giá gốc và giá đã sửa
    setEditId('');
    setDraftPrice('');
    toast.show('Đã cập nhật đơn giá ' + l.name);
  };

  const save = (): void => {
    if (lines.length === 0) { toast.show('Đơn chưa có sản phẩm nào để lưu'); return; }
    if (saving) return;
    if (lines.some((l) => !(l.unitPrice > 0))) { toast.show('Có sản phẩm chưa có đơn giá, hãy nhập giá'); return; }
    const out = lines.map(toOrderLine);
    const order: Order = {
      id: existing?.id ?? 'o' + Date.now(), time: existing?.time ?? hhmm(new Date()), lines: out,
      status: uncertain.length > 0 ? 'check' : 'ok', note: transcript ? `“${transcript}”` : existing?.note ?? '',
    };
    setSaving(true);
    const run = existing
      ? editOrder(existing, out).then(() => null)
      : saveRecording(draft ?? { uri: null, ms: seconds * 1000, transcript, engine: 'manual', orders: null }, out, closing, seconds);
    run.then((err) => {
      if (err) toast.show(err);   // lỗi mạng: đơn đã được giữ trong hàng đợi, sẽ tự gửi lại
      setSaved(order);
    }).catch((e: any) => toast.show(String(e?.message || e))).finally(() => setSaving(false));
  };

  const addSku = (x: { sku_id: string; name: string; premium?: boolean }): void => {
    setLines([...lines, { id: 'n' + Date.now(), skuId: x.sku_id, name: x.name, candidates: [], unitPrice: 0, originalPrice: 0, qty: 1, confirmed: false, premium: !!x.premium }]);
    setPicker(false);
    setQuery('');
    toast.show('Đã thêm ' + x.name + '. Nhập đơn giá.');
  };

  if (saved) {
    return (
      <Screen>
        <Body>
          <Card highlight style={{ gap: 12, marginTop: 40 }}>
            <Ionicons name="checkmark-circle" size={40} color={colors.okText} />
            <T size={20} weight={800}>Đã lưu đơn</T>
            <T size={14}>{totalQty} sản phẩm, tổng {formatVnd(totalMoney)}</T>
            {saved.status === 'check' ? (
              <T size={13} weight={600} color={colors.alertText}>Cần kiểm tra: {uncertain.map((l) => l.name).join(', ')}. Bạn kiểm tra lại ở bước cuối ca.</T>
            ) : null}
            <Btn label="Về Trang chủ" onPress={() => navigation.navigate('Home')} />
          </Card>
        </Body>
      </Screen>
    );
  }

  return (
    <Screen
      keyboard
      footer={kbd ? null : (
        <View style={{ padding: 16, backgroundColor: colors.white, borderTopWidth: 1.5, borderColor: colors.brown, gap: 10 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={13} color={colors.muted}>{totalQty} sản phẩm</T>
            <T size={18} weight={800}>{formatVnd(totalMoney)}</T>
          </Row>
          <Row>
            {existing ? null : <Btn flex label="Ghi lại" variant="secondary" onPress={() => navigation.replace('Record')} />}
            <Btn flex label={saving ? 'Đang lưu…' : 'Lưu đơn'} onPress={save} />
          </Row>
        </View>
      )}
    >
      <Body gap={12} scrollRef={scroller} bottomPad={kbd ? 120 : 0}>
        <T size={22} weight={800} style={{ paddingTop: 16 }}>Xác nhận đơn</T>

        {audioUri ? (
          <Card style={{ padding: 12, gap: 8 }}>
            <AudioPlayer uri={audioUri} />
            <T size={11} color={colors.muted}>Lời khách xác nhận ở cuối đoạn ghi âm</T>
          </Card>
        ) : existing && !existing.hasAudio ? (
          <T size={12} color={colors.muted}>Đơn này chưa có bản ghi âm để nghe lại.</T>
        ) : null}

        {uncertain.length > 0 ? (
          <View style={{ padding: 12, borderRadius: 14, backgroundColor: colors.alertBg, borderWidth: 1.5, borderColor: colors.alertText }}>
            <T size={13} weight={600} color={colors.alertText}>{uncertain.length} sản phẩm cần kiểm tra. Bạn vẫn có thể lưu đơn và kiểm tra sau.</T>
          </View>
        ) : null}

        <Row style={{ justifyContent: 'space-between' }}>
          <T size={14} weight={700}>Sản phẩm trong đơn</T>
          <T size={12} color={colors.muted}>{lines.length} dòng</T>
        </Row>

        {lines.map((l) => {
          const edited = l.unitPrice !== l.originalPrice;
          const editing = editId === l.id;
          return (
            <View key={l.id} onLayout={(e) => { ys.current[l.id] = e.nativeEvent.layout.y; }}>
            <Card borderColor={l.confirmed ? colors.cardBorder : colors.alertText} style={{ gap: 10 }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}>
                  <T size={15} weight={700}>{l.name}</T>
                  <T size={12} color={colors.muted}>{edited ? 'giá đã sửa' : 'giá theo ghi âm'}</T>
                </View>
                <Pressable accessibilityLabel={'Xoá ' + l.name} onPress={() => { setLines(lines.filter((x) => x.id !== l.id)); toast.show('Đã xoá ' + l.name); }} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="trash-outline" size={20} color={colors.alertText} />
                </Pressable>
              </Row>

              {!l.confirmed && l.candidates.length > 0 ? (
                <View style={{ gap: 6 }}>
                  <T size={12} weight={600} color={colors.alertText}>Chưa chắc đúng sản phẩm, chọn lại nếu cần</T>
                  {l.candidates.map((c) => (
                    <Btn key={c.skuId} small label={c.name} variant="secondary" onPress={() => patch(l.id, { skuId: c.skuId, name: c.name, candidates: [], confirmed: true })} />
                  ))}
                </View>
              ) : null}
              {!l.confirmed ? (
                <Btn small label="Đã kiểm tra, đúng sản phẩm" variant="secondary" onPress={() => patch(l.id, { confirmed: true })} />
              ) : null}

              <Row style={{ justifyContent: 'space-between' }}>
                <Row gap={6}>
                  <Pressable accessibilityLabel="Giảm số lượng" onPress={() => patch(l.id, { qty: Math.max(1, l.qty - 1) })} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: colors.brown, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="remove" size={20} color={colors.brown} />
                  </Pressable>
                  <QtyInput value={l.qty} label={'Số lượng ' + l.name} onFocus={() => reveal(l.id)} onChange={(n) => patch(l.id, { qty: n })} />
                  <Pressable accessibilityLabel="Tăng số lượng" onPress={() => patch(l.id, { qty: Math.min(QTY_MAX, l.qty + 1) })} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: colors.brown, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="add" size={20} color={colors.brown} />
                  </Pressable>
                </Row>
                <T size={16} weight={800}>{formatVnd(l.qty * l.unitPrice)}</T>
              </Row>

              {editing ? (
                <Row>
                  <TextInput
                    value={draftPrice}
                    onChangeText={(t: string) => setDraftPrice(t.replace(/\D/g, '').slice(0, 9))}
                    keyboardType="number-pad"
                    autoFocus
                    onFocus={() => reveal(l.id)}
                    accessibilityLabel={'Đơn giá mới của ' + l.name}
                    style={{ flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1.5, borderColor: colors.brown, paddingHorizontal: 12, fontSize: 16, color: colors.brown, backgroundColor: colors.white }}
                  />
                  <Btn small label="Lưu" onPress={() => savePrice(l)} />
                  <Btn small label="Huỷ" variant="secondary" onPress={() => { setEditId(''); setDraftPrice(''); }} />
                </Row>
              ) : (
                <Pressable accessibilityLabel={'Sửa đơn giá ' + l.name} onPress={() => { setEditId(l.id); setDraftPrice(String(l.unitPrice)); }} style={{ minHeight: 44, borderRadius: 12, borderWidth: 1.5, borderColor: colors.brown, backgroundColor: edited ? colors.pendingBg : colors.white, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 }}>
                  <T size={13} color={colors.muted2}>Đơn giá</T>
                  <Row gap={6}>
                    <T size={14} weight={700}>{formatVnd(l.unitPrice)}</T>
                    <Ionicons name="create-outline" size={16} color={colors.brown} />
                  </Row>
                </Pressable>
              )}
              {edited ? <Pill text={'Ghi âm: ' + formatVnd(l.originalPrice)} bg={colors.pendingBg} color={colors.pendingText} /> : null}
            </Card>
            </View>
          );
        })}

        <Btn label="Thêm sản phẩm" variant="secondary" onPress={() => setPicker(true)} />
      </Body>
      <Modal visible={picker} animationType="slide" onRequestClose={() => setPicker(false)} statusBarTranslucent>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 12 }}>
              <T size={18} weight={700}>Thêm sản phẩm</T>
              <Pressable accessibilityRole="button" accessibilityLabel="Đóng, không thêm sản phẩm" onPress={() => { setPicker(false); setQuery(''); }} style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }}>
                <Ionicons name="close" size={24} color={colors.brown} />
                <T size={14} weight={700}>Đóng</T>
              </Pressable>
            </View>
            <View style={{ paddingHorizontal: 20, paddingVertical: 10 }}>
              <TextInput value={query} onChangeText={setQuery} placeholder="Tìm theo tên sản phẩm" autoFocus accessibilityLabel="Tìm sản phẩm" style={inputBox} />
            </View>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
              {matches.length === 0 ? <T size={13} color={colors.muted}>Không tìm thấy sản phẩm (cần tải danh mục khi có mạng).</T> : null}
              {matches.map((x) => (
                <Pressable key={x.sku_id} onPress={() => addSku(x)} style={{ minHeight: 48, justifyContent: 'center', paddingVertical: 6, borderBottomWidth: 1, borderColor: colors.divider }}>
                  <T size={14}>{x.name}</T>
                </Pressable>
              ))}
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
      {toast.node}
    </Screen>
  );
}
