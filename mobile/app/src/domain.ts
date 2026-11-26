export type ShiftStatus = 'not_started' | 'in_progress' | 'submitted';

export interface Shift {
  id: string; // id ca trên server ('slot-1' / 'slot-2' khi chưa bắt đầu)
  idx: number; // 1 hoặc 2
  name: string; // "Ca 1", "Ca 2"
  status: ShiftStatus;
  startedAt?: string; // "14:05"
}

export interface Store {
  name: string;
  counter: string;
}

export interface User {
  employeeId: string;
  fullName: string;
  supervisor: string;
}

export interface OrderLine {
  skuId?: string;
  name: string;
  unitPrice: number; // giá đã chốt (SA có thể sửa)
  originalPrice: number; // giá lúc ghi âm
  qty: number;
  premium?: boolean;
  uncertain?: boolean;
}

export type OrderStatus = 'ok' | 'check';

export interface Order {
  id: string; // id đơn trên server (chuỗi) hoặc 'q-<cid>' nếu còn chờ gửi
  orderId?: number; // id số trên server; undefined = đang chờ gửi
  sessionId?: string;
  hasAudio?: boolean;
  time: string; // "17:42"
  lines: OrderLine[];
  status: OrderStatus; // 'check' = còn dòng chưa chắc chắn
  reviewed?: boolean;
  pending?: boolean; // chưa gửi lên server
  note: string;
}

export interface Candidate {
  skuId: string;
  name: string;
}

export interface DraftLine {
  id: string;
  skuId: string;
  name: string;
  candidates: Candidate[]; // gợi ý khác khi dòng chưa chắc chắn
  unitPrice: number;
  originalPrice: number;
  qty: number;
  confirmed: boolean; // false = cần SA kiểm tra
  premium?: boolean;
}

export interface Settings {
  notify: boolean;
  largeText: boolean;
}

export type CustomersError = 'missing' | 'too_few' | null;
