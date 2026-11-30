import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Chakra_Petch, Inter, VT323 } from "next/font/google";
import "./globals.css";
import Providers from "@/components/Providers";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const chakra = Chakra_Petch({
  variable: "--font-chakra",
  weight: ["400", "600", "700"],
  subsets: ["latin"],
  display: "swap",
});

const pixel = VT323({
  variable: "--font-pixel",
  weight: "400",
  subsets: ["latin"],
  display: "swap",
});

const postcard = Barlow_Condensed({
  variable: "--font-postcard",
  weight: "900",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Itatiaia - Dona da Noite",
  description: "Player para gravações do programa Dona da Noite - Itatiaia",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#171b1e",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={`${inter.variable} ${chakra.variable} ${pixel.variable} ${postcard.variable}`}>
      <body className="antialiased min-h-screen">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
