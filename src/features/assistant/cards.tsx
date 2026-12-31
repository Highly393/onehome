import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Chip, ChipRow, DateTimeField, Icon, SwitchRow, Text, TextField, type IconName } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { categoryMeta, useEventMutations } from '@/features/calendar/api';
import { useReminderMutations } from '@/features/home/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { MemberPicker } from '@/features/household/member-picker';
import { can } from '@/features/household/permissions';
import { useLibraryMutations } from '@/features/library/api';
import { useFoodRules, useMealMutations, useMealPlan } from '@/features/meals/api';
import { planWeek, type PlanEntry } from '@/features/meals/planner';
import { RECIPES_BY_ID, type Slot } from '@/features/meals/recipes';
import { ensurePermission } from '@/features/reminders/local-notifications';
import { useTaskMutations } from '@/features/tasks/api';
import { addDays, dayKey, isSameDay, startOfWeek } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import type { EventCategory, Recurrence, Reminder, ShoppingItem, Task, TaskPriority } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

import { dayPhrase, type AnswerLine } from './answer';
import { addItemsToList, removeItems, setItemsDone, type LoadedEvent } from './data';
import { eventInput, movedEventInput, movedTimes, reminderInput, shiftedTimes, taskInput } from './save';
import type { AssistantList, Intent, SwitchType } from './understand';
import { shortDate, shortTime, type When } from './when';

/**
 * Confirmation cards. Nothing OneHome AI understands is saved until the person
 * has seen every field (and anything it had to guess) and tapped the button.
 */

export interface Done {
  text: string;
  link?: AnswerLine['link'];
  /** Reverses what was saved ("Undo" under the result, or saying "undo"). */
  undo?: () => Promise<unknown>;
  /** What to say next, sent as if typed: "Remind me an hour before". */
  followUps?: { label: string; text: string }[];
}
interface CardProps<T> {
  intent: T;
  now: Date;
  onDone: (d: Done) => void;
  onDismiss: () => void;
  /** Re-reads the request as another kind of card, when OneHome AI picked the wrong one. */
  onSwitch?: (type: SwitchType) => void;
}

