import type { Metadata } from "next";
import { Catalog, type CatalogParams } from "@/components/Catalog";

export const metadata: Metadata = { title: "Serie TV" };

export default function SeriePage({ searchParams }: { searchParams: CatalogParams }) {
  return <Catalog type="tv" searchParams={searchParams} />;
}
