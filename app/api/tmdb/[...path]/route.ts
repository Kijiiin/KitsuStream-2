import { NextResponse, type NextRequest } from "next/server";
import { tmdb, TmdbError } from "@/lib/tmdb";

/**
 * Piccolo proxy verso TMDB per i componenti che girano nel browser
 * (es. "Nuovi episodi", cambio stagione). La chiave resta sul server e
 * sono permessi solo questi percorsi.
 */
const ALLOWED = [/^tv\/\d+$/, /^tv\/\d+\/season\/\d+$/, /^movie\/\d+$/, /^collection\/\d+$/, /^search\/(movie|tv)$/];
const ALLOWED_PARAMS = ["query", "year", "page"];

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const joined = path.join("/");
  if (!ALLOWED.some((r) => r.test(joined))) return NextResponse.json({ error: "Percorso non permesso" }, { status: 400 });

  const params: Record<string, string> = {};
  for (const k of ALLOWED_PARAMS) {
    const v = req.nextUrl.searchParams.get(k);
    if (v) params[k] = v.slice(0, 200);
  }
  try {
    const data = await tmdb(`/${joined}`, params, joined.startsWith("search") ? 600 : 3600);
    return NextResponse.json(data, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } });
  } catch (e) {
    const status = e instanceof TmdbError ? e.status : 500;
    return NextResponse.json({ error: "Errore TMDB" }, { status });
  }
}
