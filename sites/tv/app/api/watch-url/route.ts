import { NextResponse, type NextRequest } from "next/server";
import { createWatchUrl, type WatchTarget } from "@/lib/video-provider";

function readPositiveInteger(value: string | null) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const kind = params.get("kind");
  const tmdbId = readPositiveInteger(params.get("tmdbId"));
  if (!tmdbId || (kind !== "movie" && kind !== "tv")) {
    return NextResponse.json({ error: "Titolo non valido." }, { status: 400 });
  }

  let target: WatchTarget;
  if (kind === "movie") {
    const position = params.get("startAt");
    const startAt = position !== null && /^\d+$/.test(position) ? readPositiveInteger(position) : null;
    if (position !== null && startAt === null) {
      return NextResponse.json({ error: "Minutaggio non valido." }, { status: 400 });
    }
    target = startAt === null ? { kind, tmdbId } : { kind, tmdbId, startAt };
  } else {
    const season = readPositiveInteger(params.get("season"));
    const episode = readPositiveInteger(params.get("episode"));
    if (!season || !episode) return NextResponse.json({ error: "Stagione o episodio non valido." }, { status: 400 });
    target = { kind, tmdbId, season, episode };
  }

  try {
    return NextResponse.json({ url: createWatchUrl(target) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Link non disponibile." }, { status: 503 });
  }
}
