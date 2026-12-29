# OneHome Instagram runbook (@onehome491)

Followed by the daily scheduled run. Fazil (the owner) is away long term and gave
standing permission to run and grow the account inside the limits below.

Tools: the Windsor.ai social media connector, connector `instagram`,
account `17841467246728259` (onehome491). Content queue: `social/queue.json` on
branch `claude/project-thread-hlt6u1` of highly393/onehome
(raw: https://raw.githubusercontent.com/highly393/onehome/claude/project-thread-hlt6u1/social/queue.json). Older copies of this
runbook and queue on other branches are out of date: do not use them.

## Privacy wording (corrected 2026-12-29, never break this)

OneHome is NOT end-to-end encrypted. That was removed on 2026-12-23, along with the
family safe phrase. This applies to captions, on-screen text, alt text, stories and replies.

- Never say: end-to-end encrypted, E2EE, encrypted on your phone, safe phrase, "not even
  we can read it", "only your family's phones can read it", "nobody else can see it".
- True, if privacy comes up: content is encrypted on the way and while stored, and it is
  shared with the people in your home. The few people who run OneHome could technically
  access it. Keep posts about features instead; do not lead with privacy.
- Never reuse this media, it shows the old claim: films v2, v3, v16 and v17, the first
  launch film, reels `onehome-reel-eve`, `v20-chats` and `v20-plan`, `clip-encrypted`,
  `hook-encrypted`, carousels `privacy` and `chatdocs` on other branches, stories
  `s09-chat` and `s13-privacy`, and app screens `safe`, `security`, `unlock`, `snap` and
  `memd` (small print on the last two).
- Before re-cutting any older film, look through its frames for the claim first.
- Screens, stories and tools on this branch have been checked and are safe to use.

## Hard limits (never break these)

- No bought followers, bots, follow/unfollow tricks or engagement pods.
- No spending money, paid boosts or ads.
- Never delete posts (`delete_media`) or comments (`delete_comment`), never delete repo branches.
- Never change account credentials, bio-link security or any security setting.
- Nothing misleading or off-brand: no fake reviews, no invented user numbers or
  awards, no claims about features OneHome does not have, no medical/financial claims.
- At most 1 post per day. Never post the same item twice.
- Films v4 to v8 may be reused. v2 and v3 may not: they show the old encryption claim.
- Anything outside this (brand deals, paid offers, legal/press requests, partnerships,
  account problems) is NOT decided here: write it in the run's final summary under
  "For Fazil" and leave it.

## Each run, in order

DMs WORK since 2026-12-17 (Fazil added the messaging permission): read and reply every run.
Known platform limits (checked 2026-12-09): Windsor.ai is on a **Trial** plan, so
reads only reach the last 30 days and data is cached (no force refresh). Windsor
cannot read or answer Instagram DMs (no messaging permission). Trial Reels are refused
until the account has more followers. If Windsor stops working altogether (trial
ended, sign-in expired), do NOT pay or upgrade: stop and report it under "For Fazil".

1. **Read state.** `get_data` connector `instagram`, fields
   `media_id, media_caption, timestamp, media_permalink, media_reach, media_views, media_like_count, media_comments_count, media_saved, media_shares, followers_count`,
   `date_preset: last_30dT`. An item counts as posted when the first line of its
   caption matches the first line of an existing caption, or it has a `posted` field.
2. **Reply to comments.** Fields `media_id, comment_id, comment_parent_id, comment_text, comment_username, comment_timestamp`,
   `date_preset: last_30dT`. For each top-level comment not written by onehome491
   with no reply from onehome491 yet, `reply_to_comment`. Warm, short (1 to 2
   sentences), human, answers the actual question, at most one emoji. Asked when it
   launches or where to get it: it's coming soon, follow for the launch (unless the
   bio or a newer post gives a real link). Creator or brand collab interest: thank
   them, invite them to DM @onehome491, and list them under "For Fazil". Spam, scams
   or abuse: `hide_comment`, never reply. Never argue, never promise dates, prices
   or features, never agree to payments or terms.
3. **DMs.** Try reading `conversation_id, message_from_id, message_from_username, message_text, message_timestamp`
   (`last_7dT`). If it errors (it did on 2026-12-09), skip. If it works, reply with
   `reply_to_message` to conversations whose latest message is from someone else and
   under 24 hours old, same tone and rules as comments. The API cannot start a DM.
**Timing.** Two scheduled runs exist: every day at 7:41 pm Dubai, and Sat/Sun at
9:41 am Dubai (when UAE families scroll most on weekends). On Sat and Sun, post in
the morning run; the evening run then only replies to comments. On Mon to Fri, post
in the evening run. Either way, never more than one post per day.

