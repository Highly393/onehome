import type { Database } from './database.types';

type Tables = Database['public']['Tables'];
type Enums = Database['public']['Enums'];

export type Profile = Tables['profiles']['Row'];
export type Household = Tables['households']['Row'];
export type HouseholdMember = Tables['household_members']['Row'];
export type Invitation = Omit<Tables['household_invitations']['Row'], 'token_hash'>;
export type EventRow = Tables['events']['Row'];
export type EventInsert = Tables['events']['Insert'];
export type Task = Tables['tasks']['Row'];
export type TaskInsert = Tables['tasks']['Insert'];
export type ShoppingList = Tables['shopping_lists']['Row'];
export type ShoppingItem = Tables['shopping_items']['Row'];
export type Reminder = Tables['reminders']['Row'];
export type Announcement = Tables['announcements']['Row'];
export type AppNotification = Tables['notifications']['Row'];
export type NotificationPreferences = Tables['notification_preferences']['Row'];
export type Activity = Tables['activity']['Row'];

export type Role = Enums['household_role'];
export type HouseholdKind = Enums['household_kind'];
export type EventCategory = Enums['event_category'];
export type Recurrence = Enums['recurrence_rule'];
export type TaskPriority = Enums['task_priority'];
export type ListKind = Enums['list_kind'];
export type ReminderScope = Enums['reminder_scope'];

export interface MemberWithProfile extends HouseholdMember {
  profile: Pick<Profile, 'id' | 'display_name' | 'avatar_color'> | null;
}
