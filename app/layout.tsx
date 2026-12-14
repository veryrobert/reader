import { DISPLAY_SCRIPT } from "@/lib/display";
import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Reader",
  description: "A personal reader that reads to you.",
  appleWebApp: { capable: true, title: "Reader", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f5f1" },
    { media: "(prefers-color-scheme: dark)", color: "#0f0f0e" },
  ],
};

// Portrait iPhone screens: CSS width, height and pixel ratio.
const SCREENS = [
  [440, 956, 3],
  [402, 874, 3],
  [430, 932, 3],
  [420, 912, 3],
  [393, 852, 3],
  [428, 926, 3],
  [390, 844, 3],
  [375, 812, 3],
  [414, 896, 2],
  [375, 667, 2],
];

// The page colour before the stylesheet arrives, so nothing flashes on open.
const FIRST_PAINT = `html,body{background:#f6f5f1}@media (prefers-color-scheme:dark){html:not([data-theme=light]):not([data-theme=sepia]),html:not([data-theme=light]):not([data-theme=sepia]) body{background:#0f0f0e}}html[data-theme=dark],html[data-theme=dark] body{background:#0f0f0e}html[data-theme=sepia],html[data-theme=sepia] body{background:#f3ebdb}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: DISPLAY_SCRIPT }} />
        <style dangerouslySetInnerHTML={{ __html: FIRST_PAINT }} />
        {SCREENS.flatMap(([w, h, r]) =>
          [false, true].map((dark) => (
            <link
              key={`${w}-${h}-${dark}`}
              rel="apple-touch-startup-image"
              media={`screen and (device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait) and (prefers-color-scheme: ${dark ? "dark" : "light"})`}
              href={`/splash?w=${w * r}&h=${h * r}${dark ? "&dark=1" : ""}`}
            />
          )),
        )}
      </head>
      <body>{children}</body>
    </html>
  );
}
