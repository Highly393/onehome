// Supabase client reads these at import time; tests never hit the network.
process.env.EXPO_PUBLIC_SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321';
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'test-anon-key';

// Gesture Handler's own native-module stand-in.
require('react-native-gesture-handler/jestSetup');
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
// Minimal Reanimated stand-in: tests check behaviour, not animation.
jest.mock('react-native-reanimated', () => {
  const { View, Text, ScrollView } = require('react-native');
  const builder = () => {
    const b = { duration: () => b, delay: () => b, springify: () => b };
    return b;
  };
  return {
    __esModule: true,
    default: { View, Text, ScrollView, createAnimatedComponent: (c) => c },
    useSharedValue: (v) => {
      const box = { value: v, get: () => box.value, set: (next) => void (box.value = typeof next === 'function' ? next(box.value) : next) };
      return require('react').useState(box)[0];
    },
    useAnimatedStyle: (fn) => fn(),
    withRepeat: (v) => v,
    withTiming: (v, _config, done) => {
      done?.(true);
      return v;
    },
    withSpring: (v) => v,
    withDelay: (_ms, v) => v,
    useAnimatedReaction: () => undefined,
    isSharedValue: (v) => typeof v?.get === 'function',
    FadeIn: builder(),
    FadeInDown: builder(),
    FadeInUp: builder(),
    FadeOutUp: builder(),
    FadeOut: builder(),
    LinearTransition: builder(),
    cubicBezier: () => 'ease-out',
    useReducedMotion: () => false,
    useAnimatedRef: () => ({ current: null }),
    useScrollViewOffset: () => ({ value: 0 }),
    interpolate: (v) => v,
  };
});

// The theme reads the saved appearance choice from AsyncStorage.
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
