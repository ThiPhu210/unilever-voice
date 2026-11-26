import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { addOrder, downloadAudio, fixOrder, getCatalog, getSession } from "../api";
import AudioPlayer from "../AudioPlayer";
import { BackButton, Banner, Button, Card, IconButton, LinkText, Pill, Row, T, TextScaleContext } from "../components";
import { fmtTime, inputToPrice, plain, priceToInput, vnd } from "../format";
import { colors, fonts, MIN_TOUCH } from "../theme";
import { CatalogItem, Order, SessionDetail, Settings } from "../types";

type Line = {
  key: string; sku_id: string; sku_name: string; qty: number; priceTxt: string;
  uncertain: boolean; cands: { sku_id: string; name: string }[];
};
let seq = 0;
const newKey = () => `r${++seq}`;

const CONFIRM: Record<string, [string, "ok" | "bad" | "muted"]> = {
  yes: ["Khách đồng ý", "ok"], no: ["Khách từ chối", "bad"], none: ["Khách chưa phản hồi", "muted"],
};

function toRows(o: Order | null): Line[] {
  if (!o) return [];
  return o.items.map((i) => ({
    key: newKey(), sku_id: i.sku_id, sku_name: i.sku_name, qty: i.qty, priceTxt: priceToInput(i.price),
    uncertain: i.need_confirm && !o.reviewed,
    cands: (i.candidates || []).map((c) => ({ sku_id: c.sku_id, name: c.name })),
  }));
}
const sig = (rows: Line[]) => JSON.stringify(rows.map((r) => [r.sku_id, r.qty, inputToPrice(r.priceTxt)]));

/** Màn chọn SKU (đổi SKU hoặc thêm SKU mới) */
function SkuPicker({ visible, catalog, onPick, onClose }: {
  visible: boolean; catalog: CatalogItem[]; onPick: (c: CatalogItem) => void; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const scale = useContext(TextScaleContext);
  const [q, setQ] = useState("");
  useEffect(() => { if (visible) setQ(""); }, [visible]);
  const list = useMemo(() => {
    const k = plain(q.trim());
    return catalog.filter((c) => !k || plain(c.name).includes(k) || plain(c.sku_id).includes(k));
  }, [q, catalog]);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 8, paddingHorizontal: 20 }}>
        <Row style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <T size={22} weight={800} header>Chọn sản phẩm</T>
          <LinkText label="Đóng" onPress={onClose} />
        </Row>
        <TextInput
          style={{ minHeight: 52, borderWidth: 1.5, borderColor: colors.brown, borderRadius: 16, paddingHorizontal: 14, fontFamily: fonts[500], fontSize: 16 * scale, color: colors.brown, backgroundColor: colors.white, marginBottom: 8 }}
          placeholder="Tìm tên SKU, ví dụ: omo 800" placeholderTextColor={colors.muted}
          value={q} onChangeText={setQ} autoFocus autoCorrect={false} accessibilityLabel="Tìm sản phẩm" />
        <FlatList data={list} keyExtractor={(c) => c.sku_id} keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
          ListEmptyComponent={<T size={14} color={colors.muted} style={{ marginTop: 12 }}>Không có SKU nào khớp “{q}”.</T>}
          renderItem={({ item }) => (
            <Pressable onPress={() => onPick(item)} accessibilityRole="button" accessibilityLabel={item.name}
              style={({ pressed }) => ({ minHeight: 56, justifyContent: "center", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.divider, opacity: pressed ? 0.7 : 1 })}>
              <T size={15} weight={600}>{item.name}</T>
              <T size={12} color={colors.muted}>{item.unit}</T>
            </Pressable>
          )} />
      </View>
    </Modal>
  );
}

