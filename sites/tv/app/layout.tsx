import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Header } from "@/components/Header";
import { UserProvider } from "@/components/UserProvider";
import "./globals.css";
import "./mobile.css";
import "./tv-player.css";

export const metadata: Metadata = {
  title: { default: "KitsuStream TV · Film e Serie TV", template: "%s · KitsuStream" },
  description: "Il tuo catalogo personale di film e serie TV: lista, cartelle, episodi visti.",
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#14111d", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body>
        <Script src="/tv/player.js" strategy="beforeInteractive" />
        <Script src="/tv/remote-engine.js" strategy="beforeInteractive" />
        <Script src="/tv/tv-layout.js" strategy="afterInteractive" />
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
