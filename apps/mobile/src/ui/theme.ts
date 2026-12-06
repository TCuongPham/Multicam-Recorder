import { Appearance, Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * Bảng màu dùng chung với bản web: nền xanh than dịu, điểm nhấn chàm (indigo) + xanh ngọc (teal).
 * Theo chế độ sáng/tối của hệ thống lúc mở ứng dụng (StyleSheet tạo ở phạm vi module,
 * đổi chế độ khi đang chạy sẽ áp dụng ở lần mở kế tiếp).
 */
const dark = {
  bg: '#0E1015',
  surface: '#161922',
  surface2: '#1E222D',
  surface3: '#262B38',
  border: 'rgba(255,255,255,0.07)',
  text: '#E9EBF2',
  muted: '#9AA2B5',
  /** Chữ / biểu tượng / liên kết nhấn mạnh. */
  accent: '#9AA4FF',
  /** Nền nút chính. */
  primary: '#5F6CF0',
  primaryPressed: '#5562E8',
  /** Chữ trên nền nút chính. */
  primaryInk: '#FFFFFF',
  accentSoft: 'rgba(122,134,248,0.16)',
  teal: '#4FC1AE',
  tealSoft: 'rgba(79,193,174,0.14)',
  /** Chữ báo lỗi / thao tác nguy hiểm. */
  danger: '#F2727A',
  /** Chữ trên nền danger. */
  dangerInk: '#2B0A0E',
  success: '#5CC99A',
  warning: '#E8B464',
  /** Nền chấm / nhãn REC. */
  rec: '#FF4D57',
  shadow: '#000000',
};

const light: typeof dark = {
  bg: '#F4F5FA',
  surface: '#FFFFFF',
  surface2: '#F0F2F8',
  surface3: '#E6E9F2',
  border: 'rgba(20,24,40,0.08)',
  text: '#171A23',
  muted: '#5C6375',
  accent: '#4B57D6',
  primary: '#5562E8',
  primaryPressed: '#4652D9',
  primaryInk: '#FFFFFF',
  accentSoft: '#E8EAFD',
  teal: '#2A9D8F',
  tealSoft: '#DDF2EF',
  danger: '#D9434E',
  dangerInk: '#FFFFFF',
  success: '#1F9D6A',
  warning: '#B7791F',
  rec: '#E5484D',
  shadow: '#1A2040',
};

export type ColorScheme = 'light' | 'dark';
export const scheme: ColorScheme = Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
const p = scheme === 'light' ? light : dark;

/** Màu nền nhạt cho nhãn/biểu ngữ: cùng tông, độ phủ thấp. */
const tint = (hex: string, alpha: number) =>
  `${hex}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`;

export const colors = {
  ...p,
  // Tên cũ giữ lại để các màn hình hiện có dùng tiếp.
  accentInk: p.primaryInk,
  accentText: p.primaryInk,
  primaryText: p.primaryInk,
  card: p.surface,
  recording: p.rec,
  dark: p.surface2,
  dangerBg: tint(p.danger, scheme === 'dark' ? 0.14 : 0.08),
  successBg: tint(p.success, scheme === 'dark' ? 0.14 : 0.1),
  warningBg: tint(p.warning, scheme === 'dark' ? 0.14 : 0.1),
  infoBg: p.accentSoft,
  /** Vòng tròn nền mờ (indigo + teal). */
  blobIndigo: scheme === 'dark' ? '#5F6CF0' : '#5562E8',
  blobTeal: p.teal,
  /** Lớp phủ trên khung hình camera (luôn tối để chữ trắng dễ đọc). */
  overlay: 'rgba(14,16,21,0.62)',
  backdrop: scheme === 'dark' ? 'rgba(0,0,0,0.6)' : 'rgba(23,26,35,0.4)',
  onMedia: '#FFFFFF',
  onMediaMuted: 'rgba(255,255,255,0.72)',
  media: '#000000',
};

/** Lưới 8 pt (bước phụ 4 pt). */
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
/** sm: nhãn nhỏ · md: ô nhập · lg: ô/thẻ nhỏ · xl: thẻ · xxl: hộp thoại/sheet · pill: nút. */
export const radius = { sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, pill: 999 };

// ---------------------------------------------------------------------------
// Chữ: Be Vietnam Pro. Android cần MỘT fontFamily cho mỗi độ đậm (không dùng fontWeight
// với font tùy biến, nếu không hệ thống sẽ tự "tô đậm giả").
// ---------------------------------------------------------------------------

export const fonts = {
  regular: 'BeVietnamPro_400Regular',
  medium: 'BeVietnamPro_500Medium',
  semibold: 'BeVietnamPro_600SemiBold',
  bold: 'BeVietnamPro_700Bold',
} as const;

export type FontWeight = 400 | 500 | 600 | 700;
const BY_WEIGHT: Record<FontWeight, string> = { 400: fonts.regular, 500: fonts.medium, 600: fonts.semibold, 700: fonts.bold };

/** Kiểu chữ theo độ đậm — dùng thay cho fontWeight: `{ ...type(600), fontSize: 15 }`. */
export function type(weight: FontWeight = 400): TextStyle {
  return { fontFamily: BY_WEIGHT[weight] };
}

/** Thang chữ (dòng ~1.4). */
export const typo = {
  title: { ...type(600), fontSize: 22, lineHeight: 30, letterSpacing: -0.2 },
  section: { ...type(600), fontSize: 17, lineHeight: 24 },
  body: { ...type(400), fontSize: 15, lineHeight: 21 },
  bodyMedium: { ...type(500), fontSize: 15, lineHeight: 21 },
  small: { ...type(400), fontSize: 13, lineHeight: 18 },
  smallMedium: { ...type(500), fontSize: 13, lineHeight: 18 },
  caption: { ...type(400), fontSize: 12, lineHeight: 17 },
  captionMedium: { ...type(500), fontSize: 12, lineHeight: 17 },
  button: { ...type(600), fontSize: 15, lineHeight: 20 },
} satisfies Record<string, TextStyle>;

/** Tên cũ (giữ để tương thích). Dùng `type()` cho độ đậm. */
export const font = {
  heading: '600' as const,
  medium: '500' as const,
  tabular: ['tabular-nums'] as 'tabular-nums'[],
};

// ---------------------------------------------------------------------------
// Đổ bóng "bong bóng nổi": mềm, thấp.
// ---------------------------------------------------------------------------

/** Bóng thẻ: iOS y 6 / blur ~18; Android elevation 2–3. */
export function elevation(level: 1 | 2 | 3 = 2, color: string = colors.shadow): ViewStyle {
  if (Platform.OS === 'android') return { elevation: level, shadowColor: color };
  return {
    shadowColor: color,
    shadowOffset: { width: 0, height: level === 1 ? 3 : 6 },
    shadowRadius: level === 1 ? 8 : 12,
    shadowOpacity: scheme === 'dark' ? 0.25 : 0.1,
  };
}

/** Bóng màu cho nút chính khi đã sẵn sàng. */
export function glow(color: string = colors.primary): ViewStyle {
  if (Platform.OS === 'android') return { elevation: 3, shadowColor: color };
  return { shadowColor: color, shadowOffset: { width: 0, height: 6 }, shadowRadius: 12, shadowOpacity: scheme === 'dark' ? 0.45 : 0.3 };
}
