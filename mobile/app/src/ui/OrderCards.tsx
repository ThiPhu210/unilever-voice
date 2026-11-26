import React from 'react';
import { View } from 'react-native';
import { colors } from './theme';
import { formatVnd } from '../logic/format';
import { OrderLine } from '../domain';
import { Row, T } from './ui';

/** Bảng dòng sản phẩm của một đơn: Tên sản phẩm, Giá đơn vị, Số lượng, Thành tiền (thứ tự SA đã chọn). */
export function LinesTable({ lines }: { lines: OrderLine[] }): React.ReactElement {
  return (
    <View style={{ gap: 6 }}>
      <Row gap={6}>
        <T size={11} color={colors.muted} style={{ flex: 3 }}>Tên sản phẩm</T>
        <T size={11} color={colors.muted} align="right" style={{ flex: 2 }}>Giá đơn vị</T>
        <T size={11} color={colors.muted} align="right" style={{ flex: 1 }}>SL</T>
        <T size={11} color={colors.muted} align="right" style={{ flex: 2 }}>Thành tiền</T>
      </Row>
      {lines.map((l, i) => (
        <Row key={l.name + i} gap={6} style={{ alignItems: 'flex-start' }}>
          <T size={13} weight={600} style={{ flex: 3 }}>{l.name}</T>
          <T size={13} align="right" style={{ flex: 2 }}>{formatVnd(l.unitPrice)}</T>
          <T size={13} align="right" style={{ flex: 1 }}>{l.qty}</T>
          <T size={13} weight={700} align="right" style={{ flex: 2 }}>{formatVnd(l.unitPrice * l.qty)}</T>
        </Row>
      ))}
    </View>
  );
}

export const linesSummary = (lines: OrderLine[]): string => lines.map((l) => `${l.name} × ${l.qty}`).join(', ');
