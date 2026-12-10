import type { Metadata, Viewport } from "next";
import { Inter, Sora } from "next/font/google";
import { Header } from "@/components/Header";
import { UserProvider } from "@/components/UserProvider";
import "./globals.css";

const sora = Sora({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-sora" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: { default: "KitsuStream · Film e Serie TV", template: "%s · KitsuStream" },
  description: "Il tuo catalogo personale di film e serie TV: lista, cartelle, episodi visti.",
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#15122E", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it" className={`${sora.variable} ${inter.variable}`}>
      <body>
        <UserProvider>
          <Header />
          <main>{children}</main>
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
