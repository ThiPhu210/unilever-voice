/** 168000 -> "168.000đ" */
export function formatVnd(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + 'đ';
}

/** 2.4 -> "2,4" */
export function formatDecimal1(n: number): string {
  return n.toFixed(1).replace('.', ',');
}

/** 3480000 -> "3,48 tr" (dùng cho ô Doanh số ở Trang chủ) */
export function formatMillions(n: number): string {
  const m = n / 1_000_000;
  return String(Math.round(m * 100) / 100).replace('.', ',') + ' tr';
}
