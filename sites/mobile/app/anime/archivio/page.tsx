import { Suspense } from "react";
import AnimeCatalog from "@/components/anime/AnimeCatalog";

export const metadata = { title: "Archivio anime" };

export default function Page() {
  return <Suspense fallback={<div className="container page">Caricamento…</div>}><AnimeCatalog isArchive /></Suspense>;
}
