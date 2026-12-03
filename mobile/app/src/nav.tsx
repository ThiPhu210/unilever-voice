/** Điều hướng tối giản dạng ngăn xếp (không cần thêm thư viện native). API giống react-navigation: navigate / replace / goBack / reset. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler } from 'react-native';
import type { Draft } from './store';

export type RootStackParamList = {
  StartShift: undefined;
  Home: undefined;
  Record: undefined;
  // `editOrderId` có giá trị khi SA bấm "Sửa đơn" trên một đơn đã lưu.
  Confirm: { transcript: string; seconds: number; editOrderId?: number; draft?: Draft };
  Orders: undefined;
  EndOfShift: undefined;
  Report: undefined;
  Account: undefined;
};
type Name = keyof RootStackParamList;

export interface Nav {
  navigate<K extends Name>(name: K, ...params: RootStackParamList[K] extends undefined ? [] : [RootStackParamList[K]]): void;
  replace<K extends Name>(name: K, ...params: RootStackParamList[K] extends undefined ? [] : [RootStackParamList[K]]): void;
  goBack(): void;
  reset(s: { index: number; routes: { name: Name }[] }): void;
}
export type ScreenProps<K extends Name> = { navigation: Nav; route: { name: K; params: RootStackParamList[K] } };

type Entry = { key: number; name: Name; params: any };
// Các màn "tab" của thanh dưới: chuyển qua lại thì cắt ngăn xếp về màn đó thay vì chồng thêm.
const ROOTS: Name[] = ['Home', 'StartShift'];
const TABS: Name[] = ['Home', 'Orders', 'EndOfShift', 'Account', 'StartShift'];

export function Navigator({ initial, screens }: { initial: Name; screens: { [K in Name]: React.ComponentType<ScreenProps<K>> } }): React.ReactElement {
  const seq = useRef(1);
  const mk = (name: Name, params?: any): Entry => ({ key: seq.current++, name, params });
  const [stack, setStack] = useState<Entry[]>(() => [mk(initial)]);

  const nav = useMemo<Nav>(() => ({
    navigate: (name: Name, params?: any) => setStack((s) => {
      if (TABS.includes(name)) return [mk(name, params)];
      const i = s.findIndex((e) => e.name === name);
      return i >= 0 ? [...s.slice(0, i), mk(name, params)] : [...s, mk(name, params)];
    }),
    replace: (name: Name, params?: any) => setStack((s) => [...s.slice(0, -1), mk(name, params)]),
    // Màn "tab" (Cuối ca, Đơn hàng, Tài khoản) là gốc của ngăn xếp nên quay lại thì về Trang chủ.
    goBack: () => setStack((s) => {
      if (s.length > 1) return s.slice(0, -1);
      return ROOTS.includes(s[0].name) ? s : [mk('Home')];
    }),
    reset: ({ index, routes }) => setStack(routes.slice(0, index + 1).map((r) => mk(r.name))),
  }), []);

  const canBack = useRef(false);
  canBack.current = stack.length > 1 || !ROOTS.includes(stack[0].name);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!canBack.current) return false;
      nav.goBack();
      return true;
    });
    return () => sub.remove();
  }, [nav]);

  const top = stack[stack.length - 1];
  const Screen = screens[top.name] as React.ComponentType<ScreenProps<any>>;
  return <Screen key={top.key} navigation={nav} route={{ name: top.name, params: top.params }} />;
}
