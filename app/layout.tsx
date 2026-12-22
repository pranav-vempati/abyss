import type { Metadata } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";
export const metadata: Metadata = {
  title: "Abyss — Ocean Depth Explorer",
  description: "Click the map or globe for ocean depth. Explore named seafloor features, measure a cross-section and export NOAA elevation samples.",
  icons: { icon: "/favicon.svg" },
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
