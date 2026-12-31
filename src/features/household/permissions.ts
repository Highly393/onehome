import type { Role } from '@/lib/models';

/**
 * Client-side mirror of the database role rules, used only to decide what to
 * show. The database enforces the same rules with RLS; the UI never relies on
 * these checks for security.
 */
const ADMIN: Role[] = ['owner', 'admin'];
const ADULT: Role[] = ['owner', 'admin', 'adult'];
const CONTRIBUTOR: Role[] = ['owner', 'admin', 'adult', 'teen'];

export const can = {
  manageHousehold: (r?: Role | null) => !!r && ADMIN.includes(r),
  inviteRole: (r: Role | null | undefined, target: Role) =>
    !!r && ADMIN.includes(r) && target !== 'owner' && (target !== 'admin' || r === 'owner'),
  changeRole: (r: Role | null | undefined, target: Role) =>
    !!r && ADMIN.includes(r) && target !== 'owner' && (r === 'owner' || target !== 'admin'),
  createEvent: (r?: Role | null) => !!r && CONTRIBUTOR.includes(r),
  createTask: (r?: Role | null) => !!r && CONTRIBUTOR.includes(r),
  assignOthers: (r?: Role | null) => !!r && ADULT.includes(r),
  setSafePhrase: (r?: Role | null) => !!r && ADULT.includes(r),
  createList: (r?: Role | null) => !!r && r !== 'child',
  postAnnouncement: (r?: Role | null) => !!r && ADULT.includes(r),
  householdReminder: (r?: Role | null) => !!r && CONTRIBUTOR.includes(r),
  editAnything: (r?: Role | null) => !!r && ADMIN.includes(r),
  addLibraryItem: (r?: Role | null) => !!r && CONTRIBUTOR.includes(r),
  seeAdultsOnly: (r?: Role | null) => !!r && ADULT.includes(r),
  editTaskDetails: (r?: Role | null) => !!r && ADULT.includes(r),
  planMeals: (r?: Role | null) => !!r && CONTRIBUTOR.includes(r),
  /** Everyone votes on meals; a parent can settle a tie. */
  pickMeal: (r?: Role | null) => r === 'owner' || r === 'admin' || r === 'adult',
  /** Weight is never collected from children or teens. */
  recordWeight: (r?: Role | null) => !!r && r !== 'child' && r !== 'teen',
  /** Children get a calmer app: no news feed. */
  readNews: (r?: Role | null) => !!r && r !== 'child',
  /** Family memories are for family: everyone except helpers can see and share them. */
  shareMemories: (r?: Role | null) => !!r && r !== 'helper',
};

export const roleLabels: Record<Role, string> = {
  owner: 'Owner',
  admin: 'Parent / Admin',
  adult: 'Adult',
  teen: 'Teen',
  child: 'Child',
  helper: 'Helper',
};

export const roleDescriptions: Record<Role, string> = {
  owner: 'Full control, including deleting the household.',
  admin: 'Manages members, invitations and all content.',
  adult: 'Creates events, tasks, lists and announcements.',
  teen: 'Creates events and their own tasks.',
  child: 'Sees the family plan, completes their tasks, adds to lists.',
  helper: 'Sees schedules and lists, completes assigned tasks.',
};

export const invitableRoles: Role[] = ['admin', 'adult', 'teen', 'child', 'helper'];
