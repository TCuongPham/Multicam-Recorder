import React, { createContext, forwardRef, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  Image,
  Keyboard,
  Platform,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { NavigationContext } from '@react-navigation/native';
import { initials, resolveServerUrl, type UserInfo } from '@multicam/shared';
import { useStore } from '@multicam/shared/react';
import { getServerUrl } from '../services/storage';
import { network } from '../services/network';
import { Icon, type IconName } from './icons';
import { colors, elevation, glow, radius, spacing, type, typo, themedStyles } from './theme';

export { Icon, Logo, type IconName } from './icons';

// ---------------------------------------------------------------------------
// Chữ: mọi Text dùng Be Vietnam Pro (Regular) + màu chữ mặc định.
// Text lồng bên trong một Text khác thì kế thừa kiểu của Text cha.
// ---------------------------------------------------------------------------

const InsideText = createContext(false);

export const Text = forwardRef<RNText, TextProps>(function Text({ style, ...props }, ref) {
  const nested = useContext(InsideText);
  if (nested) return <RNText ref={ref} {...props} style={style} />;
  return (
    <InsideText.Provider value>
      <RNText ref={ref} {...props} style={[styles.baseText, style]} />
    </InsideText.Provider>
  );
});

/** Người dùng bật "Giảm chuyển động" trong cài đặt hệ thống. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduce(v))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

// ---------------------------------------------------------------------------
// Nhấn: thu nhỏ 0.97 + nhấc nhẹ trong ~120 ms
// ---------------------------------------------------------------------------

const PRESS_MS = 120;
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Pressable có phản hồi thu nhỏ khi nhấn (dùng cho mọi nút). */
export function PressableScale({
  children,
  style,
  pressedStyle,
  disabled,
  onPressIn,
  onPressOut,
  ...props
}: Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Kiểu thêm vào khi đang nhấn (vd. màu nền đậm hơn). */
  pressedStyle?: StyleProp<ViewStyle>;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const [pressed, setPressed] = useState(false);
  const to = (v: number) => Animated.timing(scale, { toValue: v, duration: PRESS_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  const lift = scale.interpolate({ inputRange: [0.97, 1], outputRange: [-1, 0], extrapolate: 'clamp' });
  // Style (kể cả flex/margin) và transform cùng nằm trên Pressable để bố cục không đổi.
  return (
    <AnimatedPressable
      {...props}
      disabled={disabled}
      onPressIn={(e) => {
        to(0.97);
        if (pressedStyle) setPressed(true);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(1);
        if (pressedStyle) setPressed(false);
        onPressOut?.(e);
      }}
      style={[style, pressed && pressedStyle, { transform: [{ scale }, { translateY: lift }] }]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Biểu tượng quay 180° mỗi lần `turns` tăng (nút lật camera). */
export function RotatingIcon({ name, turns, size = 18, color }: { name: IconName; turns: number; size?: number; color?: string }) {
  const v = useRef(new Animated.Value(turns)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: turns, duration: 320, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start();
  }, [turns, v]);
  const rotate = v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <Icon name={name} size={size} color={color} />
    </Animated.View>
  );
}

/** Biểu tượng xoay tròn liên tục khi `spinning` (nút làm mới: 360° / 600 ms). */
export function SpinningIcon({ name = 'refresh', spinning, size = 18, color }: { name?: IconName; spinning: boolean; size?: number; color?: string }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!spinning) return;
    v.setValue(0);
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 600, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => {
      loop.stop();
      Animated.timing(v, { toValue: 1, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => v.setValue(0));
    };
  }, [spinning, v]);
  const rotate = v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <Icon name={name} size={size} color={color} />
    </Animated.View>
  );
}

/** Chấm đỏ nhấp nháy — chỉ dùng làm dấu hiệu đang quay. */
export function RecDot({ size = 8, color = colors.rec }: { size?: number; color?: string }) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 0.25, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity: v }} />;
}

// ---------------------------------------------------------------------------
// Nền: vài vòng tròn lớn rất mờ (indigo + teal), trôi rất chậm
// ---------------------------------------------------------------------------

