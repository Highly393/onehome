import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Speech to text for OneHome AI, only ever on the phone itself.
 *
 * It uses Apple's and Android's own speech recognisers with
 * `requiresOnDeviceRecognition`, so the recording is never sent to Apple's or
 * Google's servers. If this phone can't recognise speech on the device (some
 * older Android phones, web browsers), the mic stays off and says why, rather
 * than quietly falling back to a cloud service.
 *
 * The native module is missing in Expo Go and older builds; then the mic says
 * it needs the latest app build.
 */

type SpeechModule = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;
type Sub = { remove: () => void };

let cached: SpeechModule | null | undefined;
function speech(): SpeechModule | null {
  if (cached !== undefined) return cached;
  cached = null;
  if (process.env.EXPO_OS === 'web') return cached; // browsers send audio to a server
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = (require('expo-speech-recognition') as typeof import('expo-speech-recognition')).ExpoSpeechRecognitionModule;
  } catch {
    cached = null;
  }
  return cached;
}

export type VoiceState = 'idle' | 'starting' | 'listening';

/** English locale for the recogniser: the phone's own if it is English, else British English. */
export function speechLocale(): string {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale;
    return /^en(-|$)/i.test(loc) ? loc : 'en-GB';
  } catch {
    return 'en-GB';
  }
}

/** Maps recogniser errors to plain words. Exported for tests. */
export function voiceErrorMessage(code: string): string | null {
  switch (code) {
    case 'aborted':
    case 'no-speech':
    case 'speech-timeout':
      return null; // nothing said: no need to complain
    case 'not-allowed':
      return 'OneHome needs microphone and speech recognition access. Turn them on in Settings, or type instead.';
    case 'language-not-supported':
      return "This phone hasn't downloaded on-device speech for English yet. Check your phone's dictation or speech settings, or type instead.";
    case 'network':
    case 'service-not-allowed':
      return "This phone can't turn speech into text on the device, so voice is off to keep your words private. You can type instead.";
    case 'busy':
      return 'The microphone is busy. Try again in a moment.';
    case 'interrupted':
      return 'Listening stopped because something else used the microphone.';
    case 'audio-capture':
      return "The microphone isn't working. Try again, or type instead.";
    default:
      return "I couldn't hear that. Try again, or type instead.";
  }
}

export function useVoice({ onFinal, contextualStrings }: { onFinal: (text: string) => void; contextualStrings: string[] }) {
  const [state, setState] = useState<VoiceState>('idle');
  const [partial, setPartial] = useState('');
  const [error, setError] = useState<string | null>(null);
  const subs = useRef<Sub[]>([]);
  const finalSent = useRef(false);
  const onFinalRef = useRef(onFinal);
  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  const cleanup = useCallback(() => {
    subs.current.forEach((s) => s.remove());
    subs.current = [];
  }, []);

  useEffect(
    () => () => {
      cleanup();
      speech()?.abort();
    },
    [cleanup],
  );

  const stop = useCallback(() => {
    speech()?.stop();
  }, []);

  const start = useCallback(async () => {
    setError(null);
    const mod = speech();
    if (!mod) {
      setError(process.env.EXPO_OS === 'web' ? 'Voice works in the OneHome app on your phone. Type here instead.' : 'Voice needs the latest OneHome app build. You can type instead, or use the mic on your keyboard.');
      return;
    }
    try {
      if (!mod.isRecognitionAvailable() || !mod.supportsOnDeviceRecognition()) {
        setError(voiceErrorMessage('service-not-allowed'));
        return;
      }
      setState('starting');
      const perm = await mod.requestPermissionsAsync();
      if (!perm.granted) {
        setState('idle');
        setError(voiceErrorMessage('not-allowed'));
        return;
      }
      cleanup();
      finalSent.current = false;
      setPartial('');
      subs.current = [
        mod.addListener('start', () => setState('listening')),
        mod.addListener('result', (ev) => {
          const text = ev.results[0]?.transcript?.trim() ?? '';
          setPartial(text);
          if (ev.isFinal && text && !finalSent.current) {
            finalSent.current = true;
            onFinalRef.current(text);
          }
        }),
        mod.addListener('error', (ev) => {
          const msg = voiceErrorMessage(ev.error);
          if (msg) setError(msg);
        }),
        mod.addListener('end', () => {
          setState('idle');
          setPartial('');
          cleanup();
        }),
      ];
      mod.start({
        lang: speechLocale(),
        interimResults: true,
        continuous: false,
        maxAlternatives: 1,
        // Never send audio off the phone. If the device can't, it errors instead.
        requiresOnDeviceRecognition: true,
        addsPunctuation: true,
        contextualStrings: contextualStrings.slice(0, 100),
        iosTaskHint: 'dictation',
        androidIntentOptions: { EXTRA_LANGUAGE_MODEL: 'free_form' },
      });
    } catch {
      setState('idle');
      cleanup();
      setError(voiceErrorMessage('unknown'));
    }
  }, [cleanup, contextualStrings]);

  return { state, partial, error, start, stop, clearError: () => setError(null) };
}
