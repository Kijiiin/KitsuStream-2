import type { Metadata } from "next";
import { Catalog, type CatalogParams } from "@/components/Catalog";

export const metadata: Metadata = { title: "Film" };

export default function FilmPage({ searchParams }: { searchParams: CatalogParams }) {
  return <Catalog type="movie" searchParams={searchParams} />;
}
