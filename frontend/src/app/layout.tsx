import type { Metadata, Viewport } from "next";
import { Archivo, Geist_Mono, Mukta } from "next/font/google";
import { AuroraBackground } from "@/components/layout/aurora-background";
import { Providers } from "@/components/providers";
import "./globals.css";

const ui = Mukta({ variable: "--font-ui", subsets: ["latin", "devanagari"], weight: ["400", "500", "600", "700", "800"] });
const display = Archivo({ variable: "--font-display-face", subsets: ["latin"], axes: ["wdth"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Grindset — Grind smart.", template: "%s · Grindset" },
  description: "Practise DSA from every platform, track progress, and revise until it sticks.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#12151b" },
    { media: "(prefers-color-scheme: light)", color: "#f3f4f6" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning data-motion="on">
      <body className={`${ui.variable} ${display.variable} ${geistMono.variable} min-h-dvh antialiased`}>
        <Providers>
          <AuroraBackground />
          {children}
        </Providers>
      </body>
    </html>
  );
}
