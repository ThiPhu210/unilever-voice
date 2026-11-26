import { CustomersError, Order, Shift } from '../domain';
import { isPriceEdited } from './metrics';

export type StartBlock = 'mic' | 'previous_not_submitted' | 'already_started' | 'already_submitted';

/**
 * Quy tắc bắt đầu ca (tài liệu bàn giao, mục 5):
 * - cần quyền micro;
 * - ca 2 chỉ bắt đầu được khi mọi ca trước cùng ngày đã nộp báo cáo.
 */
export function startBlock(shifts: Shift[], shiftId: string, micAllowed: boolean): StartBlock | null {
  const i = shifts.findIndex((s) => s.id === shiftId);
  if (i < 0) return 'already_submitted';
  const shift = shifts[i];
  if (shift.status === 'in_progress') return 'already_started';
  if (shift.status === 'submitted') return 'already_submitted';
  if (shifts.slice(0, i).some((s) => s.status !== 'submitted')) return 'previous_not_submitted';
  if (!micAllowed) return 'mic';
  return null;
}

/** Ca tiếp theo SA cần làm: ca đầu tiên chưa nộp báo cáo. */
export function nextShift(shifts: Shift[]): Shift | undefined {
  return shifts.find((s) => s.status !== 'submitted');
}

/** Không đăng xuất được khi có ca đã bắt đầu mà chưa nộp báo cáo. */
export function canLogout(shifts: Shift[]): boolean {
  return !shifts.some((s) => s.status === 'in_progress');
}

/** Đơn bắt buộc phải kiểm tra cuối ca: Cần kiểm tra hoặc Giá đã sửa. */
export function requiredReviewOrders(orders: Order[]): Order[] {
  return orders.filter((o) => o.status === 'check' || isPriceEdited(o));
}

export function remainingReviews(orders: Order[], reviewed: Record<string, boolean>): number {
  return requiredReviewOrders(orders).filter((o) => !reviewed[o.id]).length;
}

/** Số khách tiếp cận: bắt buộc, và không ít hơn tổng số đơn của ca. */
export function customersError(customers: number, totalOrders: number): CustomersError {
  if (!(customers > 0)) return 'missing';
  if (customers < totalOrders) return 'too_few';
  return null;
}
