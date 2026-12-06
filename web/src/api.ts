const KEY = "uv_api_key";
export const getKey = () => localStorage.getItem(KEY) || "";
export const setKey = (k: string) => localStorage.setItem(KEY, k);
export const clearKey = () => localStorage.removeItem(KEY);

export class Unauthorized extends Error {}

/** Lỗi từ server: ưu tiên chữ trong `detail` (vd "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu"), không có thì "400 Bad Request". */
async function errText(res: Response): Promise<string> {
  try {
    const j = await res.json();
    if (typeof j?.detail === "string") return j.detail;
  } catch { /* không phải JSON */ }
  return `${res.status} ${res.statusText}`;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { ...(init.headers || {}), "x-api-key": getKey() },
  });
  if (res.status === 401) throw new Unauthorized("401");
  if (!res.ok) throw new Error(await errText(res));
  return res.json();
}

/** Tải file (có gửi API key trong header, nên không dùng được thẻ <a href> trực tiếp). Tên file lấy từ server. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const res = await fetch(path, { headers: { "x-api-key": getKey() } });
  if (res.status === 401) throw new Unauthorized("401");
  if (!res.ok) throw new Error(await errText(res));
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") || "")?.[1] || fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export const audioUrl = (id: string) => `/api/sessions/${id}/audio?key=${encodeURIComponent(getKey())}`;

export type Item = {
  sku_id: string; sku_name: string; qty: number; price: number | null; conf: number;
  need_confirm: boolean; manual?: boolean; raw?: string;
};
export type Order = {
  id: number; closing_text: string; customer_confirm: "yes" | "no" | "none";
  items: Item[]; needs_review: number; reviewed: number; missing_price: number; total: number;
};
export type SessionRow = {
  id: string; sa_id: string; sa_name: string; store: string; created_at: string;
  duration: number | null; status: string; orders: number; units: number;
  confirm: string[]; pending_review: number; missing_price: number; revenue: number;
};
export type Segment = { start: number; end: number; text: string; speaker?: "sa" | "customer" };
export type SessionDetail = SessionRow & {
  transcript_text: string; segments: Segment[]; has_audio: boolean; orders: Order[]; error?: string;
  coaching: { score: number; checklist: { key: string; label: string; passed: boolean }[]; objections: string[] };
};
export type Overview = {
  days: number;
  kpi: {
    sessions: number; orders: number; confirmed: number; declined: number; confirm_rate: number;
    avg_units_per_order: number; avg_skus_per_order: number; pending_review: number; avg_compliance: number;
    revenue: number; avg_order_value: number; missing_price: number;
  };
  by_day: { date: string; sessions: number; orders: number; units: number; revenue: number }[];
  by_sa: { sa_id: string; sa_name: string; sessions: number; orders: number; confirmed: number; units: number; revenue: number; avg_compliance: number }[];
  objections: { key: string; label: string; count: number }[];
  top_skus: { sku_id: string; name: string; qty: number; orders: number; revenue: number; avg_price: number | null }[];
};
export type SkuStat = {
  sku_id: string; name: string; qty: number; orders: number; revenue: number; avg_price: number | null;
  last_sold: string; by_day: { date: string; qty: number; revenue: number }[];
};
export type SkuStats = { days: number; dates: string[]; skus: SkuStat[] };
export type ReportSa = { sa_id: string; sa_name: string; sessions: number; customers: number; success: number; orders: number; units: number; skus: number; revenue: number; missing_price: number };
export type ReportSku = { sku_id: string; name: string; barcode: string; qty: number; orders: number; revenue: number; avg_price: number | null; sas: number };
export type SalesReport = {
  from: string; to: string; sa_id: string; include_declined: boolean; line_count: number;
  kpi: { sessions: number; orders: number; customers: number; success: number; units: number; revenue: number; skus: number; missing_price: number };
  by_sa: ReportSa[]; by_sku: ReportSku[];
};

// created_at từ server là UTC "YYYY-MM-DD HH:MM:SS"
export const fmtTime = (ts: string) =>
  new Date(ts.replace(" ", "T") + "Z").toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
export const fmtDur = (s: number | null) => (s == null ? "–" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`);

/** 65000 -> "65.000đ" */
export const vnd = (n: number | null | undefined) =>
  n == null ? "–" : `${Math.round(n).toLocaleString("vi-VN")}đ`;
/** Số tiền lớn gọn: 3185000 -> "3,19 triệu" */
export const vndShort = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} triệu`
  : n >= 1000 ? `${Math.round(n / 1000).toLocaleString("vi-VN")} nghìn` : `${n}đ`;
export const dm = (d: string) => { const [, m, day] = d.split("-"); return `${day}/${m}`; };
/** Tách số và đơn vị để ô KPI lớn không bị xuống dòng: 3185000 -> ["3,19", "triệu"] */
export const vndParts = (n: number): [string, string] =>
  n >= 1_000_000 ? [(n / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 2 }), "triệu"]
  : n >= 1000 ? [Math.round(n / 1000).toLocaleString("vi-VN"), "nghìn"] : [String(n), "đ"];

export type StaffRow = {
  ess_code: string; ba_code: string | null; name: string; position: string | null; level: string | null;
  bu: string | null; category: string | null; contract_status: string | null; work_status: string | null;
  joined_at: string | null; left_at: string | null; store_code: string | null; store_name: string | null;
  province: string | null; sr_ess_code: string | null; sr_name: string | null; updated_at: string | null;
};
export type StaffList = { total: number; updated_at: string; items: StaffRow[] };
export type StaffImportResult = { sheet: string; staff: number; added: number; updated: number; stores: number; supervisors: number; skipped: number };

export function importStaff(file: File): Promise<StaffImportResult> {
  const fd = new FormData();
  fd.append("file", file);
  return api<StaffImportResult>("/api/staff/import", { method: "POST", body: fd });
}
