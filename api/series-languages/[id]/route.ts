type Locale = { language?: string };
type CatalogOffer = {
  service?: { name?: string };
  addon?: { name?: string };
  type?: string;
  audios?: Locale[];
  subtitles?: { locale?: Locale }[];
};
type CatalogEntry = { streamingOptions?: { it?: CatalogOffer[] } };
type CatalogSeason = CatalogEntry & { title?: string; episodes?: (CatalogEntry | null)[] };
type CatalogSeries = { showType?: string; seasons?: (CatalogSeason | null)[] };

export type TrackOffer = { service: string; audios: string[]; subtitles: string[] };
export type SeriesLanguages = Record<number, { offers: TrackOffer[]; episodes: Record<number, TrackOffer[]> }>;

const offerTypes: Record<string, string> = {
  addon: "canale aggiuntivo",
  buy: "acquisto",
  rent: "noleggio",
  subscription: "abbonamento",
  free: "gratis",
};

function languageCodes(locales: (Locale | undefined)[] = []) {
  const codes = locales.flatMap((locale) => {
    const code = locale?.language;
    return code && /^[a-z]{2,3}$/i.test(code) ? [new Intl.Locale(code).language] : [];
  });
  return [...new Set(codes)].sort();
}

function trackOffers(entry: CatalogEntry): TrackOffer[] {
  const distinct = new Map<string, TrackOffer>();
  for (const offer of entry.streamingOptions?.it ?? []) {
    const name = offer.service?.name;
    if (!name) continue;

    const audios = languageCodes(offer.audios);
    const subtitles = languageCodes(offer.subtitles?.map((subtitle) => subtitle.locale));
    if (!audios.length && !subtitles.length) continue;

    const qualifier = offer.addon?.name || offerTypes[offer.type ?? ""];
    const service = qualifier ? `${name} · ${qualifier}` : name;
    const tracks = { service, audios, subtitles };
    distinct.set(JSON.stringify(tracks), tracks);
  }
  return [...distinct.values()];
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
    return Response.json({ error: "invalid-id" }, { status: 400 });
  }

  const key = process.env.STREAMING_AVAILABILITY_API_KEY?.trim();
  if (!key) return Response.json({ error: "not-configured" }, { status: 503 });

  const url = new URL(`https://api.movieofthenight.com/v4/shows/tv/${id}`);
  url.searchParams.set("country", "it");
  url.searchParams.set("series_granularity", "episode");

  try {
    const response = await fetch(url, {
      headers: { "X-API-Key": key, Accept: "application/json" },
      next: { revalidate: 6 * 60 * 60 },
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 404) return Response.json({ seasons: {} } satisfies { seasons: SeriesLanguages });
    if (!response.ok) return Response.json({ error: "catalog-unavailable" }, { status: 502 });

    const series: CatalogSeries = await response.json();
    if (series.showType !== "series") return Response.json({ error: "catalog-unavailable" }, { status: 502 });

    const seasons: SeriesLanguages = {};
    let regularSeason = 0;
    for (const season of series.seasons ?? []) {
      // The catalog uses ordered arrays. A labelled specials entry does not advance the regular season number.
      if (season?.title && /^(specials?|season\s+0)$/i.test(season.title.trim())) continue;
      regularSeason += 1;
      if (!season) continue;
      const labelledNumber = season.title?.match(/^season\s+(\d+)$/i)?.[1];
      if (labelledNumber && Number(labelledNumber) > regularSeason) regularSeason = Number(labelledNumber);
      const episodes: Record<number, TrackOffer[]> = {};
      season.episodes?.forEach((episode, index) => {
        if (episode) episodes[index + 1] = trackOffers(episode);
      });
      seasons[regularSeason] = { offers: trackOffers(season), episodes };
    }
    return Response.json({ seasons });
  } catch {
    return Response.json({ error: "catalog-unavailable" }, { status: 502 });
  }
}