function OrderCard({ order, idx, settings, catalog, onSaved, sessionId }: {
  order: Order | null; idx: number; settings: Settings; catalog: CatalogItem[]; onSaved: () => void; sessionId?: string;
}) {
  const scale = useContext(TextScaleContext);
  const [rows, setRows] = useState<Line[]>(() => toRows(order));
  const [base, setBase] = useState(() => sig(toRows(order)));
  const [picker, setPicker] = useState<{ mode: "change"; key: string } | { mode: "add" } | null>(null);
  const [saving, setSaving] = useState(false);

  const isNew = !order;
  const dirty = sig(rows) !== base;
  const missing = rows.filter((r) => inputToPrice(r.priceTxt) === null).length;
  const needs = !!order && !!order.needs_review && !order.reviewed;
  const total = rows.reduce((a, r) => a + r.qty * (inputToPrice(r.priceTxt) ?? 0), 0);
  const canSave = rows.length > 0 && missing === 0 && (dirty || needs || isNew);

  const upd = (key: string, p: Partial<Line>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const del = (key: string) => setRows((rs) => rs.filter((r) => r.key !== key));

  async function save() {
    setSaving(true);
    try {
      const items = rows.map((r) => ({ sku_id: r.sku_id, qty: r.qty, price: inputToPrice(r.priceTxt) }));
      if (order) await fixOrder(settings, order.id, items); else await addOrder(settings, sessionId!, items);
      onSaved();
    } catch (e: any) { Alert.alert("Lỗi", String(e?.message || e)); }
    finally { setSaving(false); }
  }

  const [label, tone] = order ? CONFIRM[order.customer_confirm] : ["Nhập tay", "muted" as const];
  return (
    <Card tone={missing ? "bad" : needs ? "warn" : undefined} style={{ gap: 12 }}>
      <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <T size={17} weight={800}>{isNew ? "Thêm đơn thủ công" : `Đơn ${idx + 1}`}</T>
        <Row gap={6} style={{ flexWrap: "wrap", justifyContent: "flex-end", flex: 1 }}>
          {!!order?.reviewed && !dirty && <Pill text="Đã xác nhận" tone="ok" />}
          <Pill text={label} tone={tone} />
        </Row>
      </Row>

      {rows.map((r) => {
        const price = inputToPrice(r.priceTxt);
        return (
          <View key={r.key} style={{ borderRadius: 16, padding: 12, gap: 10, backgroundColor: colors.bg, borderWidth: 1.5, borderColor: r.uncertain ? colors.alertText : colors.cardBorder }}>
            <Row style={{ alignItems: "flex-start" }}>
              <Pressable style={{ flex: 1, minHeight: MIN_TOUCH, justifyContent: "center" }} onPress={() => setPicker({ mode: "change", key: r.key })}
                accessibilityRole="button" accessibilityLabel={`Đổi SKU ${r.sku_name}`}>
                <Row gap={6} style={{ alignItems: "flex-start" }}>
                  {r.uncertain && <Ionicons name="alert-circle" size={18} color={colors.alertText} style={{ marginTop: 2 }} />}
                  <T size={15} weight={700} color={r.uncertain ? colors.alertText : colors.brown} style={{ flex: 1 }}>{r.sku_name}</T>
                </Row>
                <T size={12} weight={700} color={colors.link} style={{ textDecorationLine: "underline" }}>Đổi sản phẩm</T>
              </Pressable>
              <IconButton icon="trash-outline" label={`Xoá ${r.sku_name}`} color={colors.alertText} onPress={() => del(r.key)} />
            </Row>

            {r.uncertain && r.cands.length > 0 && (
              <View style={{ gap: 6 }}>
                <T size={12} weight={600} color={colors.alertText}>Chưa chắc, có phải:</T>
                <Row gap={6} style={{ flexWrap: "wrap" }}>
                  {r.cands.map((c) => {
                    const on = c.sku_id === r.sku_id;
                    return (
                      <Pressable key={c.sku_id} accessibilityRole="button" accessibilityState={{ selected: on }}
                        onPress={() => upd(r.key, { sku_id: c.sku_id, sku_name: c.name, uncertain: false })}
                        style={{ minHeight: MIN_TOUCH, justifyContent: "center", borderWidth: 1.5, borderColor: colors.brown, borderRadius: 999, paddingHorizontal: 12, backgroundColor: on ? colors.orange : colors.white }}>
                        <T size={13} weight={600}>{c.name}</T>
                      </Pressable>
                    );
                  })}
                </Row>
              </View>
            )}

            <Row gap={14} style={{ alignItems: "flex-end" }}>
              <View style={{ gap: 4 }}>
                <T size={12} weight={600} color={colors.muted}>Số lượng</T>
                <Row gap={6}>
                  <IconButton icon="remove" label="Giảm số lượng" outlined onPress={() => upd(r.key, { qty: Math.max(1, r.qty - 1) })} />
                  <T size={16} weight={800} align="center" style={{ minWidth: 30 }}>{r.qty}</T>
                  <IconButton icon="add" label="Tăng số lượng" outlined onPress={() => upd(r.key, { qty: Math.min(999, r.qty + 1) })} />
                </Row>
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <T size={12} weight={600} color={price === null ? colors.alertText : colors.muted}>{price === null ? "Chưa có giá, nhập giá" : "Giá (nghìn đồng)"}</T>
                <View style={{ flexDirection: "row", alignItems: "center", minHeight: MIN_TOUCH, borderWidth: 1.5, borderColor: price === null ? colors.alertText : colors.brown, borderRadius: 12, paddingHorizontal: 12, backgroundColor: price === null ? colors.alertBg : colors.white }}>
                  <TextInput style={{ flex: 1, fontFamily: fonts[700], fontSize: 17 * scale, color: colors.brown, padding: 0 }} value={r.priceTxt}
                    onChangeText={(t) => upd(r.key, { priceTxt: t.replace(/[^0-9.,]/g, "") })}
                    keyboardType="decimal-pad" placeholder="vd 65" placeholderTextColor={colors.muted} accessibilityLabel={`Giá ${r.sku_name}`} />
                  <T size={12} color={colors.muted}>nghìn đ</T>
                </View>
              </View>
            </Row>
            {price !== null && (
              <T size={13} color={colors.muted2} align="right">
                {r.qty} × {vnd(price)} = <T size={13} weight={800} inline>{vnd(r.qty * price)}</T>
              </T>
            )}
          </View>
        );
      })}

      <Button kind="secondary" label="Thêm sản phẩm" onPress={() => setPicker({ mode: "add" })} />

      <Row style={{ justifyContent: "space-between", alignItems: "flex-end", paddingTop: 12, borderTopWidth: 1.5, borderStyle: "dashed", borderColor: colors.brown }}>
        <T size={14} weight={700} style={{ flex: 1 }}>Tổng đơn{missing ? ` (thiếu giá ${missing} SKU)` : ""}</T>
        <T size={22} weight={800}>{vnd(total)}</T>
      </Row>

      {(canSave || missing > 0 || needs) && (
        <Button
          label={saving ? "Đang lưu..." : missing ? `Còn ${missing} SKU chưa có giá` : isNew ? "Lưu đơn" : needs ? "Xác nhận đơn" : "Lưu chỉnh sửa"}
          disabled={!canSave || saving} onPress={save} />
      )}

      <SkuPicker visible={picker !== null} catalog={catalog} onClose={() => setPicker(null)}
        onPick={(c) => {
          if (picker?.mode === "change") upd(picker.key, { sku_id: c.sku_id, sku_name: c.name, uncertain: false });
          else if (picker?.mode === "add") setRows((rs) => [...rs, { key: newKey(), sku_id: c.sku_id, sku_name: c.name, qty: 1, priceTxt: "", uncertain: false, cands: [] }]);
          setPicker(null);
        }} />
    </Card>
  );
}

/** Tải file ghi âm từ server về máy rồi mới phát; lỗi thì hiện rõ lý do + nút thử lại. */
function ServerAudio({ settings, id }: { settings: Settings; id: string }) {
  const [uri, setUri] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let alive = true;
    setUri(null); setErr("");
    downloadAudio(settings, id)
      .then((u) => alive && setUri(u))
      .catch((e) => alive && setErr(String(e?.message || e)));
    return () => { alive = false; };
  }, [settings, id, tries]);
  if (uri) return <AudioPlayer uri={uri} />;
  if (err) return (
    <View style={{ gap: 10, marginTop: 4 }}>
      <T size={13} weight={600} color={colors.alertText}>Không tải được âm thanh: {err}</T>
      <Button small kind="secondary" label="Thử lại" onPress={() => setTries((t) => t + 1)} />
    </View>
  );
  return (
    <Row gap={10} style={{ marginTop: 6 }}>
      <ActivityIndicator color={colors.orangeDeep} />
      <T size={13} color={colors.muted}>Đang tải âm thanh...</T>
    </Row>
  );
}

