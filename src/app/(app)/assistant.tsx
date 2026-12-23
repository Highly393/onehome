import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chip, Icon, Text } from '@/components/ui';
import { HELP, startSuggestions, type Answer, type AnswerLine } from '@/features/assistant/answer';
import { CancelCard, CancelReminderCard, CompleteCard, EventCard, ListCard, MealsCard, MoveCard, NoteCard, ReminderCard, TaskCard, TickOffCard, type Done } from '@/features/assistant/cards';
import type { LoadedEvent } from '@/features/assistant/data';
import { rewordWithAppleAI } from '@/features/assistant/apple-ai';
import { findEvents, findItems, findReminders, findTasks, respond, type Env } from '@/features/assistant/respond';
import { understandAll, type Part } from '@/features/assistant/split';
import { understandAs, type Context, type Intent, type SwitchType } from '@/features/assistant/understand';
import { useVoice } from '@/features/assistant/voice';
import { localeDayFirst } from '@/features/assistant/when';
import { useUserId } from '@/features/auth/auth-provider';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { useLists } from '@/features/lists/api';
import { toUserMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import type { Reminder, ShoppingItem, Task } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

type Turn =
  | { id: number; role: 'user'; text: string }
  | { id: number; role: 'thinking' }
  | { id: number; role: 'answer'; answer: Answer }
  | {
      id: number;
      role: 'card';
      /** What the person said, so the card can be re-read as another kind. */
      text: string;
      intent: Intent;
      now: Date;
      events?: LoadedEvent[];
      tasks?: Task[];
      items?: ShoppingItem[];
      missing?: string[];
      reminders?: Reminder[];
      state: 'open' | 'done' | 'dismissed' | 'undone';
      done?: Done;
      undoing?: boolean;
      undoError?: string;
    };

type CardTurn = Extract<Turn, { role: 'card' }>;
const isSlow = (i: Intent) =>
  i.type === 'ask' || ((i.type === 'move' || i.type === 'cancel' || i.type === 'complete') && !!i.query) || i.type === 'cancelReminder' || (i.type === 'tickOff' && !!i.listId);

function openLink(link: AnswerLine['link']) {
  if (!link) return;
  switch (link.kind) {
    case 'event':
      if (link.id) router.push({ pathname: '/event/[id]', params: { id: link.id } });
      break;
    case 'task':
      if (link.id) router.push({ pathname: '/task/[id]', params: { id: link.id } });
      break;
    case 'library':
      if (link.id) router.push({ pathname: '/library/[id]', params: { id: link.id } });
      break;
    case 'list':
      if (link.id) router.push({ pathname: '/list/[id]', params: { id: link.id } });
      break;
    case 'reminders':
      router.push('/reminders');
      break;
    case 'meals':
      router.push('/meals');
      break;
  }
}

/** OneHome AI: type or say what you need; it reads it on the phone and shows a card to confirm before saving. */
export default function Assistant() {
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const lists = useLists(household.id);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const nextId = useRef(1);
  const scroll = useRef<ScrollViewInstance>(null);

  const members = useMemo(
    () => household.members.map((m) => ({ id: m.user_id, name: m.profile?.display_name?.trim() || 'Family member' })),
    [household.members],
  );
  const listRefs = useMemo(() => (lists.data ?? []).map((l) => ({ id: l.id, name: l.name, kind: l.kind })), [lists.data]);
  const dayFirst = useMemo(() => localeDayFirst(), []);
  const vocabulary = useMemo(() => [...members.map((m) => m.name.split(/\s+/)[0]!), ...listRefs.map((l) => l.name), 'OneHome'], [members, listRefs]);

  const push = (t: Turn) => setTurns((all) => [...all, t]);
  const replace = (id: number, t: Turn) => setTurns((all) => all.map((x) => (x.id === id ? t : x)));
  const update = (id: number, patch: Partial<CardTurn>) =>
    setTurns((all) => all.map((x) => (x.id === id && x.role === 'card' ? { ...x, ...patch } : x)));
  const turnsRef = useRef<Turn[]>([]);
  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  const undoTurn = useCallback(async (t: CardTurn) => {
    if (!t.done?.undo || t.undoing) return;
    update(t.id, { undoing: true, undoError: undefined });
    try {
      await t.done.undo();
      haptics.success();
      update(t.id, { state: 'undone', undoing: false });
    } catch (e) {
      update(t.id, { undoing: false, undoError: `Couldn't undo: ${toUserMessage(e)}` });
    }
  }, []);

  const handle = useCallback(
    async (raw: string) => {
      const text = raw.trim().slice(0, 500);
      if (!text) return;
      haptics.light();
      setDraft('');
      const now = new Date();
      const ctx: Context = { now, selfId: userId, members, lists: listRefs, dayFirst };
      const env: Env = { householdId: household.id, ctx };
      push({ id: nextId.current++, role: 'user', text });
      const say = (answer: Answer) => push({ id: nextId.current++, role: 'answer', answer });

      const show = async ({ text, intent }: Part) => {
        if (!isSlow(intent)) {
          if (intent.type === 'help') say(HELP);
          else if (intent.type === 'unclear') say({ text: intent.reason, lines: [], suggestions: intent.suggestions });
          else if (intent.type === 'chat') say({ text: intent.reply, lines: [], suggestions: intent.suggestions });
          else if (intent.type === 'undo') {
            const last = [...turnsRef.current].reverse().find((x): x is CardTurn => x.role === 'card' && x.state === 'done' && !!x.done?.undo);
            if (!last) say({ text: 'There is nothing to undo here yet.', lines: [] });
            else {
              say({ text: `Undoing: ${last.done!.text}`, lines: [] });
              void undoTurn(last);
            }
          } else if ((intent.type === 'move' || intent.type === 'cancel' || intent.type === 'complete') && !intent.query) {
            say({ text: intent.errors[0] ?? 'Which one do you mean?', lines: [] });
          } else if (intent.type === 'tickOff' && !intent.listId) {
            say({ text: intent.errors[0] ?? 'There is no list for that yet.', lines: [] });
          } else {
            push({ id: nextId.current++, role: 'card', text, intent, now, state: 'open' });
          }
          return;
        }

        const thinkingId = nextId.current++;
        push({ id: thinkingId, role: 'thinking' });
        try {
          if (intent.type === 'ask') {
            replace(thinkingId, { id: thinkingId, role: 'answer', answer: await respond(intent, text, env) });
          } else if (intent.type === 'complete') {
            const tasks = await findTasks(env, intent.query);
            replace(
              thinkingId,
              tasks.length
                ? { id: thinkingId, role: 'card', text, intent, now, tasks, state: 'open' }
                : { id: thinkingId, role: 'answer', answer: { text: `I couldn't find an open task like “${intent.query}”.`, lines: [], suggestions: ['What tasks do I have?'] } },
            );
          } else if (intent.type === 'move' || intent.type === 'cancel') {
            const events = await findEvents(env, intent.query, intent.type === 'cancel' ? intent.day : null);
            replace(
              thinkingId,
              events.length
                ? { id: thinkingId, role: 'card', text, intent, now, events, state: 'open' }
                : { id: thinkingId, role: 'answer', answer: { text: `I couldn't find “${intent.query}” in the calendar from today on.`, lines: [], suggestions: ["What's on this week?"] } },
            );
          } else if (intent.type === 'cancelReminder') {
            const reminders = await findReminders(env, intent.query);
            replace(
              thinkingId,
              reminders.length
                ? { id: thinkingId, role: 'card', text, intent, now, reminders, state: 'open' }
                : { id: thinkingId, role: 'answer', answer: { text: intent.query ? `I couldn't find an upcoming reminder about “${intent.query}”.` : 'You have no upcoming reminders.', lines: [], suggestions: ['Show my reminders'] } },
            );
          } else if (intent.type === 'tickOff' && intent.listId) {
            const { items, missing } = await findItems(env, intent.listId, intent.names);
            replace(
              thinkingId,
              items.length
                ? { id: thinkingId, role: 'card', text, intent, now, items, missing, state: 'open' }
                : { id: thinkingId, role: 'answer', answer: { text: `${intent.names.join(', ')} ${intent.names.length === 1 ? "isn't" : "aren't"} on ${intent.listName}.`, lines: [], suggestions: [`What's on the ${intent.listName} list?`] } },
            );
          }
        } catch (e) {
          replace(thinkingId, { id: thinkingId, role: 'answer', answer: { text: `Sorry, I couldn't check that: ${toUserMessage(e)}`, lines: [] } });
        }
      };

      let parts = understandAll(text, ctx);
      // Something the rules can't read: on iPhones with Apple Intelligence, reword it on the phone.
      if (parts.length === 1 && parts[0]!.intent.type === 'unclear') {
        const waitId = nextId.current++;
        push({ id: waitId, role: 'thinking' });
        parts = (await rewordWithAppleAI(text, ctx)) ?? parts;
        setTurns((all) => all.filter((t) => t.id !== waitId));
      }
      for (const part of parts) await show(part);
    },
    [userId, members, listRefs, dayFirst, household.id, undoTurn],
  );

  /** "Not right? Make it a task": the same words, read as another kind of card. */
  const switchTurn = (t: CardTurn, type: SwitchType) => {
    haptics.light();
    const ctx: Context = { now: new Date(), selfId: userId, members, lists: listRefs, dayFirst };
    update(t.id, { intent: understandAs(t.text, type, ctx), now: ctx.now });
  };

  const voice = useVoice({ onFinal: handle, contextualStrings: vocabulary });
  const listening = voice.state !== 'idle';

  const renderTurn = (t: Turn) => {
    switch (t.role) {
      case 'user':
        return (
          <View key={t.id} style={[styles.bubble, { alignSelf: 'flex-end', backgroundColor: colors.primary, borderRadius: radius.lg }]}>
            <Text style={{ color: colors.onPrimary }}>{t.text}</Text>
          </View>
        );
      case 'thinking':
        return (
          <View key={t.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }} accessibilityLabel="Checking">
            <ActivityIndicator color={colors.primary} />
            <Text tone="textSecondary">Checking…</Text>
          </View>
        );
      case 'answer':
        return <AnswerView key={t.id} answer={t.answer} onTry={handle} />;
      case 'card': {
        if (t.state === 'undone') {
          return (
            <View key={t.id} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <Icon name="arrow-undo" size={14} color={colors.textMuted} />
              <Text variant="caption" tone="textMuted">Undone. Nothing from that is saved now.</Text>
            </View>
          );
        }
        if (t.state === 'done' && t.done) {
          const done = t.done;
          return (
            <View key={t.id} style={{ gap: 8, maxWidth: '88%' }}>
              <View style={[styles.bubble, { maxWidth: '100%', backgroundColor: colors.surface, borderRadius: radius.lg, gap: 8 }]}>
                <Pressable onPress={() => openLink(done.link)} disabled={!done.link} accessibilityRole={done.link ? 'link' : undefined} style={{ flexDirection: 'row', gap: 8 }}>
                  <Icon name="checkmark-circle" size={18} color={colors.primary} />
                  <Text style={{ flex: 1 }}>{done.text}{done.link ? <Text tone="primary"> Open</Text> : null}</Text>
                </Pressable>
                {done.undo ? (
                  <Pressable onPress={() => undoTurn(t)} disabled={t.undoing} accessibilityRole="button" accessibilityLabel="Undo" hitSlop={8} testID="assistant-undo" style={{ flexDirection: 'row', gap: 4, alignItems: 'center', alignSelf: 'flex-start' }}>
                    {t.undoing ? <ActivityIndicator size="small" color={colors.textMuted} /> : <Icon name="arrow-undo" size={14} color={colors.textSecondary} />}
                    <Text variant="caption" tone="textSecondary">{t.undoing ? 'Undoing…' : 'Undo'}</Text>
                  </Pressable>
                ) : null}
                {t.undoError ? <Text variant="caption" style={{ color: colors.danger }}>{t.undoError}</Text> : null}
              </View>
              {done.followUps?.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {done.followUps.map((f) => (
                    <Chip key={f.label} label={f.label} icon="add" onPress={() => handle(f.text)} />
                  ))}
                </View>
              ) : null}
            </View>
          );
        }
        if (t.state === 'dismissed') {
          return (
            <Text key={t.id} variant="caption" tone="textMuted">
              Okay, nothing was saved.
            </Text>
          );
        }
        const props = { now: t.now, onDone: (done: Done) => update(t.id, { state: 'done', done }), onDismiss: () => update(t.id, { state: 'dismissed' }) };
        const sw = { onSwitch: (type: SwitchType) => switchTurn(t, type) };
        const i = t.intent;
        // A switched card is a new card: the key changes so its fields start fresh.
        const k = `${t.id}-${i.type}`;
        switch (i.type) {
          case 'event':
            return <EventCard key={k} intent={i} {...props} {...sw} />;
          case 'task':
            return <TaskCard key={k} intent={i} {...props} {...sw} />;
          case 'reminder':
            return <ReminderCard key={k} intent={i} {...props} {...sw} />;
          case 'list':
            return <ListCard key={k} intent={i} lists={listRefs} {...props} {...sw} />;
          case 'note':
            return <NoteCard key={k} intent={i} {...props} {...sw} />;
          case 'tickOff':
            return <TickOffCard key={k} intent={i} candidates={t.items ?? []} missing={t.missing ?? []} {...props} />;
          case 'cancelReminder':
            return <CancelReminderCard key={k} intent={i} candidates={t.reminders ?? []} {...props} />;
          case 'meals':
            return <MealsCard key={t.id} intent={i} {...props} />;
          case 'move':
            return <MoveCard key={t.id} intent={i} candidates={t.events ?? []} {...props} />;
          case 'cancel':
            return <CancelCard key={t.id} intent={i} candidates={t.events ?? []} {...props} />;
          case 'complete':
            return <CompleteCard key={t.id} intent={i} candidates={t.tasks ?? []} {...props} />;
          default:
            return null;
        }
      }
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
        {turns.length === 0 ? (
          <View style={{ gap: spacing.lg, paddingTop: spacing.lg }}>
            <View style={{ alignItems: 'center', gap: 8 }}>
              <Icon name="sparkles" size={36} color={colors.primary} />
              <Text variant="title" align="center">What can I do for you?</Text>
              <Text tone="textSecondary" align="center">
                Type or tap the mic. I can add events, tasks, reminders and shopping, remember things, plan meals and answer questions about your family’s plans.
              </Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
              {startSuggestions(new Date()).map((s) => (
                <Chip key={s} label={s} onPress={() => handle(s)} />
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingHorizontal: spacing.sm }}>
              <Icon name="lock-closed" size={14} color={colors.textMuted} />
              <Text variant="caption" tone="textMuted" style={{ flex: 1 }}>
                OneHome AI works on this phone. What you type or say is not sent to any AI company, and nothing is saved until you check it and tap the button.
              </Text>
            </View>
          </View>
        ) : (
          turns.map(renderTurn)
        )}
      </ScrollView>

      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: insets.bottom + spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: 6 }}>
        {voice.error ? (
          <Pressable onPress={voice.clearError} accessibilityRole="alert" style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
            <Icon name="mic-off" size={14} color={colors.danger} />
            <Text variant="caption" style={{ flex: 1, color: colors.danger }}>{voice.error}</Text>
          </Pressable>
        ) : null}
        {listening ? (
          <Text variant="caption" tone="textSecondary" numberOfLines={2} accessibilityLiveRegion="polite">
            {voice.partial ? `“${voice.partial}”` : 'Listening… speak now'}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Ask OneHome AI…"
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={500}
            onSubmitEditing={() => handle(draft)}
            submitBehavior="submit"
            returnKeyType="send"
            accessibilityLabel="Ask OneHome AI"
            testID="assistant-input"
            style={{ flex: 1, minHeight: 42, maxHeight: 120, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 11, borderRadius: 21, backgroundColor: colors.surface, color: colors.text, fontSize: 16 }}
          />
          {draft.trim() ? (
            <RoundButton icon="arrow-up" label="Send" onPress={() => handle(draft)} filled testID="assistant-send" />
          ) : (
            <RoundButton
              icon={listening ? 'stop' : 'mic'}
              label={listening ? 'Stop listening' : 'Speak a request'}
              onPress={() => (listening ? voice.stop() : voice.start())}
              filled={listening}
              testID="assistant-mic"
            />
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function RoundButton({ icon, label, onPress, filled, testID }: { icon: 'arrow-up' | 'mic' | 'stop'; label: string; onPress: () => void; filled?: boolean; testID?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={6}
      style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: filled ? colors.primary : colors.surface }}>
      <Icon name={icon} size={20} color={filled ? colors.onPrimary : colors.primary} />
    </Pressable>
  );
}

function AnswerView({ answer, onTry }: { answer: Answer; onTry: (text: string) => void }) {
  const { colors, radius } = useTheme();
  const isHelp = answer === HELP;
  return (
    <View style={[styles.bubble, { backgroundColor: colors.surface, borderRadius: radius.lg, gap: 8, maxWidth: '100%' }]}>
      <Text selectable>{answer.text}</Text>
      {answer.lines.map((l) => {
        const press = isHelp ? () => onTry(l.text) : l.link ? () => openLink(l.link) : undefined;
        return (
          <Pressable key={l.key} onPress={press} disabled={!press} accessibilityRole={press ? 'button' : undefined} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary, marginTop: 8 }} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{l.text}</Text>
              {l.detail ? <Text variant="caption" tone="textSecondary">{l.detail}</Text> : null}
            </View>
            {press ? <Icon name="chevron-forward" size={16} color={colors.textMuted} /> : null}
          </Pressable>
        );
      })}
      {answer.suggestions?.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 2 }}>
          {answer.suggestions.map((s) => (
            <Chip key={s} label={s} onPress={() => onTry(s)} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { paddingHorizontal: 14, paddingVertical: 10, maxWidth: '88%' },
});
