import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleProp,
  Text,
  TextStyle,
  View,
  ViewStyle
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, MIN_TOUCH, Weight } from './theme';
import { useAppMaybe } from '../store';
import { Nav } from '../nav';

// ---------- Chữ ----------
interface TProps {
  size?: number;
  weight?: Weight;
  color?: string;
  style?: StyleProp<TextStyle>;
  children?: ReactNode;
  numberOfLines?: number;
  align?: 'left' | 'center' | 'right';
}

/** Chữ theo phông Be Vietnam Pro; tự phóng to khi SA chọn cỡ chữ "Lớn" trong Tài khoản. */
export function T({ size = 14, weight = 400, color = colors.brown, style, children, numberOfLines, align }: TProps): React.ReactElement {
  const scale = useAppMaybe()?.state.settings.largeText ? 1.2 : 1;
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[{ fontFamily: fonts[weight], fontSize: size * scale, lineHeight: size * scale * 1.4, color, textAlign: align }, style]}
    >
      {children}
    </Text>
  );
}

// ---------- Khung màn hình ----------
export function Screen({ children, footer, keyboard }: { children: ReactNode; footer?: ReactNode; keyboard?: boolean }): React.ReactElement {
  const inner = (<><View style={{ flex: 1 }}>{children}</View>{footer}</>);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      {keyboard ? <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>{inner}</KeyboardAvoidingView> : inner}
    </SafeAreaView>
  );
}

export type Scroller = { scrollTo: (o: { x?: number; y?: number; animated?: boolean }) => void };

export function Body({ children, gap = 16, scrollRef, bottomPad = 0 }: { children: ReactNode; gap?: number; scrollRef?: React.RefObject<Scroller | null>; bottomPad?: number }): React.ReactElement {
  return (
    <ScrollView ref={scrollRef as React.RefObject<any>} style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: 20 + bottomPad, gap }} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

export function Title({ children }: { children: ReactNode }): React.ReactElement {
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 24, paddingBottom: 4 }}>
      <T size={22} weight={800}>{children}</T>
    </View>
  );
}

// ---------- Thẻ có bóng đổ cứng (kiểu Y2K) ----------
export function HardShadow({ children, radius = 22, style }: { children: ReactNode; radius?: number; style?: StyleProp<ViewStyle> }): React.ReactElement {
  return (
    <View style={[{ paddingRight: 3, paddingBottom: 3 }, style]}>
      <View style={{ position: 'absolute', left: 3, top: 3, right: 0, bottom: 0, backgroundColor: colors.brown, borderRadius: radius }} />
      {children}
    </View>
  );
}

export function Card({ children, highlight, style, borderColor }: { children: ReactNode; highlight?: boolean; style?: StyleProp<ViewStyle>; borderColor?: string }): React.ReactElement {
  const box: ViewStyle = {
    borderRadius: 22,
    padding: 16,
    backgroundColor: highlight ? colors.orangeLight : colors.white,
    borderWidth: 1.5,
    borderColor: borderColor ?? (highlight ? colors.brown : colors.cardBorder)
  };
  const inner = <View style={[box, style]}>{children}</View>;
  return highlight ? <HardShadow>{inner}</HardShadow> : inner;
}

export function Pill({ text, bg, color, border }: { text: string; bg: string; color: string; border?: string }): React.ReactElement {
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 2, borderRadius: 999, backgroundColor: bg, borderWidth: border ? 1.5 : 0, borderColor: border }}>
      <T size={11} weight={700} color={color}>{text}</T>
    </View>
  );
}

export function Row({ children, gap = 12, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }): React.ReactElement {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

// ---------- Nút ----------
type Variant = 'primary' | 'secondary' | 'danger' | 'blocked';

export function Btn({ label, onPress, variant = 'primary', small, flex, accessibilityLabel }: {
  label: string;
  onPress: () => void;
  variant?: Variant;
  small?: boolean;
  flex?: boolean;
  accessibilityLabel?: string;
}): React.ReactElement {
  const v = {
    primary: { bg: colors.orange, border: colors.brown, text: colors.brown },
    secondary: { bg: colors.white, border: colors.brown, text: colors.brown },
    danger: { bg: colors.white, border: colors.alertText, text: colors.alertText },
    // "blocked": vẫn bấm được để hiện lý do vì sao chưa thực hiện được (giống bản thiết kế)
    blocked: { bg: colors.disabledBg, border: colors.disabledBorder, text: colors.muted2 }
  }[variant];
  const h = small ? MIN_TOUCH : 52;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: variant === 'blocked' }}
      style={{ flex: flex ? 1 : undefined, minHeight: h, borderRadius: 999, backgroundColor: v.bg, borderWidth: 2, borderColor: v.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 }}
    >
      <T size={small ? 13 : 16} weight={small ? 700 : 800} color={v.text}>{label}</T>
    </Pressable>
  );
}

// ---------- Thông báo nhỏ ----------
export function useToast(): { show: (msg: string) => void; node: React.ReactElement | null } {
  const [msg, setMsg] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((m: string) => {
    setMsg(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(''), 2400);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const node = msg ? (
    <View pointerEvents="none" style={{ position: 'absolute', left: 20, right: 20, bottom: 100, padding: 12, borderRadius: 16, backgroundColor: colors.brown }}>
      <T size={13} weight={500} color={colors.bg} align="center">{msg}</T>
    </View>
  ) : null;
  return { show, node };
}

// ---------- Hộp thoại dạng tờ giấy kéo từ dưới lên ----------
export function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }): React.ReactElement {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View style={{ flex: 1, backgroundColor: 'rgba(74,42,20,0.45)', justifyContent: 'flex-end' }}>
          <Pressable accessibilityLabel="Đóng" style={{ flex: 1 }} onPress={onClose} />
          <View accessibilityViewIsModal style={{ backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: 1.5, borderColor: colors.brown, padding: 20, paddingBottom: 28, gap: 14 }}>
            {children}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------- Thanh điều hướng dưới ----------
type NavKey = 'Home' | 'Orders' | 'EndOfShift' | 'Account';
const NAV: { key: NavKey; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'Home', label: 'Trang chủ', icon: 'home-outline' },
  { key: 'Orders', label: 'Đơn hàng', icon: 'receipt-outline' },
  { key: 'EndOfShift', label: 'Cuối ca', icon: 'checkmark-done-outline' },
  { key: 'Account', label: 'Tài khoản', icon: 'person-outline' }
];

export function BottomNav({ current, navigation }: { current: NavKey; navigation: Nav }): React.ReactElement {
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 4, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 8, backgroundColor: colors.white, borderTopWidth: 1.5, borderColor: colors.brown }}>
      {NAV.map((n) => {
        const on = n.key === current;
        return (
          <Pressable
            key={n.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => { if (!on) navigation.navigate(n.key); }}
            style={{ flex: 1, minHeight: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: on ? colors.orangeLight : 'transparent' }}
          >
            <Ionicons name={n.icon} size={22} color={colors.brown} />
            <T size={11} weight={on ? 800 : 500}>{n.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
