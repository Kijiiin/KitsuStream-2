import { formatRating } from "@/lib/format";

type RGB = readonly [number, number, number];

const AURORA: ReadonlyArray<readonly [number, RGB]> = [
  [1, [248, 120, 178]],
  [3.5, [238, 143, 212]],
  [6.3, [190, 173, 255]],
  [8.2, [142, 210, 255]],
  [10, [87, 238, 216]],
];

function auroraColor(rating: number) {
  // La sfumatura segue la cifra mostrata, arrotondata a un decimale.
  const value = Math.max(1, Math.min(10, Number(rating.toFixed(1))));
  const upper = AURORA.findIndex(([limit], index) => index > 0 && value <= limit);
  const [start, from] = AURORA[upper - 1];
  const [end, to] = AURORA[upper];
  const fraction = (value - start) / (end - start);
  return from.map((channel, index) => Math.round(channel + (to[index] - channel) * fraction)).join(", ");
}

export function TmdbRating({
  value,
  className,
  showSource = false,
  source = "TMDb",
}: {
  value: number | null | undefined;
  className?: "score" | "meta-hot";
  showSource?: boolean;
  source?: "TMDb" | "AnimeUnity";
}) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  const color = auroraColor(value);

  return (
    <span className={className} style={{
      color: `rgb(${color})`,
      backgroundColor: className === "meta-hot" ? `rgba(${color}, .13)` : undefined,
    }}>
      <span className="sr-only">Voto {source}: </span>
      <span aria-hidden="true">★ </span>{formatRating(value)}
      {showSource && <span aria-hidden="true"> {source}</span>}
    </span>
  );
}
