import type { Metadata } from "next";
import { DM_Serif_Display, Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import SmoothScrolling from "@/components/SmoothScrolling";
import SessionProvider from "@/components/SessionProvider";
import { LanguageProvider } from "@/context/LanguageContext";

const dmSerif = DM_Serif_Display({
  variable: "--font-serif",
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
});

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: {
    default: "FieldMind — Satellite Intelligence for Every Farm",
    template: "%s | FieldMind",
  },
  description:
    "FieldMind fuses satellite imagery, weather, soil, crop calendars, and market data into actionable intelligence for every acre of Indian farmland.",
  keywords: [
    "agriculture", "satellite imagery", "NDVI", "crop health", "farm intelligence",
    "soil analysis", "yield forecast", "Indian farming", "precision agriculture",
  ],
  authors: [{ name: "FieldMind" }],
  creator: "FieldMind",
  metadataBase: new URL("https://fieldmind.upnest.app"),
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: "https://fieldmind.upnest.app",
    siteName: "FieldMind",
    title: "FieldMind — Satellite Intelligence for Every Farm",
    description:
      "Satellite imagery, weather, soil & market data fused into actionable intelligence for Indian farmland.",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "FieldMind — Satellite Intelligence for Every Farm" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "FieldMind — Satellite Intelligence for Every Farm",
    description:
      "Satellite imagery, weather, soil & market data fused into actionable intelligence for Indian farmland.",
    images: ["/og-image.png"],
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/icon.svg" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <meta name="theme-color" content="#072A1F" />
      </head>
      <body className={`${dmSerif.variable} ${plusJakarta.variable} ${jetbrainsMono.variable} antialiased`}>
        <SessionProvider>
          <LanguageProvider>
            <SmoothScrolling>{children}</SmoothScrolling>
          </LanguageProvider>
        </SessionProvider>
      </body>
    </html>
  );
}

