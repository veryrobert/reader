"use client";

import { motion, type HTMLMotionProps } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";

// Pictures already shown once in this visit, so they appear at once next time rather than fading again.
const seen = new Set<string>();
// Pictures that failed to load: their frame (`img-frame`) hides rather than stay an empty grey box.
const failed = new Set<string>();

/**
 * A picture that fades in from a soft blur the first time it loads, over the grey of its frame, instead
 * of appearing line by line. Off-screen ones wait until they're near (lazy), and decode off the main
 * thread. Inside a box that grows from a thumbnail, `layout` keeps it from stretching as it grows.
 */
export default function Img({ className = "", onLoad, onError, loading = "lazy", src, ...rest }: HTMLMotionProps<"img">) {
  const ref = useRef<HTMLImageElement>(null);
  const key = typeof src === "string" ? src : "";
  const [ready, setReady] = useState(() => seen.has(key));
  const [bad, setBad] = useState(() => failed.has(key));
  useLayoutEffect(() => {
    if (seen.has(key)) return setReady(true);
    if (ref.current?.complete && ref.current.naturalWidth) {
      seen.add(key);
      setReady(true);
    }
  }, [key]);
  return (
    <motion.img
      ref={ref}
      src={src}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      data-failed={bad || undefined}
      onError={(e) => {
        failed.add(key);
        setBad(true);
        onError?.(e);
      }}
      onLoad={(e) => {
        seen.add(key);
        setReady(true);
        onLoad?.(e);
      }}
      className={`transition-[opacity,filter] duration-500 ease-out ${ready ? "opacity-100 blur-0" : "opacity-0 blur-md"} ${className}`}
      {...rest}
    />
  );
}
