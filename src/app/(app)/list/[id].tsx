import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';

import { Avatar, Button, Card, Checkbox, EmptyState, Icon, QueryState, Screen, Text, TextField, useToast, type TextFieldHandle } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { parseQuickAdd } from '@/features/lists/quick-add';
import { groupItems, useItemMutations, useItems, useList, useListMutations } from '@/features/lists/api';
import type { ShoppingItem } from '@/lib/models';
import { EASE_OUT } from '@/theme/motion';
import { useTheme } from '@/theme/theme-provider';

const CATEGORIES = ['Produce', 'Dairy', 'Bakery', 'Meat & fish', 'Pantry', 'Frozen', 'Drinks', 'Household', 'Personal care'];

export default function ListDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing } = useTheme();
  const toast = useToast();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const list = useList(id);
  const items = useItems(id);
  const { add, toggle, remove, update, clearDone } = useItemMutations(id, household.id);
  const lists = useListMutations(household.id);
  const [text, setText] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [editing, setEditing] = useState<ShoppingItem | null>(null);
  const inputRef = useRef<TextFieldHandle>(null);

  const submit = () => {
    const parsed = parseQuickAdd(text);
    if (!parsed.name) return;
    add.mutate(
      { name: parsed.name.slice(0, 120), quantity: parsed.quantity, category, note: null },
      { onSuccess: () => { setText(''); inputRef.current?.focus(); }, onError: (e) => toast.error(e) },
    );
  };

  const doneCount = items.data?.filter((i) => i.is_done).length ?? 0;
  const canManageList = list.data && (list.data.created_by === userId || can.editAnything(household.role));

  const confirmDeleteList = () =>
    Alert.alert('Delete this list?', 'All items in it will be removed for everyone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => lists.remove.mutate(id, { onSuccess: () => { toast.success('List deleted'); router.back(); }, onError: (e) => toast.error(e) }) },
    ]);

  return (
    <Screen
      onRefresh={() => items.refetch()}
      refreshing={items.isRefetching}
      footer={
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <TextField
                ref={inputRef}
                label={category ? `Add to ${category}` : 'Add an item'}
                placeholder="e.g. 2 x Milk"
                value={text}
                onChangeText={setText}
                returnKeyType="done"
                blurOnSubmit={false}
                onSubmitEditing={submit}
                maxLength={140}
                testID="item-input"
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add item"
              onPress={submit}
              disabled={!text.trim() || add.isPending}
              testID="item-add"
              style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: text.trim() ? colors.primary : colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="arrow-up" size={22} color={text.trim() ? colors.onPrimary : colors.textMuted} />
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {CATEGORIES.slice(0, 6).map((c) => (
              <Pressable key={c} onPress={() => setCategory(category === c ? null : c)} accessibilityRole="button" accessibilityState={{ selected: category === c }}>
                <Text variant="caption" style={{ color: category === c ? colors.primary : colors.textMuted, fontWeight: category === c ? '700' : '500' }}>
                  #{c}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      }>
      <Stack.Screen
        options={{
          title: list.data?.name ?? 'List',
          headerRight: canManageList
            ? () => (
                <Pressable accessibilityRole="button" accessibilityLabel="Delete list" onPress={confirmDeleteList} hitSlop={10}>
                  <Icon name="trash-outline" size={20} color={colors.danger} />
                </Pressable>
              )
            : undefined,
        }}
      />
      <QueryState
        query={items}
        isEmpty={(d) => d.length === 0}
        empty={<EmptyState icon="basket-outline" title="This list is empty" message="Add items below. Try “2 x Milk”, and everyone in the house sees it instantly." />}>
        {(data) => (
          <View style={{ gap: spacing.lg }}>
            <TripProgress done={doneCount} total={data.length} />
            {groupItems(data).map((section) => (
              <View key={section.title} style={{ gap: spacing.xs }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text variant="overline" tone="textMuted">
                    {section.title} · {section.data.length}
                  </Text>
                  {section.title === 'Completed' && doneCount ? (
                    <Pressable accessibilityRole="button" onPress={() => clearDone.mutate(undefined, { onSuccess: () => toast.success('Cleared completed items'), onError: (e) => toast.error(e) })}>
                      <Text variant="caption" tone="primary" style={{ fontWeight: '700' }}>Clear</Text>
                    </Pressable>
                  ) : null}
                </View>
                <Card padded={false} style={{ paddingHorizontal: spacing.md }}>
                  {section.data.map((item, i) => {
                    const by = item.created_by ? household.membersById.get(item.created_by) : undefined;
                    return (
                      <Animated.View key={item.id} entering={FadeIn.duration(200)} layout={LinearTransition.duration(200)}>
                        <Pressable
                          onLongPress={() => setEditing(item)}
                          onPress={() => setEditing(editing?.id === item.id ? null : item)}
                          accessibilityHint="Tap to edit or remove"
                          style={[styles.item, { borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: colors.border }]}>
                          <Checkbox
                            checked={item.is_done}
                            label={item.is_done ? `Untick ${item.name}` : `Tick ${item.name}`}
                            onToggle={() => toggle.mutate(item, { onError: (e) => toast.error(e) })}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={item.is_done ? { textDecorationLine: 'line-through', color: colors.textMuted } : undefined}>
                              {item.name}
                              {item.quantity ? <Text tone="textSecondary"> · {item.quantity}</Text> : null}
                            </Text>
                            {item.note ? <Text variant="caption" tone="textMuted">{item.note}</Text> : null}
                          </View>
                          {by ? <Avatar name={by.profile?.display_name} color={by.profile?.avatar_color} size={20} /> : null}
                        </Pressable>
                        {editing?.id === item.id ? (
                          <ItemEditor
                            item={item}
                            onSave={(input) => update.mutate({ id: item.id, input }, { onSuccess: () => setEditing(null), onError: (e) => toast.error(e) })}
                            onRemove={() => remove.mutate(item.id, { onSuccess: () => setEditing(null), onError: (e) => toast.error(e) })}
                          />
                        ) : null}
                      </Animated.View>
                    );
                  })}
                </Card>
              </View>
            ))}
          </View>
        )}
      </QueryState>
    </Screen>
  );
}

function ItemEditor({ item, onSave, onRemove }: { item: ShoppingItem; onSave: (v: { name: string; quantity: string | null; note: string | null; category: string | null }) => void; onRemove: () => void }) {
  const [name, setName] = useState(item.name);
  const [quantity, setQuantity] = useState(item.quantity ?? '');
  const [note, setNote] = useState(item.note ?? '');
  return (
    <View style={{ gap: 10, paddingBottom: 12 }}>
      <TextField label="Item" value={name} onChangeText={setName} maxLength={120} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><TextField label="Quantity" value={quantity} onChangeText={setQuantity} maxLength={30} /></View>
        <View style={{ flex: 2 }}><TextField label="Note" value={note} onChangeText={setNote} maxLength={300} /></View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label="Remove" variant="danger" size="sm" onPress={onRemove} style={{ flex: 1 }} />
        <Button label="Save" size="sm" onPress={() => name.trim() && onSave({ name: name.trim(), quantity: quantity.trim() || null, note: note.trim() || null, category: item.category })} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
});

/** "4 of 9 in the basket", turning green with a little note when the trip is done. */
function TripProgress({ done, total }: { done: number; total: number }) {
  const { colors } = useTheme();
  const complete = total > 0 && done === total;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Text variant="heading" style={{ fontVariant: ['tabular-nums'] }}>
          {complete ? 'Everything’s in the basket' : `${done} of ${total} in the basket`}
        </Text>
        {complete ? <Icon name="checkmark-circle" size={20} color="#34C759" /> : null}
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: 'hidden' }}>
        <Animated.View
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            borderRadius: 3,
            width: `${total ? Math.round((done / total) * 100) : 0}%`,
            backgroundColor: complete ? '#34C759' : colors.primary,
            transitionProperty: ['width', 'backgroundColor'],
            transitionDuration: 400,
            transitionTimingFunction: EASE_OUT,
          }}
        />
      </View>
    </View>
  );
}