/** Vòng tròn "mờ biên": các lớp đồng tâm chồng lên nhau, tâm đậm nhất = `opacity`. */
function SoftCircle({ size, color, opacity }: { size: number; color: string; opacity: number }) {
  const layers = [1, 0.8, 0.6, 0.42];
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {layers.map((f) => (
        <View
          key={f}
          style={{
            position: 'absolute',
            width: size * f,
            height: size * f,
            borderRadius: (size * f) / 2,
            backgroundColor: color,
            opacity: opacity / layers.length,
          }}
        />
      ))}
    </View>
  );
}

/** Lớp nền trang trí (không nhận chạm). `strong` cho màn đăng nhập/đăng ký. */
export function Ambient({ strong }: { strong?: boolean }) {
  const reduce = useReduceMotion();
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) {
      t.setValue(0);
      return;
    }
    const ease = Easing.inOut(Easing.sin);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(t, { toValue: 1, duration: 18000, easing: ease, useNativeDriver: true }),
        Animated.timing(t, { toValue: 0, duration: 18000, easing: ease, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, t]);
  const dx = t.interpolate({ inputRange: [0, 1], outputRange: [0, 18] });
  const dy = t.interpolate({ inputRange: [0, 1], outputRange: [0, -14] });
  const a = strong ? 0.12 : 0.07;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <Animated.View style={{ position: 'absolute', top: -140, left: -120, transform: [{ translateX: dx }, { translateY: dy }] }}>
        <SoftCircle size={360} color={colors.blobIndigo} opacity={a} />
      </Animated.View>
      <Animated.View style={{ position: 'absolute', bottom: -160, right: -140, transform: [{ translateX: Animated.multiply(dx, -1) }, { translateY: Animated.multiply(dy, -1) }] }}>
        <SoftCircle size={400} color={colors.blobTeal} opacity={a * 0.85} />
      </Animated.View>
      {strong ? (
        <Animated.View style={{ position: 'absolute', top: '42%', right: -90, transform: [{ translateY: dx }] }}>
          <SoftCircle size={220} color={colors.blobIndigo} opacity={a * 0.6} />
        </Animated.View>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Bàn phím: tự tính phần bàn phím đè lên khung nhìn, không phụ thuộc cửa sổ có co lại hay không
// (Android edge-to-edge của Expo SDK 54 thường KHÔNG co cửa sổ dù adjustResize).
// ---------------------------------------------------------------------------

export interface KeyboardFrame {
  /** Mép trên bàn phím (tọa độ màn hình). */
  top: number;
  height: number;
}

/** Bàn phím đang mở (mép trên + chiều cao), null khi đóng. */
export function useKeyboard(): KeyboardFrame | null {
  const [kb, setKb] = useState<KeyboardFrame | null>(null);
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvt, (e) => {
      const screenH = Dimensions.get('screen').height;
      const height = e.endCoordinates.height;
      if (!(height > 0)) {
        setKb(null);
        return;
      }
      // Android: screenY = đáy vùng hiển thị (= mép trên bàn phím), height không gồm thanh điều hướng.
      // Giá trị bất thường (máy lạ) → suy ra từ chiều cao.
      let top = e.endCoordinates.screenY;
      if (!(top > 0) || screenH - top < height) top = screenH - height;
      setKb((prev) => (prev && prev.top === top && prev.height === height ? prev : { top, height }));
    });
    const hide = Keyboard.addListener(hideEvt, () => setKb(null));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return kb;
}

/** Mép trên bàn phím (tọa độ màn hình), null khi bàn phím đóng. */
export function useKeyboardTop(): number | null {
  return useKeyboard()?.top ?? null;
}

/**
 * Phần bàn phím đè lên khung `containerRef` (đo bằng measureInWindow): đúng cả khi hệ thống
 * đã co cửa sổ (phần đè = 0) lẫn khi không co (edge-to-edge), có tính thanh tab / vùng an toàn phía dưới.
 */
export function useKeyboardOverlap() {
  const kb = useKeyboard();
  const kbRef = useRef(kb);
  kbRef.current = kb;
  const containerRef = useRef<View>(null);
  const [overlap, setOverlap] = useState(0);

  const measure = useCallback(() => {
    const c = containerRef.current;
    if (!kbRef.current || !c) {
      setOverlap(0);
      return;
    }
    c.measureInWindow((_x, y, _w, h) => {
      const k = kbRef.current;
      if (!k) return setOverlap(0);
      if (!h) return;
      setOverlap(Math.max(0, Math.round(y + h - k.top)));
    });
  }, []);

  useEffect(() => {
    measure();
    if (!kb) return;
    // Máy có co cửa sổ: đợi bố cục mới rồi đo lại (onLayout cũng đo lại).
    const t = setTimeout(measure, 300);
    return () => clearTimeout(t);
  }, [kb, measure]);

  return { kb, kbRef, overlap, containerRef, onLayout: measure };
}

const REVEAL_MARGIN = 16;
/** Chừa chỗ dưới ô nhập cho dòng lỗi / gợi ý. */
const REVEAL_EXTRA = 22;

/** Cuộn `scroll` để ô đang nhập nằm trên bàn phím (và trong khung nhìn). */
export function revealFocusedInput(scroll: ScrollView | null, container: View | null, kb: KeyboardFrame | null, offsetY: number) {
  const input = TextInput.State.currentlyFocusedInput();
  if (!kb || !input || !scroll || !container) return;
  container.measureInWindow((_cx, cy, _cw, ch) => {
    if (!ch) return;
    const visibleTop = cy + spacing.sm;
    const visibleBottom = Math.min(cy + ch, kb.top) - REVEAL_MARGIN;
    input.measureInWindow((_x, y, _w, h) => {
      if (!h) return;
      const bottom = y + h + REVEAL_EXTRA;
      let delta = 0;
      if (bottom > visibleBottom) delta = Math.min(bottom - visibleBottom, y - visibleTop); // ô cao hơn khung: ưu tiên mép trên
      else if (y < visibleTop) delta = y - visibleTop;
      if (Math.abs(delta) > 1) scroll.scrollTo({ y: Math.max(0, offsetY + delta), animated: true });
    });
  });
}

/** Cuộn để ô đang nhập không bị bàn phím che (Screen cung cấp, Field gọi khi được focus). */
const RevealInputContext = createContext<(() => void) | null>(null);
export const RevealInputProvider = RevealInputContext.Provider;

/**
 * Khung màn hình. Bàn phím mở: thêm khoảng đệm dưới đúng bằng phần bị bàn phím che (đo thực tế),
 * nên luôn cuộn được tới ô cuối cùng, rồi cuộn ô đang nhập lên trên bàn phím.
 */
export function Screen({
  children,
  scroll = true,
  edges = ['bottom', 'left', 'right'],
  style,
  contentStyle,
  ambient = 'subtle',
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  /** Vòng tròn nền: 'auth' rõ hơn (màn đăng nhập), 'subtle' rất nhạt, false = tắt. */
  ambient?: 'auth' | 'subtle' | false;
}) {
  const scrollRef = useRef<ScrollView>(null);
  const offsetY = useRef(0);
  const nav = useContext(NavigationContext);
  const { kb, kbRef, overlap, containerRef, onLayout } = useKeyboardOverlap();

  const reveal = useCallback(() => {
    if (nav && !nav.isFocused()) return; // màn bị che bởi màn khác trong stack
    revealFocusedInput(scrollRef.current, containerRef.current, kbRef.current, offsetY.current);
  }, [nav, containerRef, kbRef]);

  // Bàn phím mở / đổi cỡ, hoặc phần đệm vừa cập nhật: cuộn tới ô đang nhập.
  useEffect(() => {
    if (!kb) return;
    const t = setTimeout(reveal, 60);
    return () => clearTimeout(t);
  }, [kb, overlap, reveal]);

  return (
    <SafeAreaView style={[styles.screen, style]} edges={edges}>
      {ambient ? <Ambient strong={ambient === 'auth'} /> : null}
      <View ref={containerRef} onLayout={onLayout} collapsable={false} style={{ flex: 1 }}>
        {scroll ? (
          <RevealInputContext.Provider value={reveal}>
            <ScrollView
              ref={scrollRef}
              contentContainerStyle={[styles.scrollContent, contentStyle, overlap > 0 ? { paddingBottom: spacing.lg + overlap } : null]}
              keyboardShouldPersistTaps="handled"
              // Không đóng bàn phím khi kéo (Android: kéo tới cuối danh sách làm mất bàn phím).
              keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'}
              scrollEventThrottle={16}
              onScroll={(e) => {
                offsetY.current = e.nativeEvent.contentOffset.y;
              }}
            >
              {children}
            </ScrollView>
          </RevealInputContext.Provider>
        ) : (
          <View style={{ flex: 1, paddingBottom: overlap }}>{children}</View>
        )}
      </View>
    </SafeAreaView>
  );
}

export function Title({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.title, style]}>{children}</Text>;
}

