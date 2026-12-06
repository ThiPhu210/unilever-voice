import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { cachedCatalog, loadCatalog } from '../catalogStore';
import { formatVnd } from '../logic/format';
import { ScreenProps } from '../nav';
import { Item, Order as ParsedOrder, parseTranscript } from '../parser';
import { Draft, useApp } from '../store';
import { offlineStatus, SttSession, startStt, sttSupport, transcribeFile } from '../stt';
import { colors } from '../ui/theme';
import { Body, Btn, Card, Pill, Row, Screen, Sheet, T, useToast } from '../ui/ui';

const MAX_MS = 3 * 60 * 1000; // cuộc tư vấn < 1 phút; quá 3 phút thì tự dừng
const tick = (): Promise<void> => new Promise<void>((r) => setTimeout(r, 0));

// Màn hình 4: Ghi âm đơn hàng. Ghi âm liên tục (gồm lời xác nhận của khách), chữ hiện theo thời gian thực.
// Nhận dạng + tách đơn chạy NGAY TRÊN MÁY (iOS / Android 13+). Không còn luồng gửi âm thanh lên server để dịch: máy không hỗ trợ thì báo rõ lý do.
export default function RecordScreen({ navigation }: ScreenProps<'Record'>): React.ReactElement {
  const toast = useToast();
  const { server } = useApp();
  const support = useMemo(() => sttSupport(), []);
  const session = useRef<SttSession | null>(null);
  const offlineRun = useRef(false);
  const startedAt = useRef(0);
  const finishing = useRef(false);

  const [sec, setSec] = useState(0);
  const [recording, setRecording] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [chips, setChips] = useState<Item[]>([]);

  const begin = async (): Promise<void> => {
    if (!support.ok) return;
    try {
      const cat = await cachedCatalog();
      offlineRun.current = !!server.offlineStt && (await offlineStatus()).installed;
      session.current = await startStt({
        offline: offlineRun.current, hotwords: cat?.hotwords ?? [], onPartial: setText,
        onEnded: () => { if (session.current) void finish(); },
      });
      startedAt.current = Date.now();
      setRecording(true);
      void activateKeepAwakeAsync('rec');
    } catch (e: any) {
      toast.show('Không bật được micro: ' + String(e?.message || e));
    }
  };

  useEffect(() => {
    void begin();
    return () => { session.current?.abort(); session.current = null; deactivateKeepAwake('rec'); };
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => {
      const ms = Date.now() - startedAt.current;
      setSec(Math.floor(ms / 1000));
      if (ms > MAX_MS) void finish();
    }, 500);
    return () => clearInterval(id);
  }, [recording]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Gợi ý sản phẩm theo thời gian thực: parse phần chữ đã nghe (không chặn giao diện)
  useEffect(() => {
    if (!text) { setChips([]); return; }
    const t = setTimeout(async () => {
      try {
        const cat = await cachedCatalog();
        if (cat) setChips(parseTranscript(text, cat).orders.flatMap((o) => o.items));
      } catch { /* parser lỗi thì bỏ qua gợi ý */ }
    }, 400);
    return () => clearTimeout(t);
  }, [text]);

  const finish = async (): Promise<void> => {
    if (finishing.current) return;
    finishing.current = true;
    setBusy(true);
    const ms = Date.now() - startedAt.current;
    setRecording(false);
    deactivateKeepAwake('rec');
    try {
      const sess = session.current;
      session.current = null;
      if (!sess) throw new Error('Phiên ghi âm đã kết thúc');
      const r = await sess.stop();
      if (!r.uri) throw new Error('Không lưu được file ghi âm' + (r.error ? ` (${r.error})` : ''));
      const cat = await cachedCatalog();
      let transcript = r.transcript.trim();
      if (!transcript) transcript = (await transcribeFile(r.uri, cat?.hotwords ?? [], offlineRun.current)).trim();
      let orders: ParsedOrder[] | null = null;
      if (transcript) {
        try {
          const catalog = cat ?? (await loadCatalog(server));
          if (catalog) { await tick(); orders = parseTranscript(transcript, catalog).orders; }
        } catch (e) {
          console.warn('Parser trên máy lỗi:', e);
        }
      }
      const draft: Draft = { uri: r.uri, ms, transcript, engine: r.engine, orders };
      navigation.replace('Confirm', { transcript, seconds: Math.round(ms / 1000), draft });
    } catch (e: any) {
      finishing.current = false;
      setBusy(false);
      toast.show('Lỗi: ' + String(e?.message || e));
    }
  };

  const discard = (): void => {
    session.current?.abort();
    session.current = null;
    setConfirming(false);
    setRecording(false);
    navigation.goBack();
  };

  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');

  return (
    <Screen>
      <Body gap={14}>
        <Row style={{ justifyContent: 'space-between', paddingTop: 16 }}>
          <Row gap={8}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: recording ? '#E5383B' : colors.dashed }} />
            <T size={14} weight={700}>{busy ? 'Đang xử lý…' : recording ? 'Đang nghe' : support.ok ? 'Đang khởi động micro…' : 'Không ghi âm được'}</T>
          </Row>
          <T size={22} weight={800}>{mm}:{ss}</T>
        </Row>

        <View style={{ padding: 12, borderRadius: 14, backgroundColor: colors.orangeLight, borderWidth: 1.5, borderColor: colors.brown }}>
          <T size={13} weight={600}>Cuộc trò chuyện đang được ghi âm, gồm cả lời xác nhận của khách.</T>
        </View>

        {support.ok ? (
          <Card style={{ minHeight: 120, borderStyle: 'dashed', borderColor: colors.dashed }}>
            <T size={16} color={text ? colors.brown : colors.muted}>{text || 'Hãy nói tên sản phẩm, số lượng và giá…'}</T>
          </Card>
        ) : (
          <Card borderColor={colors.alertText} style={{ gap: 6 }}>
            <T size={14} weight={700} color={colors.alertText}>Máy này chưa ghi âm nhận dạng được</T>
            <T size={13} color={colors.muted2}>Lý do: {support.reason}. Cần Android 13 trở lên, có dịch vụ giọng nói của Google và đã cấp quyền micro. Bạn vẫn có thể nhập đơn tay ở bước xác nhận.</T>
          </Card>
        )}

        {support.ok ? (
          <>
            <Row style={{ justifyContent: 'space-between' }}>
              <T size={14} weight={700}>Sản phẩm nhận diện được</T>
              <T size={12} color={colors.muted}>{chips.length ? chips.length + ' sản phẩm' : ''}</T>
            </Row>
            {chips.map((c, i) => (
              <Card key={i} borderColor={c.need_confirm ? colors.alertText : colors.cardBorder} style={{ padding: 12, gap: 4 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T size={14} weight={700} style={{ flex: 1 }}>{c.qty} × {c.sku_name}</T>
                  <T size={14} weight={800}>{c.price_missing ? 'Chưa có giá' : formatVnd(c.price)}</T>
                </Row>
                {c.need_confirm ? <Pill text="Cần kiểm tra" bg={colors.alertBg} color={colors.alertText} /> : null}
              </Card>
            ))}
          </>
        ) : null}
      </Body>

      <View style={{ flexDirection: 'row', gap: 10, padding: 16, backgroundColor: colors.white, borderTopWidth: 1.5, borderColor: colors.brown }}>
        {support.ok ? (
          <>
            <Btn flex label="Huỷ" variant="secondary" onPress={() => setConfirming(true)} />
            <Btn flex label={busy ? 'Đang xử lý…' : 'Xong'} variant={recording && !busy ? 'primary' : 'blocked'} onPress={() => { if (recording && !busy) void finish(); }} />
          </>
        ) : (
          <>
            <Btn flex label="Quay lại" variant="secondary" onPress={() => navigation.goBack()} />
            <Btn flex label="Nhập đơn tay" onPress={() => navigation.replace('Confirm', { transcript: '', seconds: 0, draft: { uri: null, ms: 0, transcript: '', engine: 'manual', orders: null } })} />
          </>
        )}
      </View>

      <Sheet visible={confirming} onClose={() => setConfirming(false)}>
        <T size={18} weight={700}>Hủy đơn này?</T>
        <T size={14} color={colors.muted2}>Đoạn ghi âm vừa rồi sẽ bị bỏ.</T>
        <Row>
          <Btn flex label="Tiếp tục ghi âm" variant="secondary" onPress={() => setConfirming(false)} />
          <Btn flex label="Hủy đơn" variant="danger" onPress={discard} />
        </Row>
      </Sheet>
      {toast.node}
    </Screen>
  );
}
