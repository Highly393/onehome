import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, Card, Checkbox, Chip, ChipRow, DateTimeField, Icon, Screen, SwitchRow, Text, TextField, useToast } from '@/components/ui';
import { useEventMutations } from '@/features/calendar/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { useLibraryMutations } from '@/features/library/api';
import { appleAIReady, plain, readWithAppleAI, type SmartUnderstanding } from '@/features/scan/apple-ai';
import { canReadPhotos, readTextFromPhoto } from '@/features/scan/read-text';
import { docKindMeta, understand, type DocKind, type Suggestion } from '@/features/scan/understand';
import { useTaskMutations } from '@/features/tasks/api';
import { endOfDay, startOfDay } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import type { EventCategory } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

const EVENT_CATEGORY: Record<DocKind, EventCategory> = {
  school: 'school',
  appointment: 'appointment',
  bill: 'general',
  invitation: 'social',
  receipt: 'general',
  travel: 'travel',
  letter: 'general',
};

const KIND_ICON = {
  school: 'school',
  appointment: 'medkit',
  bill: 'receipt',
  invitation: 'gift',
  receipt: 'cart',
  travel: 'airplane',
  letter: 'document-text',
} as const;

/** Keeps the saved copy well inside the library's size limit once encrypted. */
const MAX_SAVED_TEXT = 8000;

type Draft = Suggestion & { selected: boolean };