4. **Post today's item.** In `queue.json` `posts`, take the item whose `date` is today
   (Asia/Dubai); if none, the oldest item dated in the last 3 days that is not posted.
   Never post more than one queue item per day, never an item dated more than 3 days
   ago that you can't confirm unposted, never a duplicate.
   - `kind: video` → `create_video_post` (`video_url`, `caption`, `share_to_feed: true`).
     For ids starting `trial-`, first try with `share_to_feed: false` and
     `trial_params: {"graduation_strategy": "SS_PERFORMANCE"}`; if refused for too
     few followers, post it as a normal Reel.
   - `kind: carousel` → `create_carousel_post` with `image_urls` and `caption`.
5. **Weekly review (Mondays).** Compare reach, views, saves, shares and comments per
   post over the last 30 days, plus `followers_count`. Note which features and hooks
   do best and lean fresh content toward them. Include the numbers in the summary.
6. If a publish fails because a URL can't be fetched, report it; don't retry more
   than twice.

## What the data says so far (2026-12-12)

Short, hook-first Reels win: the 12-second Tasks clip reached 27 accounts (52 views),
the 55 to 70 second films reached 4 to 22. For fresh content, prefer 7 to 15 second
Reels with a bold text hook in the first second (see `social/video/hook-*.mp4`, made
with ffmpeg drawtext, Inter Display Bold, white line plus a #8FC0FF line near the top).
Re-check this on every Monday review and follow whatever the numbers say.

## When the queue runs out: fresh content

After the last dated item (see queue.json), post 3 times a week on Mon, Wed and Fri
(Asia/Dubai), mostly image carousels of the app (Fazil asked for more pictures, 2026-12-17): 2 carousels for every 1 Reel, rotating features:
tasks, lists, calendar, meals and family vote, chore rewards, chat with documents,
snap a document, memories, family map, weather and OneHome AI.

- **Carousels:** `social/tools/make_carousels.py` builds 1080x1350 slides from the app
  screenshots in `social/screens/` (edit the `CAROUSELS` dict: a new hook, kicker,
  sub line and 1 to 3 screenshots with captions). Write NEW angles (a family
  problem → how OneHome solves it, a "3 ways to…" tip list, a "this or that" poll),
  not repeats of a previous headline.
- **Reels:** re-cut the allowed films in `social/video/` (branch `claude/project-thread-nghaaz`) with ffmpeg into new 9:16 cuts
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

## Stories (added 2026-12-17, full takeover)

Fazil approved a full takeover on 2026-12-17: post, reply, moderate and adjust strategy
without asking, inside the hard limits above. Stories do not count toward the
1-post-per-day limit (that limit is for feed posts and Reels).

- **Morning story, every day (9:41 am run).** Post the next card from `social/stories/`
  (14 cards: `s01` to `s17`, in filename order; `s09`, `s13` and `s15` do not exist here) with `create_story` and `image_url` set to
  its raw.githubusercontent.com URL on branch `claude/project-thread-hlt6u1`. Pick
  the card by day: index = (days since 2026-12-17) mod 14 into the sorted file list,
  cycling. If that card went out in the last few days, take the next one. Check story reads first (`story_id,
  story_timestamp`, `last_3dT`); skip if a story was already posted today.
- **Reel story (evening run, after a Reel is posted).** Re-share the new Reel's
  attention: post the same `video_url` as a story with `create_story` (`video_url`)
  only if the video is 60 seconds or shorter; otherwise skip.
- To add more cards, edit `STORIES` in `social/tools/make_stories.py` (new ids,
  true features only), run it, commit to the working branch, check the URLs return 200.

## Data update (2026-12-17)

Reel skip rates (viewers gone in the first 3 seconds) run 61% to 95%. The two best
posts (Tasks clip and the launch overview, ~52 reach, 61 to 65% skip) open with a
plain relatable line; the cinematic films that open on logos or slow reveals skip
worst (v3: 95%). Average watch time is 2 to 6 seconds. So for fresh Reels: open on
the problem in big text in frame 1, show the app by second 2, keep it 7 to 12 seconds.
Followers 28 (2026-12-17). Fazil cleared the music on films v9 to v16 (2026-12-17). v16 (Family Hub) shows the old encryption claim, so do not reuse it. Do not post v15 (Fazil rejected it).

## More app pictures (Fazil, 2026-12-17)

Fazil wants more image posts about the app, not mostly videos. The queue now runs three
carousels to every Reel, and Stories are image cards. Keep that ratio: when you add
content, make carousels first (`social/tools/make_carousels.py`, new angles, true
features only) and single-screen image posts with `create_image_post` when a carousel
would be thin.
