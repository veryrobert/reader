import type { Metadata } from "next";
import App from "@/components/App";
import { DEMO_META } from "@/lib/demo";

export const metadata: Metadata = {
  title: "Reader demo",
  description: "A personal read-later app that reads articles aloud. Sample articles, nothing saved.",
  robots: { index: true, follow: true },
};

// Public: no sign-in, no storage, no Google calls.
export default function Demo() {
  return <App initialArticles={DEMO_META} demo />;
}
