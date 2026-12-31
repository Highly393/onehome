import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Chip, ChipRow, DateTimeField, Icon, Text, type IconName } from '@/components/ui';
import { PrivateModal } from '@/components/ui/private-modal';
import { useEventMutations } from '@/features/calendar/api';
import { useLists } from '@/features/lists/api';
import { useTaskMutations } from '@/features/tasks/api';
import { keysReady, sealFields } from '@/lib/e2ee/keyring';
import { toUserMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { fonts } from '@/theme/fonts';
import { useTheme } from '@/theme/theme-provider';

import { dateIn, MAX_POLL_OPTIONS, type Poll, shoppingNames } from './extras';
import { useChatColors } from './theme';

/** A panel that slides up from the bottom. One of these holds every chat pop-over, swapping what is inside. */
export function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <PrivateModal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'flex-end' }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} onPress={onClose} accessibilityLabel="Close" />
        <View style={{ maxHeight: '88%', width: '100%', maxWidth: 640, alignSelf: 'center', backgroundColor: colors.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, borderCurve: 'continuous', paddingBottom: insets.bottom + spacing.md }}>
          <View style={{ alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.surfaceAlt, marginTop: 8, marginBottom: 6 }} />
          {children}
        </View>
      </KeyboardAvoidingView>
    </PrivateModal>
  );
}

export interface MenuAction {
  label: string;
  icon: IconName;
  destructive?: boolean;
  /** Set when the action swaps the sheet's contents, so the sheet stays open. */
  stays?: boolean;
  onPress: () => void;
}

const REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🙏'];

/** What a held message offers: quick reactions, then everything else. */
export function MessageActions({
  title,
  note,
  actions,
  reaction,
  onReact,
  onClose,
}: {
  title: string;
  note?: string;
  actions: MenuAction[];
  /** My reaction on this message now. Leave `onReact` out to hide the row. */
  reaction?: string;
  onReact?: (emoji: string | null) => void;
  onClose: () => void;
}) {
  const { colors, spacing } = useTheme();
  const chat = useChatColors();
  return (
    <ScrollView bounces={false}>
      {onReact ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.xl, paddingVertical: spacing.sm }}>
          {REACTIONS.map((emoji) => (
            <Pressable
              key={emoji}
              onPress={() => {
                onReact(reaction === emoji ? null : emoji);
                onClose();
              }}
              accessibilityRole="button"
              accessibilityLabel={`React ${emoji}`}
              accessibilityState={{ selected: reaction === emoji }}
              testID="chat-react"
              style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: reaction === emoji ? colors.primarySoft : chat.input, transform: [{ scale: pressed ? 1.2 : 1 }] })}>
              <Text style={{ fontSize: 24, lineHeight: 32 }}>{emoji}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={{ paddingHorizontal: spacing.xl, paddingVertical: spacing.sm, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={2}>{title}</Text>
        {note ? <Text variant="caption" tone="textSecondary">{note}</Text> : null}
      </View>
      {actions.map((a) => (
        <Pressable
          key={a.label}
          onPress={() => {
            if (!a.stays) onClose();
            a.onPress();
          }}
          accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minHeight: 50, paddingHorizontal: spacing.xl, backgroundColor: pressed ? colors.surfaceAlt : 'transparent' })}>
          <Icon name={a.icon} size={21} color={a.destructive ? colors.danger : colors.text} />
          <Text tone={a.destructive ? 'danger' : 'text'}>{a.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function Field({ value, onChangeText, label, testID, autoFocus }: { value: string; onChangeText: (t: string) => void; label: string; testID?: string; autoFocus?: boolean }) {
  const { colors } = useTheme();
  const chat = useChatColors();
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={label}
      placeholderTextColor={colors.textSecondary}
      accessibilityLabel={label}
      testID={testID}
      autoFocus={autoFocus}
      maxLength={120}
      style={{ minHeight: 48, borderRadius: 14, backgroundColor: chat.input, paddingHorizontal: 14, fontSize: 16, fontFamily: fonts.regular, color: colors.text }}
    />
  );
}

export function PollForm({ onSend }: { onSend: (poll: Poll) => void }) {
  const { spacing } = useTheme();
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const filled = options.map((o) => o.trim()).filter(Boolean);
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: spacing.xl, gap: spacing.sm }}>
      <Text variant="title" accessibilityRole="header">New poll</Text>
      <Field label="Ask a question" value={question} onChangeText={setQuestion} testID="poll-question" autoFocus />
      {options.map((o, i) => (
        <Field key={i} label={`Option ${i + 1}`} value={o} testID="poll-option" onChangeText={(t) => setOptions((all) => all.map((v, j) => (j === i ? t : v)))} />
      ))}
      {options.length < MAX_POLL_OPTIONS ? <Button label="Add an option" variant="ghost" icon="add" onPress={() => setOptions((all) => [...all, ''])} /> : null}
      <Button label="Send poll" testID="poll-send" disabled={!question.trim() || filled.length < 2} onPress={() => onSend({ question, options: filled })} />
    </ScrollView>
  );
}

