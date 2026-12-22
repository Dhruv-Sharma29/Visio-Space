-- VisioSpace: drop public.mentions and public.comment_mentions, left over from
-- the v2 comments design. Nothing reads or writes them: @mentions become rows in
-- public.notifications (commentService.notifyMentions). Nothing references them;
-- on the live project both were empty.

drop table if exists public.mentions;
drop table if exists public.comment_mentions;

notify pgrst, 'reload schema';
