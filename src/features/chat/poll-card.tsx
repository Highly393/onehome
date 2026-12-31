import { Pressable, View } from 'react-native';

import { Icon, Text } from '@/components/ui';

import type { Poll } from './extras';
import { useChatColors } from './theme';

/** A poll inside a message: tap an option to vote, tap it again to take the vote back. */
export function PollCard({
  poll,
  votes,
  userId,
  nameOf,
  onVote,
}: {
  poll: Poll;
  /** Who chose each option. */
  votes: string[][];
  userId: string;
  nameOf: (id: string) => string;
  /** Missing while the message is still sending, or if this server can't hold votes. */
  onVote?: (option: number | null) => void;
}) {
  const chat = useChatColors();
  const total = votes.reduce((n, v) => n + v.length, 0);
  return (
    <View style={{ gap: 8, width: 252, paddingVertical: 2 }}>
      <Text style={{ color: chat.onTheirs, fontSize: 16, lineHeight: 22, fontWeight: '700' }}>{poll.question}</Text>
      {poll.options.map((option, i) => {
        const who = votes[i] ?? [];
        const chosen = who.includes(userId);
        const share = total ? who.length / total : 0;
        return (
          <Pressable
            key={i}
            disabled={!onVote}
            onPress={() => onVote?.(chosen ? null : i)}
            accessibilityRole="button"
            accessibilityState={{ selected: chosen }}
            accessibilityLabel={`${option}, ${who.length} ${who.length === 1 ? 'vote' : 'votes'}${who.length ? `: ${who.map(nameOf).join(', ')}` : ''}`}
            testID="chat-poll-option"
            style={{ borderRadius: 12, overflow: 'hidden', backgroundColor: chat.ground, borderWidth: 1.5, borderColor: chosen ? chat.accent : 'transparent' }}>
            <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${share * 100}%`, backgroundColor: chat.accent, opacity: 0.16 }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8 }}>
              <Icon name={chosen ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={chosen ? chat.accent : chat.onTheirsMuted} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: chat.onTheirs, fontSize: 15, lineHeight: 20 }}>{option}</Text>
                {who.length ? (
                  <Text style={{ color: chat.onTheirsMuted, fontSize: 12, lineHeight: 16 }} numberOfLines={1}>
                    {who.map((id) => (id === userId ? 'You' : nameOf(id).split(' ')[0])).join(', ')}
                  </Text>
                ) : null}
              </View>
              <Text style={{ color: chat.onTheirs, fontSize: 14, fontWeight: '700' }}>{who.length}</Text>
            </View>
          </Pressable>
        );
      })}
      <Text style={{ color: chat.onTheirsMuted, fontSize: 12, lineHeight: 16 }}>
        {total ? `${total} ${total === 1 ? 'vote' : 'votes'}` : onVote ? 'No votes yet' : 'Voting isn’t available yet'}
      </Text>
    </View>
  );
}