const SWITCHES: { type: SwitchType; label: string; icon: IconName }[] = [
  { type: 'event', label: 'Event', icon: 'calendar-outline' },
  { type: 'task', label: 'Task', icon: 'checkmark-circle-outline' },
  { type: 'reminder', label: 'Reminder', icon: 'alarm-outline' },
  { type: 'list', label: 'Shopping', icon: 'cart-outline' },
  { type: 'note', label: 'Note', icon: 'bookmark-outline' },
];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A request OneHome AI reads back exactly: "on 8 December at 3 pm" (with the year when it isn't this year). */
export function sayWhen(d: Date, now: Date): string {
  return `on ${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`} at ${shortTime(d)}`;
}

/** "Remind me an hour before" (or the evening before, for an all-day event), if that time is still to come. */
export function reminderFollowUp(title: string, start: Date, allDay: boolean, now: Date): Done['followUps'] {
  const at = allDay ? new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1, 18, 0) : new Date(start.getTime() - 60 * 60_000);
  if (at <= now) return undefined;
  return [{ label: allDay ? 'Remind me the evening before' : 'Remind me an hour before', text: `Remind me about ${title} ${sayWhen(at, now)}` }];
}

const REPEATS: { value: Recurrence; label: string }[] = [
  { value: 'none', label: 'Once' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

const nextHour = (now: Date) => {
  const d = new Date(now);
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return d;
};

export function Checks({ notes, errors }: { notes: string[]; errors: string[] }) {
  const { colors, radius } = useTheme();
  if (!notes.length && !errors.length) return null;
  return (
    <View style={{ gap: 6 }}>
      {errors.map((e) => (
        <View key={e} style={[styles.check, { backgroundColor: colors.dangerSoft, borderRadius: radius.sm }]} accessibilityRole="alert">
          <Icon name="alert-circle" size={16} color={colors.danger} />
          <Text variant="caption" style={{ flex: 1, color: colors.danger }}>{e}</Text>
        </View>
      ))}
      {notes.map((n) => (
        <View key={n} style={[styles.check, { backgroundColor: colors.warningSoft, borderRadius: radius.sm }]}>
          <Icon name="information-circle" size={16} color={colors.warning} />
          <Text variant="caption" style={{ flex: 1 }}>{n}</Text>
        </View>
      ))}
    </View>
  );
}

function Shell({
  icon,
  title,
  children,
  notes = [],
  errors = [],
  saveLabel,
  onSave,
  onDismiss,
  saving,
  canSave = true,
  destructive,
  blocked,
  kind,
  onSwitch,
}: {
  icon: IconName;
  title: string;
  children?: ReactNode;
  notes?: string[];
  errors?: string[];
  saveLabel: string;
  onSave: () => void;
  onDismiss: () => void;
  saving: boolean;
  canSave?: boolean;
  destructive?: boolean;
  /** Why this person can't do this (their role), shown instead of the buttons. */
  blocked?: string | null;
  /** This card's kind, and how to switch to another, when the request could be read another way. */
  kind?: SwitchType;
  onSwitch?: (type: SwitchType) => void;
}) {
  const { colors } = useTheme();
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name={icon} size={18} color={colors.primary} />
        <Text variant="bodyStrong" style={{ flex: 1 }}>{title}</Text>
      </View>
      <Checks notes={notes} errors={errors} />
      {children}
      {kind && onSwitch ? (
        <View style={{ gap: 6 }}>
          <Text variant="caption" tone="textSecondary">Not right? Make it a…</Text>
          <ChipRow>
            {SWITCHES.filter((x) => x.type !== kind).map((x) => (
              <Chip key={x.type} label={x.label} icon={x.icon} onPress={() => onSwitch(x.type)} />
            ))}
          </ChipRow>
        </View>
      ) : null}
      {blocked ? (
        <Text variant="caption" tone="textSecondary">{blocked}</Text>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Not now" variant="ghost" size="sm" onPress={onDismiss} style={{ flex: 1 }} testID="assistant-dismiss" />
          <Button
            label={saveLabel}
            variant={destructive ? 'danger' : 'primary'}
            size="sm"
            onPress={onSave}
            loading={saving}
            disabled={!canSave || errors.length > 0}
            style={{ flex: 2 }}
            testID="assistant-save"
          />
        </View>
      )}
    </Card>
  );
}

function errorText(e: unknown) {
  return toUserMessage(e);
}

// ---------------------------------------------------------------------------

export function EventCard({ intent, now, onDone, onDismiss, onSwitch }: CardProps<Extract<Intent, { type: 'event' }>>) {
  const household = useCurrentHousehold();
  const { create, remove } = useEventMutations(household.id);
  const d = intent.draft;
  const [title, setTitle] = useState(d.title);
  const [start, setStart] = useState<Date | null>(d.start);
  const [end, setEnd] = useState<Date | null>(d.end);
  const [allDay, setAllDay] = useState(d.allDay);
  const [recurrence, setRecurrence] = useState<Recurrence>(d.recurrence);
  const [until] = useState<Date | null>(d.until);
  const [category, setCategory] = useState<EventCategory>(d.category);
  const [location, setLocation] = useState(d.location ?? '');
  const [memberIds, setMemberIds] = useState(d.memberIds);
  // Problems with the spoken date clear once the person picks the date themselves.
  const [dateErrors, setDateErrors] = useState(intent.errors.filter((e) => !/call it/.test(e)));
  const [error, setError] = useState<string | null>(null);

  const pickStart = (s: Date) => {
    const length = start && end ? end.getTime() - start.getTime() : 60 * 60_000;
    setStart(s);
    setEnd(new Date(s.getTime() + Math.max(length, 0)));
    setDateErrors([]);
  };

  const save = () => {
    const r = eventInput({ title, start, end, allDay, recurrence, until, category, location, memberIds });
    if (!r.ok) return setError(r.error);
    setError(null);
    create.mutate(r.input, {
      onSuccess: (id) => {
        haptics.success();
        const s = new Date(r.input.starts_at);
        const e = new Date(r.input.ends_at);
        const span = r.input.all_day && !isSameDay(s, e) ? ` to ${shortDate(e, now)}` : '';
        onDone({
          text: `Added “${r.input.title}” to the calendar, ${dayPhrase(s, now)}${span}${r.input.all_day ? '' : ` at ${shortTime(s)}`}${r.input.recurrence !== 'none' ? `, repeating ${r.input.recurrence === 'daily' ? 'every day' : r.input.recurrence.replace('ly', '').replace(/^/, 'every ')}` : ''}.`,
          link: { kind: 'event', id },
          undo: () => remove.mutateAsync(id),
          followUps: r.input.recurrence === 'none' ? reminderFollowUp(r.input.title, s, r.input.all_day, now) : undefined,
        });
      },
      onError: (e) => setError(errorText(e)),
    });
  };

  return (
    <Shell
      icon="calendar"
      title="Add to the calendar"
      notes={intent.notes}
      errors={[...dateErrors, ...(error ? [error] : [])]}
      saveLabel="Add event"
      onSave={save}
      onDismiss={onDismiss}
      saving={create.isPending}
      canSave={!!title.trim() && !!start}
      kind="event"
      onSwitch={onSwitch}
      blocked={can.createEvent(household.role) ? null : 'Your role in this household can’t add events. Ask a parent to add it.'}>
      <TextField label="Title" value={title} onChangeText={setTitle} maxLength={120} testID="assistant-title" />
      {start ? (
        <>
          <DateTimeField label="Starts" value={start} onChange={pickStart} mode={allDay ? 'date' : 'datetime'} />
          {end && (!allDay || !isSameDay(start, end)) ? (
            <DateTimeField label={allDay ? 'Last day' : 'Ends'} value={end} onChange={(e) => { setEnd(e); setDateErrors([]); }} mode={allDay ? 'date' : 'datetime'} minimumDate={start} />
          ) : null}
          <SwitchRow title="All day" value={allDay} onChange={setAllDay} />
        </>
      ) : (
        <Button label="Pick a date" variant="secondary" icon="calendar-outline" onPress={() => pickStart(nextHour(now))} />
      )}
      <ChipRow>
        {REPEATS.map((r) => (
          <Chip key={r.value} label={r.label} selected={recurrence === r.value} onPress={() => setRecurrence(r.value)} />
        ))}
      </ChipRow>
      {recurrence !== 'none' && until ? <Text variant="caption" tone="textSecondary">Repeats until {shortDate(until, now)}</Text> : null}
      <ChipRow>
        {(Object.keys(categoryMeta) as EventCategory[]).map((c) => (
          <Chip key={c} label={categoryMeta[c].label} icon={categoryMeta[c].icon} color={categoryMeta[c].color} selected={category === c} onPress={() => setCategory(c)} />
        ))}
      </ChipRow>
      <TextField label="Where" placeholder="Optional" value={location} onChangeText={setLocation} maxLength={200} />
      <MemberPicker label="Who's going" value={memberIds} onChange={setMemberIds} multiple />
    </Shell>
  );
}

const PRIORITIES: { value: TaskPriority; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
];

export function TaskCard({ intent, now, onDone, onDismiss, onSwitch }: CardProps<Extract<Intent, { type: 'task' }>>) {
  const household = useCurrentHousehold();
  const userId = useUserId();
  const { create, remove } = useTaskMutations(household.id);
  const d = intent.draft;
  const mayAssign = can.assignOthers(household.role);
  const [title, setTitle] = useState(d.title);
  const [assignee, setAssignee] = useState<string[]>(() => (mayAssign ? (d.assigneeId ? [d.assigneeId] : []) : [userId]));
  const [due, setDue] = useState<Date | null>(d.dueAt);
  const [priority, setPriority] = useState<TaskPriority>(d.priority);
  const [recurrence, setRecurrence] = useState<Recurrence>(d.recurrence);
  const [dateErrors, setDateErrors] = useState(intent.errors.filter((e) => !/What is the task/.test(e)));
  const [error, setError] = useState<string | null>(null);
  const notes = !mayAssign && d.assigneeId && d.assigneeId !== userId ? [...intent.notes, 'Your role can only add tasks for yourself, so this one is yours.'] : intent.notes;

  const save = () => {
    const r = taskInput({ title, dueAt: due, assigneeId: assignee[0] ?? null, priority, recurrence });
    if (!r.ok) return setError(r.error);
    setError(null);
    create.mutate(r.input, {
      onSuccess: (id) => {
        haptics.success();
        const who = r.input.assignee_id && r.input.assignee_id !== userId ? household.membersById.get(r.input.assignee_id)?.profile?.display_name?.split(/\s+/)[0] : null;
        onDone({
          text: `Added the task “${r.input.title}”${who ? ` for ${who}` : ''}${due ? `, due ${dayPhrase(due, now)}` : ''}${r.input.recurrence !== 'none' ? `, repeating ${r.input.recurrence}` : ''}.`,
          link: { kind: 'task', id },
          undo: () => remove.mutateAsync(id),
        });
      },
      onError: (e) => setError(errorText(e)),
    });
  };

  return (
    <Shell
      icon="checkmark-circle"
      title="Add a task"
      notes={notes}
      errors={[...dateErrors, ...(error ? [error] : [])]}
      saveLabel="Add task"
      onSave={save}
      onDismiss={onDismiss}
      saving={create.isPending}
      canSave={!!title.trim()}
      kind="task"
      onSwitch={onSwitch}
      blocked={can.createTask(household.role) ? null : 'Your role in this household can’t add tasks. Ask a parent to add it.'}>
      <TextField label="Task" value={title} onChangeText={setTitle} maxLength={120} testID="assistant-title" />
      <MemberPicker label="For" value={assignee} onChange={setAssignee} allowed={mayAssign ? undefined : [userId]} />
      {due ? (
        <>
          <DateTimeField label="Due" value={due} onChange={(v) => { setDue(v); setDateErrors([]); }} />
          <Button label="No due date" variant="ghost" size="sm" onPress={() => { setDue(null); setDateErrors([]); }} />
          <ChipRow>
            {REPEATS.map((r) => (
              <Chip key={r.value} label={r.label} selected={recurrence === r.value} onPress={() => setRecurrence(r.value)} />
            ))}
          </ChipRow>
        </>
      ) : (
        <Button label="Add a due date" variant="secondary" size="sm" icon="calendar-outline" onPress={() => setDue(nextHour(now))} />
      )}
      <ChipRow>
        {PRIORITIES.map((p) => (
          <Chip key={p.value} label={p.label} selected={priority === p.value} onPress={() => setPriority(p.value)} />
        ))}
      </ChipRow>
    </Shell>
  );
}

export function ReminderCard({ intent, now, onDone, onDismiss, onSwitch }: CardProps<Extract<Intent, { type: 'reminder' }>>) {
  const household = useCurrentHousehold();
  const { create, remove } = useReminderMutations(household.id);
  const d = intent.draft;
  const [title, setTitle] = useState(d.title);
  const [at, setAt] = useState<Date | null>(d.at && d.at > now ? d.at : null);
  const [scope, setScope] = useState(d.scope === 'household' && can.householdReminder(household.role) ? 'household' : 'personal');
  const [dateErrors, setDateErrors] = useState(intent.errors.filter((e) => !/remind you about/.test(e)));
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const r = reminderInput({ title, at, scope: scope as 'personal' | 'household' }, new Date());
    if (!r.ok) return setError(r.error);
    setError(null);
    await ensurePermission().catch(() => false);
    create.mutate(r.input, {
      onSuccess: (row) => {
        haptics.success();
        const when = new Date(r.input.remind_at);
        onDone({ text: `I'll remind ${scope === 'household' ? 'everyone' : 'you'} about “${r.input.title}” ${dayPhrase(when, now)} at ${shortTime(when)}.`, link: { kind: 'reminders' }, undo: () => remove.mutateAsync(row.id) });
      },
      onError: (e) => setError(errorText(e)),
    });
  };

  return (
    <Shell icon="alarm" title="Set a reminder" notes={intent.notes} errors={[...dateErrors, ...(error ? [error] : [])]} saveLabel="Set reminder" onSave={save} onDismiss={onDismiss} saving={create.isPending} canSave={!!title.trim() && !!at} kind="reminder" onSwitch={onSwitch}>
      <TextField label="Remind me to…" value={title} onChangeText={setTitle} maxLength={120} testID="assistant-title" />
      {at ? (
        <DateTimeField label="When" value={at} onChange={(v) => { setAt(v); setDateErrors([]); }} minimumDate={now} />
      ) : (
        <Button label="Pick a time" variant="secondary" icon="time-outline" onPress={() => { setAt(nextHour(now)); setDateErrors([]); }} />
      )}
      {can.householdReminder(household.role) ? (
        <ChipRow>
          <Chip label="Only me" icon="lock-closed-outline" selected={scope === 'personal'} onPress={() => setScope('personal')} />
          <Chip label="Whole household" icon="people-outline" selected={scope === 'household'} onPress={() => setScope('household')} />
        </ChipRow>
      ) : null}
    </Shell>
  );
}

