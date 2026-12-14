import { ImageResponse } from "next/og";

// iPhone launch screens: plain black or white, which the loader then eases into the app's own background.
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const width = Math.min(1400, Math.max(300, Number(q.get("w")) || 1179));
  const height = Math.min(3000, Math.max(600, Number(q.get("h")) || 2556));
  const dark = q.get("dark") === "1";
  return new ImageResponse(<div style={{ width: "100%", height: "100%", background: dark ? "#000000" : "#ffffff" }} />, {
    width,
    height,
    headers: { "cache-control": "public, max-age=31536000, immutable" },
  });
}