export function SectionTitle({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.section, style]}>{children}</Text>;
}

export function Muted({ children, style, numberOfLines }: { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  return (
    <Text style={[styles.muted, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }, style]}>{children}</View>;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

// ---------------------------------------------------------------------------
// Nút
// ---------------------------------------------------------------------------

/**
 * Nút dạng viên: primary = tô màu chính · tonal = nền accentSoft, chữ accent ·
 * secondary = nền surface2 · danger = tô màu nguy hiểm · ghost = chỉ chữ.
 */
type ButtonVariant = 'primary' | 'tonal' | 'secondary' | 'danger' | 'ghost';

function variantColors(variant: ButtonVariant) {
  switch (variant) {
    case 'primary':
      return { bg: colors.primary, fg: colors.primaryInk, pressed: colors.primaryPressed };
    case 'tonal':
      return { bg: colors.accentSoft, fg: colors.accent, pressed: colors.accentSoft };
    case 'danger':
      return { bg: colors.danger, fg: colors.dangerInk, pressed: colors.danger };
    case 'secondary':
      return { bg: colors.surface2, fg: colors.text, pressed: colors.surface3 };
    default:
      return { bg: 'transparent', fg: colors.accent, pressed: colors.accentSoft };
  }
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  ready = true,
  style,
  small,
  icon,
  iconNode,
  accessibilityLabel,
  textColor,
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  /**
   * false = mờ (chưa nhập đủ) nhưng VẪN bấm được để hiện lỗi từng ô;
   * true = sáng, có bóng màu. Khác `disabled` (không bấm được).
   */
  ready?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
  icon?: IconName;
  /** Biểu tượng tùy biến (vd. biểu tượng có hiệu ứng xoay). */
  iconNode?: ReactNode;
  accessibilityLabel?: string;
  /** Đổi màu chữ/biểu tượng (vd. nút ghost màu nguy hiểm). */
  textColor?: string;
}) {
  const isDisabled = disabled || loading;
  const v = variantColors(variant);
  const c = textColor ? { ...v, fg: textColor } : v;
  const dim = !!disabled || (!ready && !loading);
  const solid = variant === 'primary' || variant === 'danger';
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      onPress={onPress}
      disabled={isDisabled}
      pressedStyle={{ backgroundColor: c.pressed }}
      style={[
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: c.bg, opacity: dim ? 0.5 : 1 },
        solid && !dim && !small ? glow(c.bg) : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={c.fg} size="small" />
      ) : (
        <View style={styles.buttonInner}>
          {iconNode ?? (icon ? <Icon name={icon} size={small ? 16 : 18} color={c.fg} /> : null)}
          {title ? <Text style={[styles.buttonText, small && styles.buttonTextSmall, { color: c.fg }]}>{title}</Text> : null}
        </View>
      )}
    </PressableScale>
  );
}

