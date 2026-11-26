// Thông số giao diện lấy từ bản thiết kế (phụ lục 9 của tài liệu bàn giao).
export const colors = {
  bg: '#FFF6EA',
  brown: '#4A2A14',
  muted: '#7A5A44',
  muted2: '#6B4A33',
  orange: '#F7A24B',
  orangeDeep: '#F08A2E',
  orangeLight: '#FFE5C8',
  orangeLight2: '#FFD3A6',
  cardBorder: '#E8CDB0',
  divider: '#F0DCC4',
  white: '#FFFFFF',
  alertText: '#A12A1F',
  alertBg: '#FDE3DE',
  okText: '#1B6B4A',
  okBg: '#DDF3EA',
  okDot: '#2E9E6B',
  pendingText: '#7A3A00',
  pendingBg: '#FFE5C8',
  disabledBg: '#EBDCCB',
  disabledBorder: '#B89F86',
  dashed: '#C9A27E'
} as const;

export const fonts = {
  400: 'BeVietnamPro_400Regular',
  500: 'BeVietnamPro_500Medium',
  600: 'BeVietnamPro_600SemiBold',
  700: 'BeVietnamPro_700Bold',
  800: 'BeVietnamPro_800ExtraBold'
} as const;

export type Weight = keyof typeof fonts;

export const MIN_TOUCH = 44; // vùng chạm tối thiểu (px)
