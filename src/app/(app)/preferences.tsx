import { Fragment } from 'react';

import { Card, Divider, Screen, SkeletonList, SwitchRow, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { usePreferences, usePreferencesMutation } from '@/features/home/api';

type Key = 'chat' | 'tasks' | 'events' | 'announcements' | 'reminders' | 'memories';
const ROWS: { key: Key; title: string; subtitle: string }[] = [
  { key: 'chat', title: 'Chat messages', subtitle: 'Shows who wrote, never the message: chats are end-to-end encrypted' },
  { key: 'tasks', title: 'Tasks', subtitle: 'When a task is assigned to you or one you created is completed' },
  { key: 'events', title: 'Events', subtitle: 'When you’re added to an event' },
  { key: 'announcements', title: 'Announcements', subtitle: 'When someone posts to the household' },
  { key: 'reminders', title: 'Household reminders', subtitle: 'When a reminder is shared with everyone' },
  { key: 'memories', title: 'Family memories', subtitle: 'When someone shares photos from a trip or day out' },
];

export default function Preferences() {
  const userId = useUserId();
  const toast = useToast();
  const prefs = usePreferences(userId);
  const mutation = usePreferencesMutation(userId);

  if (prefs.isPending || !prefs.data) return <Screen><SkeletonList rows={4} /></Screen>;
  const data = prefs.data;

  return (
    <Screen>
      <Card style={{ paddingVertical: 4 }}>
        {ROWS.map((r, i) => (
          <Fragment key={r.key}>
            {i ? <Divider /> : null}
            <SwitchRow
              title={r.title}
              subtitle={r.subtitle}
              value={data[r.key]}
              onChange={(v) => mutation.mutate({ [r.key]: v }, { onError: (e) => toast.error(e) })}
            />
          </Fragment>
        ))}
      </Card>
      <Text variant="caption" tone="textMuted">
        These control what OneHome sends to your phone and your in-app inbox. You can also turn notifications off in your phone’s settings.
      </Text>
    </Screen>
  );
}
