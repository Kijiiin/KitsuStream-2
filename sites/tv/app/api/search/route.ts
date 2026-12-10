import { NextResponse, type NextRequest } from "next/server";
import { img, yearOf } from "@/lib/format";
import { searchMulti } from "@/lib/tmdb";

const MAX_SUGGESTIONS = 7;

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  if (query.length < 2) return NextResponse.json([]);

  try {
    const { items, people } = await searchMulti(query);
    const titles = items.slice(0, MAX_SUGGESTIONS).map((item) => ({
      id: item.id,
      type: item.type,
      title: item.title,
      poster: item.poster,
      year: yearOf(item.date),
    }));
    const cast = people.slice(0, MAX_SUGGESTIONS - titles.length).map((person) => ({
      id: person.id,
      type: "person",
      title: person.name,
      poster: img(person.profile_path, "w185"),
    }));
    return NextResponse.json([...titles, ...cast], {
      headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=600" },
    });
  } catch {
    return NextResponse.json({ error: "Suggerimenti non disponibili" }, { status: 502 });
  }
}