export default function DetailScreen({ settings, id, onBack }: { settings: Settings; id: string; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const [s, setS] = useState<SessionDetail | null>(null);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [err, setErr] = useState("");
  const [showTx, setShowTx] = useState(false);
  const [manual, setManual] = useState(false);

  const load = useCallback(
    () => getSession(settings, id).then((d) => { setS(d); setErr(""); }).catch((e) => setErr(String(e?.message || e))),
    [settings, id]);
  useEffect(() => { load(); getCatalog(settings).then(setCatalog).catch(() => {}); }, [id]);
  useEffect(() => { // đang dịch giọng nói -> tự cập nhật
    if (!s || (s.status !== "queued" && s.status !== "processing")) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [s?.status, load]);

  const working = s && (s.status === "queued" || s.status === "processing");
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 40, gap: 14 }} keyboardShouldPersistTaps="handled">
        <BackButton label="Lịch sử" onPress={onBack} />
        {!!err && <Banner tone="bad" text={err} />}
        {!s && !err && <ActivityIndicator style={{ marginTop: 40 }} color={colors.orangeDeep} />}
        {s && (
          <>
            <View>
              <T size={22} weight={800} header>{fmtTime(s.created_at)}</T>
              <T size={13} color={colors.muted}>{s.store || "Chưa đặt điểm bán"}</T>
            </View>

            {working && (
              <Card highlight>
                <Row>
                  <ActivityIndicator color={colors.orangeDeep} />
                  <T size={14} style={{ flex: 1 }}>Đang dịch giọng nói và bắt SKU. Màn hình tự cập nhật, thường mất dưới 1 phút.</T>
                </Row>
              </Card>
            )}
            {s.status === "error" && <Banner tone="bad" text={`Chưa xử lý được file ghi âm: ${s.error}. Hãy ghi âm lại hoặc báo quản trị viên.`} />}

            {s.status === "done" && s.orders.length === 0 && !manual && (
              <Card style={{ gap: 8 }}>
                <T size={17} weight={800}>Không nhận ra đơn hàng nào</T>
                <T size={14} color={colors.muted2}>Nếu khách có mua, hãy nhập tay để Coach vẫn thấy được đơn này.</T>
                <Button kind="secondary" label="Nhập đơn thủ công" onPress={() => setManual(true)} />
              </Card>
            )}
            {s.orders.map((o, i) => (
              <OrderCard key={`${o.id}:${o.reviewed}:${o.total}`} order={o} idx={i} settings={settings} catalog={catalog} onSaved={load} />
            ))}
            {s.status === "done" && s.orders.length === 0 && manual && (
              <OrderCard key="manual" order={null} idx={0} settings={settings} catalog={catalog}
                onSaved={() => { setManual(false); load(); }} sessionId={s.id} />
            )}

            {s.status === "done" && !!(s as any).has_audio && (
              <Card style={{ gap: 2 }}>
                <T size={17} weight={800}>Nghe lại cuộc tư vấn</T>
                <ServerAudio settings={settings} id={s.id} />
              </Card>
            )}

            {!!s.transcript_text && (
              <Card style={{ gap: 8 }}>
                <Pressable onPress={() => setShowTx(!showTx)} accessibilityRole="button" accessibilityState={{ expanded: showTx }}
                  style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: MIN_TOUCH, gap: 8 }}>
                  <T size={17} weight={800} style={{ flex: 1 }}>Transcript cuộc tư vấn</T>
                  <Row gap={4}>
                    <T size={13} weight={700} color={colors.link}>{showTx ? "Thu gọn" : "Xem"}</T>
                    <Ionicons name={showTx ? "chevron-up" : "chevron-down"} size={18} color={colors.link} />
                  </Row>
                </Pressable>
                {showTx && ((s as any).segments?.some((g: any) => g.speaker)
                  ? (s as any).segments.map((g: any, i: number) => (
                      <T key={i} size={14}>
                        <T size={14} weight={800} color={g.speaker === "sa" ? colors.link : colors.okText} inline>{g.speaker === "sa" ? "SA: " : "Khách: "}</T>
                        {g.text}
                      </T>))
                  : <T size={14}>{s.transcript_text}</T>)}
              </Card>
            )}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
