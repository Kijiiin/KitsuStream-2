import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  images: {
    // TMDB serve già le immagini nelle misure giuste: niente ottimizzazione
    // di Vercel, così non si consuma la quota gratuita.
    unoptimized: true,
    remotePatterns: [{ protocol: "https", hostname: "image.tmdb.org" }, { protocol: "https", hostname: "img.animeunity.cv" }],
  },
};

export default nextConfig;
