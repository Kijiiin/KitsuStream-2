export type TrackOffer = { service: string; audios: string[]; subtitles: string[] };
export type SeriesLanguages = Record<number, { offers: TrackOffer[]; episodes: Record<number, TrackOffer[]> }>;
