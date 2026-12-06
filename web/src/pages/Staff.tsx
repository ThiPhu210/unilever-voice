import { useEffect, useMemo, useRef, useState } from "react";
import { api, importStaff, StaffImportResult, StaffList, Unauthorized } from "../api";

export default function Staff({ onAuthError }: { onAuthError: () => void }) {
  const [data, setData] = useState<StaffList | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<StaffImportResult | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const load = () =>
    api<StaffList>("/api/staff")
      .then((d) => { setData(d); setErr(""); })
      .catch((e) => (e instanceof Unauthorized ? onAuthError() : setErr(String(e.message || e))));
  useEffect(() => { load(); }, []);

  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setErr(""); setRes(null);
    try {
      setRes(await importStaff(f));
      await load();
    } catch (e) {
      if (e instanceof Unauthorized) onAuthError(); else setErr(String((e as Error).message || e));
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  };

  const statuses = useMemo(() => [...new Set((data?.items ?? []).map((r) => r.work_status).filter(Boolean) as string[])].sort(), [data]);
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (data?.items ?? []).filter((r) =>
      (!status || r.work_status === status) &&
      (!k || [r.name, r.ess_code, r.ba_code, r.store_name, r.store_code, r.sr_name].some((v) => (v || "").toLowerCase().includes(k))));
  }, [data, q, status]);

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Nhân viên</h1>
          <p className="muted">
            {data ? `${data.total} nhân viên` : "Đang tải"}{data?.updated_at ? ` · cập nhật lần cuối ${data.updated_at}` : ""}. Chỉ lưu thông tin công việc (mã, tên, chức danh, cửa hàng, trạng thái); không lưu CCCD, ngày sinh, SĐT, email, địa chỉ, lương.
          </p>
        </div>
        <div className="filters">
          <label className="pick">
            <span>Tìm nhân viên</span>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tên, ESS code, BA code, cửa hàng" />
          </label>
          <label className="pick">
            <span>Tình trạng</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Tất cả</option>
              {statuses.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
        </div>
      </header>

      <section>
        <h2>Cập nhật từ file Excel</h2>
        <p className="muted">Chọn file headcount (.xlsx) có cột ESS CODE và NAME. Nhân viên có trong file sẽ được thêm mới hoặc cập nhật theo ESS CODE; người không có trong file giữ nguyên. File không được lưu lại trên server.</p>
        <input ref={file} type="file" accept=".xlsx" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
        {busy && <p className="muted" role="status">Đang nhập dữ liệu…</p>}
        {res && (
          <p role="status">
            Đã nhập sheet “{res.sheet}”: <b>{res.staff}</b> nhân viên ({res.added} mới, {res.updated} cập nhật), {res.stores} dòng cửa hàng, {res.supervisors} dòng SR{res.skipped ? `, bỏ qua ${res.skipped} dòng thiếu ESS CODE/NAME` : ""}.
          </p>
        )}
      </section>

      {err && <div className="err" role="alert">{err}</div>}
      <table className="tbl list">
        <thead><tr><th>ESS Code</th><th>BA Code</th><th>Họ tên</th><th>Chức danh</th><th>Cửa hàng</th><th>SR</th><th>Tình trạng</th><th>Ngày vào</th><th>Ngày nghỉ</th></tr></thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.ess_code}>
              <td className="code">{r.ess_code}</td>
              <td className="code">{r.ba_code || "–"}</td>
              <td>{r.name}</td>
              <td>{r.position || "–"}</td>
              <td>{r.store_name || r.store_code || "–"}</td>
              <td>{r.sr_name || "–"}</td>
              <td>{r.work_status || "–"}</td>
              <td>{r.joined_at || "–"}</td>
              <td>{r.left_at || "–"}</td>
            </tr>
          ))}
          {data && !shown.length && <tr><td className="empty" colSpan={9}>Không có nhân viên phù hợp.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
