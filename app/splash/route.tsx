import { ImageResponse } from "next/og";

// iPhone launch screens: a plain page in the app's background colour, so opening from the home screen
// goes straight from this to the loading bars with no white flash.
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const width = Math.min(1400, Math.max(300, Number(q.get("w")) || 1179));
  const height = Math.min(3000, Math.max(600, Number(q.get("h")) || 2556));
  const dark = q.get("dark") === "1";
  return new ImageResponse(<div style={{ width: "100%", height: "100%", background: dark ? "#0f0f0e" : "#f6f5f1" }} />, {
    width,
    height,
    headers: { "cache-control": "public, max-age=31536000, immutable" },
  });
}