/** Nút tròn chỉ có biểu tượng. */
export function IconButton({
  icon,
  iconNode,
  onPress,
  disabled,
  label,
  size = 36,
  style,
  color = colors.text,
}: {
  icon?: IconName;
  iconNode?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  label: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
  color?: string;
}) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      pressedStyle={{ backgroundColor: colors.surface3 }}
      style={[styles.iconButton, { width: size, height: size, opacity: disabled ? 0.45 : 1 }, style]}
    >
      {iconNode ?? (icon ? <Icon name={icon} size={18} color={color} /> : null)}
    </PressableScale>
  );
}

// ---------------------------------------------------------------------------
// Nhập liệu
// ---------------------------------------------------------------------------

/** Ô nhập nền surface2; viền accent khi đang nhập, viền đỏ khi lỗi. */
export function Field({
  label,
  error,
  hint,
  style,
  onFocus,
  onBlur,
  ref,
  secureTextEntry,
  ...props
}: TextInputProps & {
  label: string;
  error?: string | null;
  hint?: string | null;
  style?: StyleProp<ViewStyle>;
  ref?: React.Ref<TextInput>;
}) {
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false); // ô mật khẩu: đang hiện chữ
  const reveal = useContext(RevealInputContext);
  return (
    <View style={[styles.field, style]}>
      <Text style={styles.label}>{label}</Text>
      <View>
        <TextInput
          ref={ref}
          placeholderTextColor={colors.muted}
          selectionColor={colors.accent}
          cursorColor={colors.accent}
          autoCorrect={false}
          secureTextEntry={secureTextEntry && !shown}
          {...props}
          onFocus={(e) => {
            setFocused(true);
            // Chuyển sang ô khác khi bàn phím đang mở: cuộn ô mới lên trên bàn phím.
            if (reveal) setTimeout(reveal, 100);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            secureTextEntry && { paddingRight: 48 },
            focused && { borderColor: colors.accent },
            error ? { borderColor: colors.danger } : null,
            props.editable === false && { opacity: 0.6 },
          ]}
        />
        {secureTextEntry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={shown ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            onPress={() => setShown(!shown)}
            style={styles.eyeButton}
          >
            <Icon name={shown ? 'eye-off' : 'eye'} size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

/** Dòng chỉ đọc (khóa): nhãn · giá trị · biểu tượng khóa. */
export function LockedRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <View style={styles.lockedRow} accessibilityLabel={`${label}: ${value || 'trống'}`}>
      <Text style={styles.lockedLabel}>{label}</Text>
      <Text style={styles.lockedValue} numberOfLines={1} selectable>
        {value || '—'}
      </Text>
      <Icon name="lock" size={14} color={colors.muted} />
    </View>
  );
}

export function CheckMark({ checked, round }: { checked: boolean; round?: boolean }) {
  return (
    <View style={[styles.checkbox, round && { borderRadius: radius.pill }, checked && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
      {checked ? <Icon name="check" size={14} color={colors.primaryInk} strokeWidth={2.5} /> : null}
    </View>
  );
}

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={() => onChange(!checked)} style={styles.checkboxRow}>
      <CheckMark checked={checked} />
      <Text style={[typo.body, { flex: 1, color: colors.text }]}>{label}</Text>
    </Pressable>
  );
}

/** Nhóm lựa chọn dạng viên (độ phân giải, FPS...). */
export function Chips<T extends string | number>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <Row style={{ flexWrap: 'wrap' }}>
      {options.map((o) => {
        const active = o === value;
        return (
          <PressableScale
            key={String(o)}
            disabled={disabled}
            onPress={() => onChange(o)}
            style={[styles.chip, active && styles.chipActive, disabled && { opacity: 0.45 }]}
          >
            <Text style={[styles.chipText, active && { color: colors.accent }]}>{String(o)}</Text>
          </PressableScale>
        );
      })}
    </Row>
  );
}