export default function ScanDocument() {
  const { colors, spacing } = useTheme();
  const household = useCurrentHousehold();
  const toast = useToast();
  const events = useEventMutations(household.id);
  const tasks = useTaskMutations(household.id);
  const library = useLibraryMutations(household.id);

  const [stage, setStage] = useState<'start' | 'reading' | 'paste' | 'result'>('start');
  const [pasted, setPasted] = useState('');
  const [text, setText] = useState('');
  const [result, setResult] = useState<SmartUnderstanding | null>(null);
  const [thinking, setThinking] = useState(false);
  const run = useRef(0);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [saveCopy, setSaveCopy] = useState(true);
  const [showText, setShowText] = useState(false);
  const [saving, setSaving] = useState(false);

  const photosOk = useMemo(() => canReadPhotos(), []);
  const locale = useMemo(() => Intl.DateTimeFormat().resolvedOptions().locale, []);
  const mayEvents = can.createEvent(household.role);
  const mayTasks = can.createTask(household.role);
  const mayLibrary = can.addLibraryItem(household.role);

  const analyse = (lines: string[]) => {
    const u = understand(lines, new Date(), locale);
    const all = lines.join('\n');
    const id = ++run.current;
    setText(all);
    setResult(plain(u));
    setDrafts(
      u.suggestions
        .filter((s) => (s.type === 'event' ? mayEvents : mayTasks))
        .map((s) => ({ ...s, selected: true })),
    );
    setSaveCopy(mayLibrary);
    setStage('result');
    haptics.success();

    // Show the rules' reading straight away, then let Apple Intelligence improve
    // the words where the iPhone supports it. Titles the person already edited are kept.
    appleAIReady()
      .then((ok) => {
        if (!ok || run.current !== id) return null;
        setThinking(true);
        return readWithAppleAI(all, u);
      })
      .then((smart) => {
        if (!smart) return;
        if (run.current !== id || !smart.byAppleAI) return;
        setResult(smart);
        const titles = new Map(smart.suggestions.map((s) => [s.id, s.title]));
        const original = new Map(u.suggestions.map((s) => [s.id, s.title]));
        setDrafts((ds) => ds.map((d) => (d.title === original.get(d.id) ? { ...d, title: titles.get(d.id) ?? d.title } : d)));
      })
      .finally(() => {
        if (run.current === id) setThinking(false);
      });
  };

  const snap = async (source: 'camera' | 'library') => {
    const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast.error(source === 'camera' ? 'Allow camera access in Settings to snap a document.' : 'Allow photo access in Settings to choose a document.');
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: false, exif: false };
    const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return;
    setStage('reading');
    try {
      const lines = await readTextFromPhoto(asset.uri);
      if (!lines.join('').trim()) {
        toast.error('No writing found. Try again in better light, with the page filling the photo.');
        setStage('start');
        return;
      }
      analyse(lines);
    } catch (e) {
      toast.error(e);
      setStage('start');
    }
  };

  const update = (id: string, patch: Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.id === id ? { ...d, ...patch } : d)));

  const chosen = drafts.filter((d) => d.selected && d.title.trim());
  const total = chosen.length + (saveCopy ? 1 : 0);

  const addAll = async () => {
    if (!result || total === 0) return;
    setSaving(true);
    const added: string[] = [];
    let done = 0;
    try {
      for (const d of chosen) {
        const title = d.title.trim().slice(0, 120);
        const note = `From a snapped ${docKindMeta[result.kind].label.toLowerCase()}: “${d.source.slice(0, 300)}”`;
        if (d.type === 'event') {
          const start = d.allDay ? startOfDay(d.start) : d.start;
          const end = d.allDay ? endOfDay(d.start) : new Date(d.start.getTime() + 60 * 60_000);
          await events.create.mutateAsync({
            title,
            description: note,
            location: null,
            category: EVENT_CATEGORY[result.kind],
            starts_at: start.toISOString(),
            ends_at: end.toISOString(),
            all_day: d.allDay,
            recurrence: 'none',
            recurrence_until: null,
            memberIds: [],
          });
        } else {
          // A deadline with no time is due by the end of that day.
          const due = d.allDay ? endOfDay(d.start) : d.start;
          await tasks.create.mutateAsync({
            title,
            description: note,
            category: result.kind === 'bill' ? 'Bills' : null,
            priority: 'normal',
            assignee_id: null,
            due_at: due.toISOString(),
            recurrence: 'none',
            event_id: null,
          });
        }
        added.push(d.id);
        done += 1;
      }
      if (saveCopy) {
        await library.create.mutateAsync({
          kind: 'document',
          title: result.title.slice(0, 120),
          body: [result.summary, ...result.keyPoints.map((p) => `• ${p}`), '', text].join('\n').slice(0, MAX_SAVED_TEXT),
          url: null,
          adults_only: false,
        });
        done += 1;
      }
      toast.success(done === 1 ? 'Added to OneHome' : `${done} things added to OneHome`);
      router.back();
    } catch (e) {
      toast.error(e);
      // Untick what already went in so a retry doesn't add it twice.
      setDrafts((ds) => ds.map((d) => (added.includes(d.id) ? { ...d, selected: false } : d)));
    } finally {
      setSaving(false);
    }
  };

  const privacy = (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
      <Icon name="lock-closed" size={16} color={colors.textSecondary} />
      <Text variant="caption" tone="textSecondary" style={{ flex: 1 }}>
        Read on this phone. The photo isn’t uploaded or kept, and anything you add is end-to-end encrypted.
      </Text>
    </View>
  );

  if (stage === 'reading') {
    return (
      <Screen>
        <View style={{ alignItems: 'center', gap: 12, paddingVertical: spacing.xl * 2 }}>
          <ActivityIndicator color={colors.primary} />
          <Text variant="bodyStrong">Reading your document…</Text>
          <Text tone="textSecondary" align="center">This happens on your phone.</Text>
        </View>
      </Screen>
    );
  }

  if (stage === 'start' || stage === 'paste') {
    return (
      <Screen>
        <View style={{ alignItems: 'center', gap: 10, paddingVertical: spacing.lg }}>
          <Icon name="scan" size={40} color={colors.primary} />
          <Text variant="title" align="center">Snap a document</Text>
          <Text tone="textSecondary" align="center">
            A school letter, bill, invitation or appointment card. OneHome works out what it is and offers to add the dates and to-dos.
          </Text>
        </View>
        {photosOk ? (
          <View style={{ gap: 8 }}>
            <Button label="Take a photo" icon="camera" onPress={() => snap('camera')} testID="scan-camera" />
            <Button label="Choose a photo" icon="images" variant="secondary" onPress={() => snap('library')} />
          </View>
        ) : (
          <Card>
            <Text tone="textSecondary">Reading photos needs the installed OneHome app. You can paste the text of a letter or email below.</Text>
          </Card>
        )}
        {stage === 'paste' || !photosOk ? (
          <View style={{ gap: 8 }}>
            <TextField
              label="Paste text"
              placeholder="Paste an email or message here"
              value={pasted}
              onChangeText={setPasted}
              multiline
              maxLength={20000}
              testID="scan-paste"
            />
            <Button label="Read it" variant="secondary" disabled={!pasted.trim()} onPress={() => analyse(pasted.split('\n'))} testID="scan-read" />
          </View>
        ) : (
          <Button label="Paste text instead" variant="ghost" size="sm" onPress={() => setStage('paste')} />
        )}
        {privacy}
      </Screen>
    );
  }

  if (!result) return null;
  const meta = docKindMeta[result.kind];
  const extras = [
    ...result.amounts.slice(0, 3).map((a) => a.text),
    ...result.phones.slice(0, 2),
    ...result.emails.slice(0, 2),
  ];

  return (
    <Screen
      footer={
        <Button
          label={total === 0 ? 'Nothing selected' : total === 1 ? 'Add 1 thing' : `Add ${total} things`}
          onPress={addAll}
          disabled={total === 0}
          loading={saving}
          testID="scan-add"
        />
      }>
      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name={KIND_ICON[result.kind]} size={22} color={colors.primary} />
          <Text variant="caption" tone="textSecondary">{meta.label}</Text>
        </View>
        <Text variant="title">{result.title}</Text>
        <Text tone="textSecondary">{result.summary}</Text>
        {result.keyPoints.map((p) => (
          <View key={p} style={{ flexDirection: 'row', gap: 8 }}>
            <Icon name="checkmark-circle-outline" size={16} color={colors.primary} />
            <Text style={{ flex: 1 }}>{p}</Text>
          </View>
        ))}
        {thinking ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <ActivityIndicator size="small" color={colors.textSecondary} />
            <Text variant="caption" tone="textSecondary">Apple Intelligence is reading it on your iPhone…</Text>
          </View>
        ) : result.byAppleAI ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="sparkles" size={14} color={colors.textSecondary} />
            <Text variant="caption" tone="textSecondary">Summary by Apple Intelligence, on this iPhone. Check the dates before adding.</Text>
          </View>
        ) : null}
        {extras.length ? (
          <ChipRow>
            {extras.map((x) => (
              <Chip key={x} label={x} />
            ))}
          </ChipRow>
        ) : null}
      </Card>

      {drafts.length ? (
        <View style={{ gap: 10 }}>
          <Text variant="bodyStrong">Suggested for your family</Text>
          {drafts.map((d) => (
            <Card key={d.id} style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Checkbox checked={d.selected} onToggle={() => update(d.id, { selected: !d.selected })} label={`Add ${d.title}`} />
                <Text variant="caption" tone="textSecondary">{d.type === 'event' ? 'Calendar event' : 'To-do with a deadline'}</Text>
              </View>
              {d.selected ? (
                <>
                  <TextField label="Title" value={d.title} onChangeText={(t) => update(d.id, { title: t })} maxLength={120} />
                  <SwitchRow title="All day" value={d.allDay} onChange={(v) => update(d.id, { allDay: v })} />
                  <DateTimeField label={d.type === 'event' ? 'When' : 'Due'} mode={d.allDay ? 'date' : 'datetime'} value={d.start} onChange={(v) => update(d.id, { start: v })} />
                  <Text variant="caption" tone="textMuted">Found in: “{d.source}”</Text>
                </>
              ) : null}
            </Card>
          ))}
        </View>
      ) : null}

      {mayLibrary ? (
        <SwitchRow title="Save a copy in the family library" subtitle="The text only, not the photo" value={saveCopy} onChange={setSaveCopy} />
      ) : null}

      <Button label={showText ? 'Hide the text' : 'Show the text OneHome read'} variant="ghost" size="sm" onPress={() => setShowText((v) => !v)} />
      {showText ? (
        <Card>
          <Text variant="caption" tone="textSecondary" selectable>{text}</Text>
        </Card>
      ) : null}
      <Button label="Start again" variant="ghost" size="sm" icon="refresh" onPress={() => { run.current += 1; setThinking(false); setResult(null); setPasted(''); setStage('start'); }} />
      {privacy}
    </Screen>
  );
}
