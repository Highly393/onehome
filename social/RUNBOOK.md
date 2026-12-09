# OneHome Instagram runbook (@onehome491)

Followed by the daily scheduled run. Fazil (the owner) is away long term and gave
standing permission to run and grow the account inside the limits below.

Tools: the Windsor.ai social media connector, connector `instagram`,
account `17841467246728259` (onehome491). Content queue: `social/queue.json` on
branch `claude/project-thread-po1fxh` of highly393/onehome
(raw: https://raw.githubusercontent.com/highly393/onehome/claude/project-thread-po1fxh/social/queue.json).

## Hard limits (never break these)

- No bought followers, bots, follow/unfollow tricks or engagement pods.
- No spending money, paid boosts or ads.
- Never delete posts (`delete_media`) or comments (`delete_comment`), never delete repo branches.
- Never change account credentials, bio-link security or any security setting.
- Nothing misleading or off-brand: no fake reviews, no invented user numbers or
  awards, no claims about features OneHome does not have, no medical/financial claims.
- At most 1 Trial Reel and 1 feed post per day. Never post the same item twice.
- Do not post the "v2" ad film (Fazil stopped it on 2026-12-09).
- Anything outside this (brand deals, paid offers, legal/press requests, partnerships,
  account problems) is NOT decided here: write it in the run's final summary under
  "For Fazil" and leave it.

## Each run, in order

1. **Read state.** `get_data` connector `instagram`, fields
   `media_id, media_caption, timestamp, media_type, media_product_type, media_permalink, media_reach, media_views, media_like_count, media_comments_count, media_saved, media_shares`,
   `date_preset: last_2years`. An item in the queue counts as posted when the first
   line of its caption matches the first line of any existing media caption.
2. **Reply to comments.** Fields `media_id, comment_id, comment_parent_id, comment_text, comment_username, comment_timestamp`,
   `date_preset: last_2years` (comment rows are dated by the post's date). For each
   top-level comment not written by onehome491 and with no reply from onehome491 yet,
   `reply_to_comment`. Warm, short (1 to 2 sentences), human, answers the actual
   question, at most one emoji. If they ask when it launches or where to get it, say
   it's coming soon and to follow for the launch (unless the bio or a newer post
   gives a real link). Spam, scams or abuse: `hide_comment`, never reply.
   Never argue. Never promise dates, prices or features.
3. **Reply to DMs.** Fields `conversation_id, message_id, message_from_id, message_from_username, message_text, message_timestamp, message_to_username`,
   `date_preset: last_7d`. For each conversation whose latest message is from someone
   else and is under 24 hours old (Instagram only allows replies inside 24 hours),
   `reply_to_message` with `recipient_id` = their `message_from_id`. Same tone as
   comments. Creator or brand collab interest: thank them warmly, say the team will
   follow up, and list them under "For Fazil". Never agree to payments or terms.
   Instagram does not let the API start a new DM, so no cold outreach.
4. **Trial Reel (every day).** Take the first `trial_reels` item not yet posted.
   `create_video_post` with `video_url`, `caption`, `share_to_feed: false`,
   `trial_params: {"graduation_strategy": "SS_PERFORMANCE"}`. Skip if one was
   already posted today (Asia/Dubai).
5. **Feed post (Mon, Wed, Fri, Asia/Dubai).** Take the first `feed_posts` item not
   yet posted. `kind: video` → `create_video_post` (`video_url`, `caption`,
   `share_to_feed: true`). `kind: carousel` → `create_carousel_post` with `image_urls`
   and `caption`. Skip if a feed post went out today.
6. **Weekly review (Mondays).** Compare reach, views, saves, shares and comments per
   post over the last 28 days, plus `followers_count`. Note which features and hooks
   do best. Lean future fresh content toward the winners.
7. If a publish fails because a URL can't be fetched, try the next item and report it.

## When the queue runs out: fresh content

Keep about 3 feed posts a week and up to 1 Trial Reel a day, rotating features:
tasks, lists, calendar, meals and family vote, chore rewards, chat with documents,
snap a document, memories, family map, weather, OneHome AI, encryption and safe phrase.

- **Carousels:** `social/tools/make_carousels.py` builds 1080x1350 slides from the app
  screenshots in `social/screens/` (edit the `CAROUSELS` dict: a new hook, kicker,
  sub line and 1 to 3 screenshots with captions). Write NEW angles (a family
  problem → how OneHome solves it, a "3 ways to…" tip list, a "this or that" poll),
  not repeats of a previous headline.
- **Reels:** re-cut the films in `social/video/` with ffmpeg into new 9:16 cuts
  (a different hook, a single feature, a faster edit), 7 to 20 seconds.
- Host new media by committing it to your own working branch of highly393/onehome
  (the repo is public) and use its `raw.githubusercontent.com` URL. Never delete
  branches. Check the URL returns 200 before posting.
- Captions in the house style: a relatable hook line, 1 to 3 short lines on the
  benefit, a question to drive comments, "Follow @onehome491 for the launch ✨" (or
  the real download link once the bio has one), then 6 to 10 hashtags from:
  #OneHome #FamilyApp #FamilyOrganizer #FamilyLife #BusyFamily #ParentingHacks
  #DubaiMoms #DubaiFamily #MomLife #DadLife #MealPlanning #ChoreChart #FamilyCalendar.
- Every fact must be true of the app as shown in the screenshots and films.

## Final summary of each run

End with a short summary: what was posted (permalinks), how many comments and DMs
were answered, follower count, and a "For Fazil" list (empty if none).
