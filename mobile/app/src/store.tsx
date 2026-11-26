/** Trạng thái toàn app, đồng bộ với server (ca làm việc, đơn, báo cáo). Nguồn sự thật là server; app giữ bản chép để hiển thị nhanh. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AudioModule } from 'expo-audio';
import React, { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { enqueueAndFlush, fixOrder, reviewOrder, shiftDetail, ShiftOrder, shiftsToday, ShiftView, startShift as apiStart, submitShiftReport } from './api';
import { cachedCatalog, refreshCatalog } from './catalogStore';
import { Order, OrderLine, Settings as UiSettings, Shift, Store, User } from './domain';
import { hhmmFromUtc } from './logic/dates';
import { Order as ParsedOrder, PARSER_VERSION } from './parser';
import { getQueue } from './storage';
import { Settings as ServerSettings } from './types';

const UI_KEY = 'anhoa_ui';

interface State {
  ready: boolean;
  user: User | null;
  store: Store;
  shifts: Shift[];
  activeShift: ShiftView | null;
  orders: Order[];
  reviewed: Record<string, boolean>;
  micAllowed: boolean;
  settings: UiSettings;
  mtdBefore: number;
  customersByShift: Record<string, number>;
  pending: number; // số bản ghi chưa gửi xong lên server
  error: string;
}

export interface Draft {
  uri: string | null; // file ghi âm trên máy (null nếu không có)
  ms: number;
  transcript: string;
  engine: string;
  orders: ParsedOrder[] | null;
}

interface Ctx {
  state: State;
  server: ServerSettings;
  setServer: (s: ServerSettings) => void;
  signOut: () => void;
  refresh: () => Promise<void>;
  startShift: () => Promise<void>;
  /** Lưu đơn mới (đưa vào hàng đợi rồi gửi). Trả về lỗi nếu có. */
  saveRecording: (d: Draft, lines: OrderLine[], closing: 'yes' | 'no' | 'none', seconds: number) => Promise<string | null>;
  editOrder: (o: Order, lines: OrderLine[]) => Promise<void>;
  toggleReview: (o: Order) => Promise<void>;
  submitReport: (customers: number, note?: string) => Promise<void>;
  setUi: (patch: Partial<UiSettings>) => void;
  allowMic: () => Promise<void>;
  flush: () => Promise<string | undefined>;
}

const AppContext = createContext<Ctx | null>(null);

const slots = (today: ShiftView[]): Shift[] =>
  [1, 2].map((idx) => {
    const s = today.find((x) => x.idx === idx);
    return {
      id: s?.id ?? `slot-${idx}`, idx, name: `Ca ${idx}`,
      status: s ? (s.status === 'submitted' ? 'submitted' : 'in_progress') : 'not_started',
      startedAt: s?.started_at,
    } as Shift;
  });