export type MakeKind = 'task' | 'event' | 'shopping';
const MAKE: Record<MakeKind, { heading: string; save: string; done: string }> = {
  task: { heading: 'New task', save: 'Add task', done: 'Task added' },
  event: { heading: 'New event', save: 'Add to calendar', done: 'Added to the calendar' },
  shopping: { heading: 'Add to a shopping list', save: 'Add to list', done: 'Added to the list' },
};

/** Turns what someone wrote into a task, a calendar event or shopping items, checked before saving. */
export function MakeForm({ kind, text, householdId, userId, onDone }: { kind: MakeKind; text: string; householdId: string; userId: string; onDone: (message: string) => void }) {
  const { colors, spacing } = useTheme();
  const [found] = useState(() => dateIn(text));
  const [title, setTitle] = useState(() => (kind === 'shopping' ? shoppingNames(text).join(', ') : text.split('\n')[0]!.trim().slice(0, 120)));
  const [dated, setDated] = useState(kind === 'event' || !!found);
  const [at, setAt] = useState(() => {
    const d = found ? new Date(found.at) : new Date(Date.now() + 86_400_000);
    if (!found || found.allDay) d.setHours(9, 0, 0, 0);
    return d;
  });
  const [listId, setListId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lists = useLists(householdId);
  const tasks = useTaskMutations(householdId);
  const events = useEventMutations(householdId);
  const list = listId ?? lists.data?.[0]?.id;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await keysReady(householdId);
      if (kind === 'task') {
        await tasks.create.mutateAsync({ title: title.trim(), description: null, category: null, priority: 'normal', assignee_id: userId, due_at: dated ? at.toISOString() : null, recurrence: 'none', event_id: null });
      } else if (kind === 'event') {
        await events.create.mutateAsync({ title: title.trim(), description: null, location: null, category: 'general', starts_at: at.toISOString(), ends_at: new Date(at.getTime() + 3_600_000).toISOString(), all_day: false, recurrence: 'none', recurrence_until: null, memberIds: [userId] });
      } else {
        const rows = shoppingNames(title).map((name) => sealFields('shopping_items', { name, quantity: null, category: null, note: null, list_id: list!, household_id: householdId }));
        const { error: failed } = await supabase.from('shopping_items').insert(rows);
        if (failed) throw failed;
      }
      onDone(MAKE[kind].done);
    } catch (e) {
      setError(toUserMessage(e));
      setBusy(false);
    }
  };

  const noList = kind === 'shopping' && lists.data && !lists.data.length;
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: spacing.xl, gap: spacing.md }}>
      <Text variant="title" accessibilityRole="header">{MAKE[kind].heading}</Text>
      <Field label={kind === 'shopping' ? 'Items, separated by commas' : 'Title'} value={title} onChangeText={setTitle} testID="make-title" />
      {kind === 'task' ? (
        <ChipRow>
          <Chip label="No due date" selected={!dated} onPress={() => setDated(false)} />
          <Chip label="Due date" selected={dated} onPress={() => setDated(true)} />
        </ChipRow>
      ) : null}
      {kind !== 'shopping' && dated ? <DateTimeField label={kind === 'task' ? 'Due' : 'Starts'} value={at} onChange={setAt} /> : null}
      {kind === 'shopping' && lists.data?.length ? (
        <ChipRow>
          {lists.data.map((l) => (
            <Chip key={l.id} label={l.name} selected={l.id === list} onPress={() => setListId(l.id)} />
          ))}
        </ChipRow>
      ) : null}
      {noList ? <Text tone="textSecondary">You don’t have a shopping list yet. Make one first from the menu.</Text> : null}
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      <Button label={MAKE[kind].save} testID="make-save" loading={busy} disabled={!title.trim() || (kind === 'shopping' && !list)} onPress={save} />
    </ScrollView>
  );
}
