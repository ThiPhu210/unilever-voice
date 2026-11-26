import { computeShiftMetrics } from '../src/logic/metrics';
import { customersError, remainingReviews, startBlock } from '../src/logic/rules';
import { Order, Shift } from '../src/domain';

const ok = (c: boolean, m: string) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
const L = (p: number, o: number, q: number, premium = false) => ({ name: 'x', unitPrice: p, originalPrice: o, qty: q, premium });
const orders: Order[] = [
  { id: '1', time: '', status: 'ok', note: '', lines: [L(100, 100, 2)] },
  { id: '2', time: '', status: 'check', note: '', lines: [L(50, 50, 1, true)] },
  { id: '3', time: '', status: 'ok', note: '', lines: [L(90, 100, 1)] },
];
const m = computeShiftMetrics(orders, 1000);
ok(m.sales === 340 && m.totalOrders === 3 && m.mtd === 1340 && Math.round(m.premiumShare * 100) === 15, 'metrics');
ok(remainingReviews(orders, {}) === 2 && remainingReviews(orders, { '2': true, '3': true }) === 0, 'review rules');
ok(customersError(0, 3) === 'missing' && customersError(2, 3) === 'too_few' && customersError(3, 3) === null, 'customers');
const sh = (a: Shift['status'], b: Shift['status']): Shift[] => [{ id: 'a', idx: 1, name: 'Ca 1', status: a }, { id: 'b', idx: 2, name: 'Ca 2', status: b }];
ok(startBlock(sh('in_progress', 'not_started'), 'b', true) === 'previous_not_submitted', 'ca2 locked');
ok(startBlock(sh('submitted', 'not_started'), 'b', true) === null && startBlock(sh('submitted', 'not_started'), 'b', false) === 'mic', 'ca2 open / mic');
console.log('logic ok');