export function AppProvider({ server, setServer, onSignOut, children }: {
  server: ServerSettings; setServer: (s: ServerSettings) => void; onSignOut: () => void; children: ReactNode;
}): React.ReactElement {
  const [state, setState] = useState<State>({
    ready: false, user: null, store: { name: '', counter: '' }, shifts: slots([]), activeShift: null, orders: [], reviewed: {},
    micAllowed: true, settings: { notify: true, largeText: false }, mtdBefore: 0, customersByShift: {}, pending: 0, error: '',
  });
  const srv = useRef(server);
  srv.current = server;

  useEffect(() => {
    AsyncStorage.getItem(UI_KEY).then((raw) => { if (raw) setState((s) => ({ ...s, settings: { ...s.settings, ...JSON.parse(raw) } })); }).catch(() => {});
    AudioModule.getRecordingPermissionsAsync().then((p) => setState((s) => ({ ...s, micAllowed: p.granted }))).catch(() => {});
  }, []);

  const mapOrders = useCallback(async (list: ShiftOrder[], shiftId: string | null): Promise<{ orders: Order[]; reviewed: Record<string, boolean> }> => {
    const cat = await cachedCatalog();
    const reviewed: Record<string, boolean> = {};
    const out: Order[] = [];
    // đơn còn trong hàng đợi (chưa lên server) vẫn hiện, gắn nhãn "chờ gửi"
    for (const p of await getQueue()) {
      if (!shiftId || p.shiftId !== shiftId || p.sessionId || !p.orders) continue;
      p.orders.forEach((o, i) => out.push({
        id: `q-${p.cid}-${i}`, pending: true, time: hhmmFromUtc(new Date(p.createdAt).toISOString().slice(0, 19).replace('T', ' ')),
        status: o.items.some((it) => it.need_confirm) ? 'check' : 'ok', note: 'Đang chờ gửi lên server',
        lines: o.items.map((it) => ({
          skuId: it.sku_id, name: it.sku_name, unitPrice: it.price ?? 0, originalPrice: it.original_price ?? it.price ?? 0, qty: it.qty,
          premium: !!cat?.skus[it.sku_id]?.premium, uncertain: it.need_confirm,
        })),
      }));
    }
    for (const o of [...list].reverse()) {
      const id = String(o.id);
      reviewed[id] = o.reviewed;
      out.push({
        id, orderId: o.id, sessionId: o.session_id, hasAudio: o.has_audio, time: hhmmFromUtc(o.created_at), reviewed: o.reviewed,
        status: o.needs_review && !o.reviewed ? 'check' : 'ok',
        note: o.transcript ? `“${o.transcript}”` : '',
        lines: o.items.map((it) => ({
          skuId: it.sku_id, name: it.sku_name, unitPrice: it.price ?? 0, originalPrice: it.original_price ?? it.price ?? 0, qty: it.qty,
          premium: !!cat?.skus[it.sku_id]?.premium, uncertain: !!it.need_confirm && !o.reviewed,
        })),
      });
    }
    return { orders: out, reviewed };
  }, []);

  const refresh = useCallback(async () => {
    const s = srv.current;
    if (!s.token) return;
    try {
      const today = await shiftsToday(s);
      const active = today.open;
      let orders: Order[] = [], reviewed: Record<string, boolean> = {};
      if (active) ({ orders, reviewed } = await mapOrders((await shiftDetail(s, active.id)).orders, active.id));
      const pending = (await getQueue()).length;
      setState((st) => ({
        ...st, ready: true, error: '', activeShift: active, shifts: slots(today.shifts), orders, reviewed, mtdBefore: today.mtd_before, pending,
        user: { employeeId: s.saId, fullName: s.saName, supervisor: '' }, store: { name: s.store, counter: '' },
        customersByShift: Object.fromEntries(today.shifts.filter((x) => x.customers != null).map((x) => [x.id, x.customers as number])),
      }));
    } catch (e: any) {
      setState((st) => ({ ...st, ready: true, error: String(e?.message || e), user: { employeeId: s.saId, fullName: s.saName, supervisor: '' }, store: { name: s.store, counter: '' } }));
    }
  }, [mapOrders]);

  useEffect(() => { refresh(); refreshCatalog(server).catch(() => {}); }, [server.token]);  // eslint-disable-line react-hooks/exhaustive-deps

  const flush = useCallback(async () => {
    const r = await enqueueAndFlush(srv.current);
    await refresh();
    return r.error;
  }, [refresh]);

  const startShift = useCallback(async () => { await apiStart(srv.current); await refresh(); }, [refresh]);

  const saveRecording: Ctx['saveRecording'] = useCallback(async (d, lines, closing, seconds) => {
    const shift = state.activeShift;
    if (!shift) return 'Chưa bắt đầu ca';
    const items = lines.map((l) => ({
      raw: '', qty: l.qty, qty_assumed: false, price: l.unitPrice, original_price: l.originalPrice, price_missing: l.unitPrice <= 0,
      sku_id: l.skuId ?? '', sku_name: l.name, conf: 1, candidates: [], need_confirm: !!l.uncertain || l.unitPrice !== l.originalPrice || l.unitPrice <= 0,
    }));
    const order: ParsedOrder = {
      closing_text: '', items, customer_confirm: closing, customer_evidence: null, confirm_source: 'app',
      needs_review: items.some((i) => i.need_confirm), missing_price: items.some((i) => i.price_missing),
    };
    const r = await enqueueAndFlush(srv.current, {
      uri: d.uri ?? '', durationMs: seconds * 1000, transcript: d.transcript || ' ', engine: d.engine, orders: [order],
      parserVersion: PARSER_VERSION, shiftId: shift.id,
    });
    await refresh();
    return r.error ?? null;
  }, [state.activeShift, refresh]);

  const editOrder: Ctx['editOrder'] = useCallback(async (o, lines) => {
    if (!o.orderId) throw new Error('Đơn chưa gửi lên server, hãy đợi gửi xong rồi sửa');
    await fixOrder(srv.current, o.orderId, lines.map((l) => ({ sku_id: l.skuId ?? '', qty: l.qty, price: l.unitPrice, original_price: l.originalPrice })));
    await refresh();
  }, [refresh]);

  const toggleReview: Ctx['toggleReview'] = useCallback(async (o) => {
    if (!o.orderId) return;
    const next = !state.reviewed[o.id];
    setState((st) => ({ ...st, reviewed: { ...st.reviewed, [o.id]: next } }));
    try { await reviewOrder(srv.current, o.orderId, next); }
    catch (e) { setState((st) => ({ ...st, reviewed: { ...st.reviewed, [o.id]: !next } })); throw e; }
  }, [state.reviewed]);

  const submitReport: Ctx['submitReport'] = useCallback(async (customers, note) => {
    if (!state.activeShift) throw new Error('Chưa có ca đang làm');
    await submitShiftReport(srv.current, state.activeShift.id, customers, note ?? '');
    await refresh();
  }, [state.activeShift, refresh]);

  const setUi = useCallback((patch: Partial<UiSettings>) => {
    setState((st) => {
      const settings = { ...st.settings, ...patch };
      AsyncStorage.setItem(UI_KEY, JSON.stringify(settings)).catch(() => {});
      return { ...st, settings };
    });
  }, []);

  const allowMic = useCallback(async () => {
    const p = await AudioModule.requestRecordingPermissionsAsync();
    setState((st) => ({ ...st, micAllowed: p.granted }));
  }, []);

  const value = useMemo<Ctx>(() => ({
    state, server, setServer, signOut: onSignOut, refresh, startShift, saveRecording, editOrder, toggleReview, submitReport, setUi, allowMic, flush,
  }), [state, server, setServer, onSignOut, refresh, startShift, saveRecording, editOrder, toggleReview, submitReport, setUi, allowMic, flush]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

/** Dùng ở chỗ có thể nằm ngoài AppProvider (màn đăng nhập). */
export function useAppMaybe(): Ctx | null {
  return useContext(AppContext);
}

export function useApp(): Ctx {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp phải nằm trong AppProvider');
  return ctx;
}

/** Ca đang làm (đã bắt đầu, chưa nộp báo cáo), nếu có. */
export function useActiveShift(): Shift | undefined {
  return useApp().state.shifts.find((s) => s.status === 'in_progress');
}