/** Thanh chọn hai/ba mục dạng viên (Trên máy / Đã tải lên). */
export function Segmented<K extends string>({
  items,
  value,
  onChange,
  style,
}: {
  items: readonly (readonly [K, string])[];
  value: K;
  onChange: (k: K) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.segment, style]}>
      {items.map(([key, label]) => {
        const active = key === value;
        return (
          <Pressable key={key} onPress={() => onChange(key)} style={[styles.segItem, active && styles.segActive]}>
            <Text style={[typo.smallMedium, { color: active ? colors.accent : colors.muted }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Hiển thị trạng thái
// ---------------------------------------------------------------------------

export function ProgressBar({ percent, color = colors.primary, height = 4 }: { percent: number; color?: string; height?: number }) {
  const p = Math.max(0, Math.min(100, percent || 0));
  return (
    <View style={[styles.progressTrack, { height, borderRadius: height }]}>
      <View style={{ width: `${p}%`, height, backgroundColor: color, borderRadius: height }} />
    </View>
  );
}

type BannerKind = 'danger' | 'warning' | 'success' | 'info';
const BANNER = (): Record<BannerKind, { fg: string; bg: string }> => ({
  danger: { fg: colors.danger, bg: colors.dangerBg },
  warning: { fg: colors.warning, bg: colors.warningBg },
  success: { fg: colors.success, bg: colors.successBg },
  info: { fg: colors.text, bg: colors.surface2 },
});

export function Banner({ kind = 'info', children, style }: { kind?: BannerKind; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = BANNER()[kind];
  return (
    <View style={[styles.banner, { backgroundColor: c.bg }, style]}>
      {typeof children === 'string' ? <Text style={[typo.small, { color: c.fg }]}>{children}</Text> : children}
    </View>
  );
}

export function Badge({ text, color = colors.muted, bg = colors.surface2, icon }: { text: string; color?: string; bg?: string; icon?: IconName }) {
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      {icon ? <Icon name={icon} size={12} color={color} strokeWidth={2.25} /> : null}
      <Text style={[typo.captionMedium, { color }]}>{text}</Text>
    </View>
  );
}

/** Một thông số nhỏ có biểu tượng (pin, bộ nhớ...). */
export function Stat({ icon, text, color = colors.muted, level }: { icon: IconName; text: string; color?: string; level?: number | null }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Icon name={icon} size={14} color={color} level={level} />
      <Text style={[typo.caption, { color, fontVariant: ['tabular-nums'] }]}>{text}</Text>
    </View>
  );
}

export function Empty({ text, sub }: { text: string; sub?: string }) {
  return (
    <View style={{ padding: spacing.xl, alignItems: 'center', gap: spacing.xs }}>
      <Text style={sub ? styles.emptyTitle : styles.muted}>{text}</Text>
      {sub ? <Text style={styles.muted}>{sub}</Text> : null}
    </View>
  );
}

export function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, backgroundColor: colors.bg }}>
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

/** Viên "Ngoại tuyến" nhỏ — chỉ hiện khi mất mạng. */
export function OfflinePill({ style }: { style?: StyleProp<ViewStyle> }) {
  const online = useStore(network);
  if (online) return null;
  return (
    <View style={[styles.offlinePill, style]} accessibilityRole="text" accessibilityLabel="Ngoại tuyến">
      <View style={styles.offlineDot} />
      <Text style={[typo.captionMedium, { color: colors.warning }]}>Ngoại tuyến</Text>
    </View>
  );
}

/** Ảnh đại diện: ảnh từ máy chủ, hoặc vòng tròn chữ cái đầu. */
export function Avatar({ user, size = 40, style }: { user: UserInfo | null | undefined; size?: number; style?: StyleProp<ViewStyle> }) {
  const uri = resolveServerUrl(getServerUrl(), user?.avatar_url ?? null);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  const box = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.avatar, box, style]}>
      {uri && !failed ? (
        <Image source={{ uri }} style={box} onError={() => setFailed(true)} accessibilityIgnoresInvertColors />
      ) : (
        <Text style={{ ...type(600), fontSize: Math.max(12, Math.round(size * 0.36)), color: colors.accent }}>
          {initials(user?.first_name, user?.last_name)}
        </Text>
      )}
    </View>
  );
}

