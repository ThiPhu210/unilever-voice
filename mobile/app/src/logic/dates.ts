const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const pad = (n: number): string => String(n).padStart(2, '0');

/** "Thứ Sáu, 20/11/2026" */
export function viDate(d: Date): string {
  return `${WEEKDAYS[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** "17:42" */
export function hhmm(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function greeting(d: Date): string {
  const h = d.getHours();
  if (h < 11) return 'Chào buổi sáng';
  if (h < 14) return 'Chào buổi trưa';
  if (h < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

const toMin = (t: string): number => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

/** Tỷ lệ thời gian đã trôi qua của ca, 0..1, và số phút đã làm / còn lại. */
export function shiftProgress(start: string, end: string, now: Date): { ratio: number; doneMin: number; leftMin: number } {
  const total = toMin(end) - toMin(start);
  const done = Math.min(total, Math.max(0, now.getHours() * 60 + now.getMinutes() - toMin(start)));
  return { ratio: total <= 0 ? 0 : done / total, doneMin: done, leftMin: total - done };
}

/** 298 -> "4 giờ 58 phút" */
export function hoursMinutes(min: number): string {
  return `${Math.floor(min / 60)} giờ ${pad(min % 60)} phút`;
}

/** created_at của server là UTC "YYYY-MM-DD HH:MM:SS" -> giờ máy "17:42" */
export function hhmmFromUtc(ts: string): string {
  const d = new Date(ts.replace(' ', 'T') + 'Z');
  return isNaN(d.getTime()) ? '' : hhmm(d);
}

/** Số phút từ lúc bắt đầu ca (UTC "YYYY-MM-DD HH:MM:SS") đến bây giờ. */
export function minutesSince(ts: string, now: Date): number {
  const d = new Date(ts.replace(' ', 'T') + 'Z');
  return isNaN(d.getTime()) ? 0 : Math.max(0, Math.round((now.getTime() - d.getTime()) / 60000));
}
