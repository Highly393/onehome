import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import Animated, { FadeOut, LinearTransition } from "react-native-reanimated";

import {
  Avatar,
  Checkbox,
  Icon,
  PressableScale,
  Text,
  useToast,
} from "@/components/ui";
import { useUserId } from "@/features/auth/auth-provider";
import { useHousehold } from "@/features/household/household-provider";
import { can } from "@/features/household/permissions";
import { earnedMessage } from "@/features/rewards/points";
import { relativeDay, formatTime } from "@/lib/dates";
import type { Task } from "@/lib/models";
import { useTheme } from "@/theme/theme-provider";

import { isOverdue, priorityMeta, useTaskMutations } from "./api";

export function TaskItem({ task }: { task: Task }) {
  const { colors, radius, spacing, scheme } = useTheme();
  const { membersById, current } = useHousehold();
  const toast = useToast();
  const userId = useUserId();
  const { toggle } = useTaskMutations(task.household_id);
  const assignee = task.assignee_id
    ? membersById.get(task.assignee_id)
    : undefined;
  // The same rule the database applies.
  const canToggle = can.editTaskDetails(current?.role) || task.created_by === userId || task.assignee_id === userId;
  const overdue = isOverdue(task);
  const done = task.status === "done";
  const due = task.due_at ? new Date(task.due_at) : null;
  const priority = priorityMeta[task.priority];

  return (
    // Rows glide into place when a neighbour is completed and leaves the list.
    <Animated.View
      layout={LinearTransition.duration(240)}
      exiting={FadeOut.duration(160)}
    >
      <PressableScale
        accessibilityLabel={`${task.title}${assignee ? `, assigned to ${assignee.profile?.display_name}` : ""}${overdue ? ", overdue" : ""}`}
        onPress={() =>
          router.push({ pathname: "/task/[id]", params: { id: task.id } })
        }
        style={[
          styles.row,
          {
            backgroundColor: colors.surface,
            borderRadius: radius.md,
            borderCurve: "continuous",
            padding: spacing.md,
            borderColor: colors.border,
            borderWidth: scheme === "dark" ? StyleSheet.hairlineWidth : 0,
          },
        ]}
      >
        <Checkbox
          checked={done}
          label={
            done ? `Mark ${task.title} as not done` : `Complete ${task.title}`
          }
          onToggle={() =>
            !canToggle
              ? toast.show('Only the person it’s for, whoever added it or a parent can tick this.', 'info')
              : toggle.mutate(task, {
              onSuccess: () =>
                !done &&
                toast.success(
                  earnedMessage(
                    task.points,
                    can.editTaskDetails(current?.role),
                    (task.assignee_id ?? userId) === userId,
                  ) ??
                    (task.recurrence !== "none"
                      ? "Done. Next one scheduled"
                      : cheer(task.title)),
                ),
              onError: (e) => toast.error(e),
            })
          }
        />
        <View style={{ flex: 1, gap: 3 }}>
          <Text
            variant="bodyStrong"
            numberOfLines={2}
            style={
              done
                ? {
                    textDecorationLine: "line-through",
                    color: colors.textMuted,
                  }
                : undefined
            }
          >
            {task.title}
          </Text>
          <View style={styles.meta}>
            {task.priority !== "normal" && !done ? (
              <View
                style={[styles.dot, { backgroundColor: priority.color }]}
                accessibilityLabel={`${priority.label} priority`}
              />
            ) : null}
            {due ? (
              <Text
                variant="caption"
                style={{
                  color: overdue ? colors.danger : colors.textSecondary,
                  fontWeight: overdue ? "700" : "500",
                }}
              >
                {overdue ? "Overdue · " : ""}
                {relativeDay(due)}
                {due.getHours() || due.getMinutes()
                  ? ` ${formatTime(due)}`
                  : ""}
              </Text>
            ) : (
              <Text variant="caption" tone="textMuted">
                No due date
              </Text>
            )}
            {task.recurrence !== "none" ? (
              <Icon name="repeat" size={13} color={colors.textMuted} />
            ) : null}
            {task.event_id ? (
              <Icon
                name="calendar-outline"
                size={13}
                color={colors.textMuted}
              />
            ) : null}
            {task.points > 0 ? (
              <Text
                variant="caption"
                style={{ color: colors.warning, fontWeight: "700" }}
                accessibilityLabel={`${task.points} reward points`}
              >
                ★ {task.points}
              </Text>
            ) : null}
            {task.category ? (
              <Text variant="caption" tone="textMuted" numberOfLines={1}>
                · {task.category}
              </Text>
            ) : null}
          </View>
        </View>
        {assignee ? (
          <Avatar
            name={assignee.profile?.display_name}
            color={assignee.profile?.avatar_color}
            size={28}
          />
        ) : current ? (
          <Icon name="person-add-outline" size={18} color={colors.textMuted} />
        ) : null}
      </PressableScale>
    </Animated.View>
  );
}

const CHEERS = [
  "Nice work",
  "Done and dusted",
  "One less thing",
  "Ticked off",
  "Look at you go",
  "Sorted",
];

/** A little variety in the "done" toast, stable per task so it doesn't feel random. */
export function cheer(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return CHEERS[Math.abs(h) % CHEERS.length]!;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
