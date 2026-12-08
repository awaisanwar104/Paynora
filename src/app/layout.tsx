import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Merriweather } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const merriweather = Merriweather({ variable: "--font-merriweather", subsets: ["latin"], weight: ["700", "900"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Paynora", template: "%s · Paynora" },
  description: "Calm, precise accounting for growing businesses.",
  icons: { icon: "/paynora-mark.svg", apple: "/icons/apple" },
  appleWebApp: { capable: true, title: "Paynora", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#0E1330" }, { media: "(prefers-color-scheme: dark)", color: "#0B0F24" }],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${merriweather.variable} ${jetbrains.variable} antialiased`}>
        {children}
      </body>
    </html>
  );
}