export function ListCard({ intent, lists, onDone, onDismiss, onSwitch }: CardProps<Extract<Intent, { type: 'list' }>> & { lists: AssistantList[] }) {
  const household = useCurrentHousehold();
  const qc = useQueryClient();
  const { colors, radius } = useTheme();
  const d = intent.draft;
  const [items, setItems] = useState(d.items);
  const [target, setTarget] = useState<{ listId: string | null; listName: string }>({ listId: d.listId, listName: d.listName });
  const [adding, setAdding] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allowNew = can.createList(household.role);

  const save = async () => {
    if (!items.length) return setError('Add at least one item.');
    if (!target.listId && !allowNew) return setError('Pick a list.');
    setSaving(true);
    setError(null);
    try {
      const { listId, itemIds } = await addItemsToList(household.id, target, items);
      const refresh = () => {
        qc.invalidateQueries({ queryKey: ['items'] });
        qc.invalidateQueries({ queryKey: ['lists'] });
        qc.invalidateQueries({ queryKey: ['dashboard'] });
      };
      refresh();
      haptics.success();
      onDone({
        text: `Added ${items.length === 1 ? items[0]!.name.toLowerCase() : `${items.length} items`} to ${target.listName}.`,
        link: { kind: 'list', id: listId },
        undo: () => removeItems(itemIds).then(refresh),
        followUps: [{ label: `What's on ${target.listName}?`, text: `What's on the ${target.listName} list?` }],
      });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Shell icon="cart" title={`Add to ${target.listName}`} notes={intent.notes} errors={[...intent.errors.filter(() => !items.length), ...(error ? [error] : [])]} saveLabel={`Add ${items.length || ''} to list`.replace('  ', ' ')} onSave={save} onDismiss={onDismiss} saving={saving} canSave={items.length > 0} kind="list" onSwitch={onSwitch}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {items.map((it, i) => (
          <View key={`${it.name}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 12, paddingRight: 6, paddingVertical: 6, backgroundColor: colors.surfaceAlt, borderRadius: radius.pill }}>
            <Text>{it.quantity ? `${it.quantity} ` : ''}{it.name}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${it.name}`} hitSlop={8} onPress={() => setItems(items.filter((_, j) => j !== i))}>
              <Icon name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          </View>
        ))}
      </View>
      <TextInput
        value={adding}
        onChangeText={setAdding}
        placeholder="Add another item"
        placeholderTextColor={colors.textMuted}
        returnKeyType="done"
        onSubmitEditing={() => {
          const v = adding.trim();
          if (v) setItems([...items, { name: v.slice(0, 120), quantity: null }]);
          setAdding('');
        }}
        style={{ color: colors.text, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, paddingVertical: 8 }}
      />
      <ChipRow>
        {lists.map((l) => (
          <Chip key={l.id} label={l.name} selected={target.listId === l.id} onPress={() => setTarget({ listId: l.id, listName: l.name })} />
        ))}
        {!d.listId && allowNew ? <Chip label={`New: ${d.listName}`} icon="add" selected={target.listId === null} onPress={() => setTarget({ listId: null, listName: d.listName })} /> : null}
      </ChipRow>
    </Shell>
  );
}

export function NoteCard({ intent, onDone, onDismiss, onSwitch }: CardProps<Extract<Intent, { type: 'note' }>>) {
  const household = useCurrentHousehold();
  const { create, remove } = useLibraryMutations(household.id);
  const [title, setTitle] = useState(intent.draft.title);
  const [body, setBody] = useState(intent.draft.body);
  const [adultsOnly, setAdultsOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const t = title.trim();
    if (!t) return setError('Add a title.');
    setError(null);
    create.mutate(
      { kind: 'note', title: t.slice(0, 120), body: body.trim() || null, url: null, adults_only: adultsOnly },
      {
        onSuccess: (id) => {
          haptics.success();
          onDone({ text: `Saved “${t}” in the family library. Ask me about it any time.`, link: { kind: 'library', id }, undo: () => remove.mutateAsync(id) });
        },
        onError: (e) => setError(errorText(e)),
      },
    );
  };

  return (
    <Shell icon="bookmark" title="Remember this" notes={['Saved as an encrypted note in Library, so the family can see it.']} errors={[...intent.errors.filter(() => !title.trim()), ...(error ? [error] : [])]} saveLabel="Save note" onSave={save} onDismiss={onDismiss} saving={create.isPending} canSave={!!title.trim()} kind="note" onSwitch={onSwitch} blocked={can.addLibraryItem(household.role) ? null : 'Your role in this household can’t add to the library.'}>
      <TextField label="Title" value={title} onChangeText={setTitle} maxLength={120} testID="assistant-title" />
      <TextField label="Note" value={body} onChangeText={setBody} multiline maxLength={5000} />
      {can.seeAdultsOnly(household.role) ? <SwitchRow title="Adults only" subtitle="Hidden from teens, children and helpers" value={adultsOnly} onChange={setAdultsOnly} /> : null}
    </Shell>
  );
}

export function MealsCard({ intent, now, onDone, onDismiss }: CardProps<Extract<Intent, { type: 'meals' }>>) {
  const household = useCurrentHousehold();
  const start = useMemo(() => addDays(startOfWeek(now), intent.week === 'next' ? 7 : 0), [now, intent.week]);
  const keys = useMemo(() => Array.from({ length: 7 }, (_, i) => dayKey(addDays(start, i))), [start]);
  const rules = useFoodRules(household.id);
  const plan = useMealPlan(household.id, keys[0]!, keys[6]!);
  const { saveMany } = useMealMutations(household.id);
  const [spin, setSpin] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const entries: PlanEntry[] = useMemo(() => {
    if (!rules.data || !plan.data) return [];
    const existing = plan.data.map((r) => ({ day: r.day, slot: r.slot as Slot, recipeId: r.recipe_id, locked: r.locked }));
    return planWeek(keys, rules.data, existing, `assistant-${keys[0]}-${household.id}-${spin}`).filter((e) => !e.locked);
  }, [rules.data, plan.data, keys, household.id, spin]);

  const save = () => {
    setError(null);
    saveMany.mutate(
      { entries, servings: Math.max(household.members.length, 1) },
      {
        onSuccess: () => {
          haptics.success();
          onDone({ text: `Planned ${entries.length} meals for ${intent.week === 'next' ? 'next week' : 'this week'}. Open Meals to swap any or send the ingredients to your shopping list.`, link: { kind: 'meals' } });
        },
        onError: (e) => setError(errorText(e)),
      },
    );
  };

  const dinners = entries.filter((e) => e.slot === 'dinner');
  const loading = rules.isPending || plan.isPending;
  return (
    <Shell
      icon="restaurant"
      title={`Meal plan for ${intent.week === 'next' ? 'next week' : 'this week'}`}
      notes={[`Picked from OneHome's recipes to fit everyone's food profiles${plan.data?.some((r) => r.locked) ? '. Locked meals stay as they are' : ''}. Saving replaces unlocked meals that week.`]}
      errors={error ? [error] : rules.error || plan.error ? [errorText(rules.error ?? plan.error)] : []}
      saveLabel="Save plan"
      onSave={save}
      onDismiss={onDismiss}
      saving={saveMany.isPending}
      canSave={!loading && entries.length > 0}
      blocked={can.planMeals(household.role) ? null : 'Your role in this household can’t change the meal plan.'}>
      {loading ? <Text tone="textSecondary">Reading the family’s food needs…</Text> : null}
      {dinners.map((e) => (
        <View key={e.day} style={{ flexDirection: 'row', gap: 10 }}>
          <Text variant="caption" tone="textSecondary" style={{ width: 70 }}>{shortDate(new Date(`${e.day}T12:00:00`), now).slice(0, 10)}</Text>
          <Text variant="caption" style={{ flex: 1 }}>{RECIPES_BY_ID.get(e.recipeId)?.name ?? 'Meal'} <Text variant="caption" tone="textMuted">· dinner</Text></Text>
        </View>
      ))}
      {entries.length > dinners.length ? <Text variant="caption" tone="textMuted">Plus {entries.length - dinners.length} breakfasts and lunches.</Text> : null}
      {!loading ? <Button label="Other ideas" variant="ghost" size="sm" icon="shuffle" onPress={() => setSpin((s) => s + 1)} /> : null}
    </Shell>
  );
}

function Choice<T extends { id: string }>({ items, value, onChange, label }: { items: T[]; value: string; onChange: (id: string) => void; label: (t: T) => string }) {
  if (items.length < 2) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text variant="caption" tone="textSecondary">I found {items.length}. Which one?</Text>
      {items.map((i) => (
        <Chip key={i.id} label={label(i)} selected={value === i.id} onPress={() => onChange(i.id)} />
      ))}
    </View>
  );
}

