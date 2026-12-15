"use client";

import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react";

/**
 * A picture that fades in from a soft blur once it has loaded, over the grey of its frame, instead of
 * appearing line by line. Off-screen ones wait until they're near (lazy), and decode off the main thread.
 * One already in the browser's cache shows at once.
 */
export default function Img({ className = "", onLoad, loading = "lazy", ...rest }: ImgHTMLAttributes<HTMLImageElement>) {
  const ref = useRef<HTMLImageElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ref.current?.complete && ref.current.naturalWidth) setReady(true);
  }, [rest.src]);
  return (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    <img
      ref={ref}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={(e) => {
        setReady(true);
        onLoad?.(e);
      }}
      className={`transition-[opacity,filter,transform] duration-500 ease-out ${ready ? "scale-100 opacity-100 blur-0" : "scale-[1.03] opacity-0 blur-md"} ${className}`}
      {...rest}
    />
  );
}
