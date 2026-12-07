import { musicSongpraise } from "@/server/music/policy";
import { listSongpraiseLanguages } from "@/server/music/songpraise";
import { withPolicyRoute } from "@/server/policy";
import { songpraiseResponse } from "../respond";

// The languages of SongPraise for the import dialog of the song form (`songpraise-dialog.tsx`).
export const GET = withPolicyRoute("music.song.manage", musicSongpraise, () =>
  songpraiseResponse(() => listSongpraiseLanguages()),
);