const eventLabel = (e: LoadedEvent, now: Date) => `${e.title} · ${shortDate(new Date(e.starts_at), now)}${e.all_day ? '' : ` ${shortTime(new Date(e.starts_at))}`}`;

export function MoveCard({ intent, candidates, now, onDone, onDismiss }: CardProps<Extract<Intent, { type: 'move' }>> & { candidates: LoadedEvent[] }) {
  const household = useCurrentHousehold();
  const { update } = useEventMutations(household.id);
  const [id, setId] = useState(candidates[0]?.id ?? '');
  const chosen = candidates.find((c) => c.id === id) ?? null;
  const planned = chosen ? (intent.shiftMin ? shiftedTimes(chosen.raw, intent.shiftMin) : movedTimes(chosen.raw, intent.when as When)) : null;
  const [start, setStart] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const times = planned?.ok ? (start ? { ...planned.input, start, end: new Date(start.getTime() + (planned.input.end.getTime() - planned.input.start.getTime())) } : planned.input) : null;

  const save = () => {
    if (!chosen || !times) return;
    setError(null);
    update.mutate(
      { id: chosen.id, existingMemberIds: chosen.memberIds, input: movedEventInput(chosen.raw, times) },
      {
        onSuccess: () => {
          haptics.success();
          const before = { start: new Date(chosen.starts_at), end: new Date(chosen.ends_at), allDay: chosen.all_day };
          onDone({
            text: `Moved “${chosen.title}”. It is now ${dayPhrase(times.start, now)}${times.allDay ? '' : ` at ${shortTime(times.start)}`}.`,
            link: { kind: 'event', id: chosen.id },
            undo: () => update.mutateAsync({ id: chosen.id, existingMemberIds: chosen.memberIds, input: movedEventInput(chosen.raw, before) }),
          });
        },
        onError: (e) => setError(errorText(e)),
      },
    );
  };

  const errors = [...intent.errors, ...(planned && !planned.ok ? [planned.error] : []), ...(error ? [error] : [])];
  return (
    <Shell icon="swap-horizontal" title="Move an event" notes={intent.notes} errors={start ? errors.filter((e) => !intent.errors.includes(e)) : errors} saveLabel="Move event" onSave={save} onDismiss={onDismiss} saving={update.isPending} canSave={!!times}>
      <Choice items={candidates} value={id} onChange={(v) => { setId(v); setStart(null); }} label={(e) => eventLabel(e, now)} />
      {chosen ? <Text tone="textSecondary">From {eventLabel(chosen, now).split(' · ')[1]}</Text> : null}
      {times ? <DateTimeField label="To" value={times.start} onChange={setStart} mode={times.allDay ? 'date' : 'datetime'} /> : null}
    </Shell>
  );
}

