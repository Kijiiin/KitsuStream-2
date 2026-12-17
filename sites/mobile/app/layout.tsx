import type { Metadata, Viewport } from "next";
import { Header } from "@/components/Header";
import { UserProvider } from "@/components/UserProvider";
import "./globals.css";
import "./mobile.css";

export const metadata: Metadata = {
  title: { default: "KitsuStream Mobile · Film, Serie TV e Anime", template: "%s · KitsuStream" },
  description: "Il tuo catalogo personale di film, serie TV e anime con lista, cartelle, episodi visti.",
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#14111d", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body>
        <UserProvider>
          <Header />
          <main id="mobile-main">{children}</main>
          <footer className="footer">
            <div className="container footer-inner">
              <span>kitsustream · uso personale</span>
              <span>
                Dati e immagini da <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer">TMDB</a>. Questo prodotto usa l&apos;API di TMDB ma non è approvato né certificato da TMDB.
              </span>
            </div>
          </footer>
        </UserProvider>
      </body>
    </html>
  );
}
