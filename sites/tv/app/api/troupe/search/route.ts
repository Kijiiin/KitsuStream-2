import { NextResponse, type NextRequest } from "next/server";
import { getPeople } from "@/lib/tmdb";

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  if (query.length < 2) return NextResponse.json([]);

  try {
    const people = await getPeople(query);
    const suggestions = people.slice(0, 8).map(({ id, name, profile_path, known_for_department }) => ({
      id, name, profile_path, known_for_department,
    }));
    return NextResponse.json(suggestions, {
      headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=600" },
    });
  } catch {
    return NextResponse.json({ error: "Suggerimenti non disponibili" }, { status: 502 });
  }
}