export function CancelCard({ intent, candidates, now, onDone, onDismiss }: CardProps<Extract<Intent, { type: 'cancel' }>> & { candidates: LoadedEvent[] }) {
  const household = useCurrentHousehold();
  const { remove, create } = useEventMutations(household.id);
  const [id, setId] = useState(candidates[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const chosen = candidates.find((c) => c.id === id) ?? null;
  const repeats = chosen && chosen.recurrence !== 'none';

  const save = () => {
    if (!chosen || repeats) return;
    remove.mutate(chosen.id, {
      onSuccess: () => {
        haptics.success();
        const copy = movedEventInput(chosen.raw, { start: new Date(chosen.starts_at), end: new Date(chosen.ends_at), allDay: chosen.all_day });
        onDone({ text: `Cancelled “${chosen.title}” on ${shortDate(new Date(chosen.starts_at), now)}.`, undo: () => create.mutateAsync(copy) });
      },
      onError: (e) => setError(errorText(e)),
    });
  };

  return (
    <Shell
      icon="trash"
      title="Cancel an event"
      notes={[]}
      errors={[...intent.errors, ...(repeats ? ['This event repeats, so cancelling it here would delete every repeat. Open it to change it.'] : []), ...(error ? [error] : [])]}
      saveLabel="Delete event"
      destructive
      onSave={save}
      onDismiss={onDismiss}
      saving={remove.isPending}
      canSave={!!chosen && !repeats}>
      <Choice items={candidates} value={id} onChange={setId} label={(e) => eventLabel(e, now)} />
      {chosen ? <Text>{eventLabel(chosen, now)}</Text> : null}
      <Text variant="caption" tone="textMuted">This removes it from everyone’s calendar.</Text>
    </Shell>
  );
}

export function CompleteCard({ intent, candidates, now, onDone, onDismiss }: CardProps<Extract<Intent, { type: 'complete' }>> & { candidates: Task[] }) {
  const household = useCurrentHousehold();
  const { toggle } = useTaskMutations(household.id);
  const [id, setId] = useState(candidates[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const chosen = candidates.find((c) => c.id === id) ?? null;
  const save = () => {
    if (!chosen) return;
    toggle.mutate(
      { id: chosen.id, status: 'open' },
      {
        onSuccess: () => {
          haptics.success();
          onDone({ text: `Marked “${chosen.title}” as done. Nice work!`, link: { kind: 'task', id: chosen.id }, undo: () => toggle.mutateAsync({ id: chosen.id, status: 'done' }) });
        },
        onError: (e) => setError(errorText(e)),
      },
    );
  };
  return (
    <Shell icon="checkmark-done" title="Mark a task done" errors={[...intent.errors, ...(error ? [error] : [])]} saveLabel="Mark done" onSave={save} onDismiss={onDismiss} saving={toggle.isPending} canSave={!!chosen}>
      <Choice items={candidates} value={id} onChange={setId} label={(t) => `${t.title}${t.due_at ? ` · due ${shortDate(new Date(t.due_at), now)}` : ''}`} />
      {chosen && candidates.length === 1 ? <Text>{chosen.title}</Text> : null}
    </Shell>
  );
}

export function TickOffCard({ intent, candidates, missing, onDone, onDismiss }: CardProps<Extract<Intent, { type: 'tickOff' }>> & { candidates: ShoppingItem[]; missing: string[] }) {
  const qc = useQueryClient();
  const [picked, setPicked] = useState<string[]>(() => candidates.map((c) => c.id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['items'] });
    qc.invalidateQueries({ queryKey: ['lists'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  const save = async () => {
    const ids = [...picked];
    setSaving(true);
    setError(null);
    try {
      await setItemsDone(ids, true);
      refresh();
      haptics.success();
      const names = candidates.filter((c) => ids.includes(c.id)).map((c) => c.name.toLowerCase());
      onDone({
        text: `Ticked off ${names.length === 1 ? names[0] : `${names.length} items`} on ${intent.listName}.`,
        link: intent.listId ? { kind: 'list', id: intent.listId } : undefined,
        undo: () => setItemsDone(ids, false).then(refresh),
      });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };
  const notes = missing.length ? [`Not on ${intent.listName}: ${missing.join(', ')}.`] : [];
  return (
    <Shell icon="checkbox" title={`Tick off on ${intent.listName}`} notes={notes} errors={[...intent.errors, ...(error ? [error] : [])]} saveLabel={`Tick off ${picked.length}`} onSave={save} onDismiss={onDismiss} saving={saving} canSave={picked.length > 0}>
      <ChipRow>
        {candidates.map((c) => (
          <Chip
            key={c.id}
            label={`${c.quantity ? `${c.quantity} ` : ''}${c.name}`}
            icon={picked.includes(c.id) ? 'checkmark' : undefined}
            selected={picked.includes(c.id)}
            onPress={() => setPicked(picked.includes(c.id) ? picked.filter((x) => x !== c.id) : [...picked, c.id])}
          />
        ))}
      </ChipRow>
    </Shell>
  );
}

export function CancelReminderCard({ intent, candidates, now, onDone, onDismiss }: CardProps<Extract<Intent, { type: 'cancelReminder' }>> & { candidates: Reminder[] }) {
  const household = useCurrentHousehold();
  const { remove, create } = useReminderMutations(household.id);
  const [id, setId] = useState(candidates[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const chosen = candidates.find((c) => c.id === id) ?? null;
  const label = (r: Reminder) => `${r.title} · ${shortDate(new Date(r.remind_at), now)} ${shortTime(new Date(r.remind_at))}`;
  const save = () => {
    if (!chosen) return;
    remove.mutate(chosen.id, {
      onSuccess: () => {
        haptics.success();
        onDone({
          text: `Deleted the reminder “${chosen.title}”.`,
          link: { kind: 'reminders' },
          undo: () => create.mutateAsync({ title: chosen.title, notes: chosen.notes, remind_at: chosen.remind_at, scope: chosen.scope, event_id: chosen.event_id, task_id: chosen.task_id }),
        });
      },
      onError: (e) => setError(errorText(e)),
    });
  };
  return (
    <Shell icon="alarm" title="Delete a reminder" errors={[...intent.errors, ...(error ? [error] : [])]} saveLabel="Delete reminder" destructive onSave={save} onDismiss={onDismiss} saving={remove.isPending} canSave={!!chosen}>
      <Choice items={candidates} value={id} onChange={setId} label={label} />
      {chosen && candidates.length === 1 ? <Text>{label(chosen)}</Text> : null}
    </Shell>
  );
}

const styles = StyleSheet.create({
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingHorizontal: 10, paddingVertical: 7 },
});
