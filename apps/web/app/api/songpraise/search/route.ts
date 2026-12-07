import { musicSongpraise } from "@/server/music/policy";
import { searchSongpraise } from "@/server/music/songpraise";
import { withPolicyRoute } from "@/server/policy";
import { songpraiseResponse } from "../respond";

const MAX_QUERY_LENGTH = 200;

// The songs of a SongPraise language for the typed text: `?language=<id>&q=<text>`.
export const GET = withPolicyRoute("music.song.manage", musicSongpraise, (_scope, request) => {
  const params = new URL(request.url).searchParams;
  const language = params.get("language") ?? "";
  const query = (params.get("q") ?? "").slice(0, MAX_QUERY_LENGTH);
  return songpraiseResponse(() => searchSongpraise(language, query));
});
