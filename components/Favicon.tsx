"use client";

import { useEffect, useState } from "react";

/** Shows a site's favicon only once it has actually loaded. */
export default function Favicon({ src, className }: { src?: string; className: string }) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    setOk(false);
    if (!src) return;
    const img = new Image();
    img.onload = () => img.naturalWidth > 1 && setOk(true);
    img.src = src;
  }, [src]);
  // eslint-disable-next-line @next/next/no-img-element
  return ok ? <img src={src} alt="" className={className} /> : null;
}
