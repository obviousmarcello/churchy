import { musicSongpraise } from "@/server/music/policy";
import { readSongpraiseSong } from "@/server/music/songpraise";
import { withPolicyRoute } from "@/server/policy";
import { songpraiseResponse } from "../respond";

// The lyrics of a SongPraise song as a chart: `?id=<id>`. `null` when SongPraise has no such song.
export const GET = withPolicyRoute("music.song.manage", musicSongpraise, (_scope, request) => {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  return songpraiseResponse(() => readSongpraiseSong(id));
});
