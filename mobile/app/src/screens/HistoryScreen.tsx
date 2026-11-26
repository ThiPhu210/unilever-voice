import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { listSessions } from "../api";
import { Banner, Card, Pill, Row, T, Title } from "../components";
import { fmtTime, isToday, vnd } from "../format";
import { colors } from "../theme";
import { SessionRow, Settings } from "../types";

const LABEL: Record<string, string> = { queued: "Đang chờ", processing: "Đang dịch", done: "Đã xong", error: "Lỗi" };

/** Cuộc cần BA làm gì đó: có SKU chưa xác nhận hoặc thiếu giá. */
const needsAction = (r: SessionRow) => r.pending_review > 0 || r.missing_price > 0;

/** Màu viền thẻ: đỏ = lỗi, cam = đang xử lý hoặc cần BA làm gì đó, thường = xong. */
function tone(r: SessionRow): "bad" | "warn" | undefined {
  if (r.status === "error") return "bad";
  if (r.status !== "done" || needsAction(r)) return "warn";
  return undefined;
}

type Filter = "all" | "todo" | "done";
const FILTERS: { id: Filter; label: string; test: (r: SessionRow) => boolean }[] = [
  { id: "all", label: "Tất cả", test: () => true },
  { id: "todo", label: "Cần xử lý", test: needsAction },
  { id: "done", label: "Đã xong", test: (r) => r.status === "done" && !needsAction(r) },
];

export default function HistoryScreen({ settings, refreshKey, onOpen }: { settings: Settings; refreshKey: number; onOpen: (id: string) => void }) {
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");

  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await listSessions(settings)); setErr(""); }
    catch (e: any) { setErr(String(e?.message || e)); }
    finally { setLoading(false); }
  }, [settings]);

  useEffect(() => { load(); }, [load, refreshKey]);
  useEffect(() => {
    const busy = rows.some((r) => r.status === "queued" || r.status === "processing");
    if (!busy) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [rows, load]);

  const today = useMemo(() => {
    const t = rows.filter((r) => isToday(r.created_at));
    return {
      sessions: t.length, orders: t.reduce((a, r) => a + r.orders, 0),
      units: t.reduce((a, r) => a + r.units, 0), revenue: t.reduce((a, r) => a + r.revenue, 0),
    };
  }, [rows]);
  const todo = rows.filter(needsAction).length;
  const active = FILTERS.find((f) => f.id === filter) ?? FILTERS[0];
  const shown = rows.filter(active.test);

  return (
    <FlatList
      data={shown}
      keyExtractor={(r) => r.id}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.orangeDeep} colors={[colors.orangeDeep]} />}
      contentContainerStyle={{ padding: 20, paddingTop: 16, paddingBottom: 28 }}
      ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
      ListHeaderComponent={
        <View style={{ gap: 14, marginBottom: 14 }}>
          <Title>Lịch sử tư vấn</Title>
          <Card highlight style={{ gap: 4 }}>
            <T size={13} weight={600} color={colors.muted2}>Doanh thu hôm nay</T>
            <T size={34} weight={800} fit>{vnd(today.revenue)}</T>
            <Row style={{ marginTop: 8, paddingTop: 10, borderTopWidth: 1.5, borderStyle: "dashed", borderColor: colors.brown }}>
              <Stat n={String(today.sessions)} l="cuộc tư vấn" />
              <Stat n={String(today.orders)} l="đơn chốt" />
              <Stat n={String(today.units)} l="sản phẩm" />
            </Row>
          </Card>
          {todo > 0 && <Banner tone="warn" text={`${todo} cuộc cần bạn xác nhận SKU hoặc nhập giá`} />}
          {!!err && <Banner tone="bad" text={err} />}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, alignItems: "center" }} style={{ marginHorizontal: -20 }}>
            <View style={{ width: 12 }} />
            {FILTERS.map((f) => {
              const on = f.id === filter;
              return (
                <Pressable key={f.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setFilter(f.id)}
                  style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5, borderColor: colors.brown, backgroundColor: on ? colors.orange : colors.white, justifyContent: "center" }}>
                  <T size={13} weight={700}>{f.label} ({rows.filter(f.test).length})</T>
                </Pressable>
              );
            })}
            <View style={{ width: 12 }} />
          </ScrollView>
        </View>
      }
      ListEmptyComponent={
        err ? undefined : <T size={14} color={colors.muted} align="center" style={{ marginTop: 24 }}>
          {rows.length === 0 ? "Chưa có cuộc tư vấn nào. Qua tab Ghi âm để bắt đầu." : "Không có cuộc tư vấn nào trong mục này."}
        </T>
      }
      renderItem={({ item: r }) => (
        <Pressable onPress={() => onOpen(r.id)} accessibilityRole="button" accessibilityLabel={`Cuộc tư vấn lúc ${fmtTime(r.created_at)}`}
          style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
          <Card tone={tone(r)} style={{ padding: 14, gap: 4 }}>
            <Row style={{ justifyContent: "space-between" }}>
              <T size={14} weight={800}>{fmtTime(r.created_at)}</T>
              <Pill text={LABEL[r.status] || r.status} tone={r.status === "done" ? "ok" : r.status === "error" ? "bad" : "warn"} />
            </Row>
            {!!r.store && <T size={13} color={colors.muted}>{r.store}</T>}
            <Row style={{ justifyContent: "space-between" }}>
              <T size={14} weight={600} style={{ flex: 1 }}>{r.orders ? `${r.orders} đơn · ${r.units} sản phẩm` : "Không có đơn chốt"}</T>
              {r.revenue > 0 && <T size={14} weight={800}>{vnd(r.revenue)}</T>}
            </Row>
            {(r.missing_price > 0 || r.pending_review > 0) && (
              <Row gap={6} style={{ flexWrap: "wrap", marginTop: 2 }}>
                {r.missing_price > 0 && <Pill text="Thiếu giá" tone="bad" />}
                {r.pending_review > 0 && <Pill text="Cần xác nhận SKU" tone="warn" />}
              </Row>
            )}
          </Card>
        </Pressable>
      )}
    />
  );
}

const Stat = ({ n, l }: { n: string; l: string }) => (
  <View style={{ flex: 1 }}>
    <T size={20} weight={800}>{n}</T>
    <T size={12} color={colors.muted2}>{l}</T>
  </View>
);