export const styles = themedStyles(() => ({
  baseText: { ...type(400), color: colors.text },
  screen: { flex: 1, backgroundColor: colors.bg },
  scrollContent: { padding: spacing.lg, gap: spacing.md, flexGrow: 1 },
  title: { ...typo.title, color: colors.text },
  section: { ...typo.section, color: colors.text },
  muted: { ...typo.small, color: colors.muted },
  emptyTitle: { ...typo.bodyMedium, color: colors.text },
  button: {
    minHeight: 48,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonSmall: { minHeight: 36, paddingHorizontal: spacing.lg },
  buttonInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  buttonText: typo.button,
  buttonTextSmall: { ...type(600), fontSize: 13, lineHeight: 18 },
  iconButton: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface2,
  },
  field: { gap: 6 },
  label: { ...typo.smallMedium, color: colors.muted },
  input: {
    ...type(400),
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: colors.surface2,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: Platform.OS === 'ios' ? 12 : 9,
    fontSize: 15,
    color: colors.text,
  },
  eyeButton: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 48, alignItems: 'center', justifyContent: 'center' },
  fieldError: { ...typo.caption, color: colors.danger },
  hint: { ...typo.caption, color: colors.muted },
  lockedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 },
  lockedLabel: { ...typo.small, color: colors.muted, width: 104 },
  lockedValue: { ...typo.small, color: colors.text, flex: 1, textAlign: 'right' },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
    ...elevation(2),
  },
  chip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surface2,
  },
  chipActive: { backgroundColor: colors.accentSoft },
  chipText: { ...typo.smallMedium, color: colors.text, fontVariant: ['tabular-nums'] },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surface2,
    borderRadius: radius.pill,
    padding: 4,
  },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm, borderRadius: radius.pill },
  segActive: { backgroundColor: colors.surface, ...elevation(1) },
  progressTrack: { backgroundColor: colors.surface3, overflow: 'hidden', width: '100%' },
  banner: { borderRadius: radius.lg, padding: spacing.md },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  offlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.warningBg,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  offlineDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.warning },
  avatar: { backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
}));
