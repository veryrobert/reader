import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Reader",
    short_name: "Reader",
    description: "A personal reader that reads to you.",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f5f1",
    theme_color: "#f6f5f1",
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
    // Android: share a link straight into Reader.
    share_target: {
      action: "/",
      method: "GET",
      params: { title: "title", text: "text", url: "save" },
    },
  } as MetadataRoute.Manifest;
}
