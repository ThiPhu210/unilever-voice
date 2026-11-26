import { Order, OrderLine } from '../domain';

export const lineTotal = (l: OrderLine): number => l.unitPrice * l.qty;

export const orderTotal = (o: Order): number => o.lines.reduce((a, l) => a + lineTotal(l), 0);

export const orderQty = (o: Order): number => o.lines.reduce((a, l) => a + l.qty, 0);

/** Đơn có ít nhất một dòng SA đã sửa giá so với giá nói khi ghi âm. */
export const isPriceEdited = (o: Order): boolean => o.lines.some((l) => l.unitPrice !== l.originalPrice);

export interface ShiftMetrics {
  totalOrders: number;
  sales: number; // Doanh số của ca
  avgCart: number; // Giá trị giỏ hàng trung bình
  totalQty: number;
  avgQty: number; // Số sản phẩm trung bình / giỏ hàng (làm tròn khi hiển thị)
  premiumSales: number;
  premiumShare: number; // 0..1
  mtd: number; // Doanh số cộng dồn MTD (gồm ca này)
}

/**
 * Công thức theo tài liệu bàn giao, mục 5. Server phải tính lại khi nhận báo cáo;
 * hàm này chỉ để hiện trước trên màn hình Tổng kết.
 * `mtdBefore` = doanh số cộng dồn của SA từ đầu tháng đến trước ca này
 * (đã gồm ca 1 cùng ngày, vì ca 1 phải nộp báo cáo trước khi ca 2 bắt đầu).
 */
export function computeShiftMetrics(orders: Order[], mtdBefore: number): ShiftMetrics {
  const totalOrders = orders.length;
  const lines = orders.flatMap((o) => o.lines);
  const sales = lines.reduce((a, l) => a + lineTotal(l), 0);
  const totalQty = lines.reduce((a, l) => a + l.qty, 0);
  const premiumSales = lines.filter((l) => l.premium).reduce((a, l) => a + lineTotal(l), 0);
  return {
    totalOrders,
    sales,
    avgCart: totalOrders === 0 ? 0 : sales / totalOrders,
    totalQty,
    avgQty: totalOrders === 0 ? 0 : totalQty / totalOrders,
    premiumSales,
    premiumShare: sales === 0 ? 0 : premiumSales / sales,
    mtd: mtdBefore + sales
  };
}
