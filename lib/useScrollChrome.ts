"use client";

import { useEffect } from "react";

/**
 * The bars and player follow your scrolling: scroll down and they fade away, scroll up and they come back.
 * They're always shown near the top and the end of the page. Only scrolling you do counts, not the page
 * moving itself to follow the voice.
 */
export function useScrollChrome() {
  useEffect(() => {
    const root = document.documentElement;
    let lastY = window.scrollY;
    let touched = 0;
    let current = "";
    // Written only when it changes: a change to the page's root restyles the whole document.
    const set = (shown: boolean) => {
      const next = shown ? "shown" : "hidden";
      if (next !== current) root.dataset.chrome = current = next;
    };
    const onTouch = () => (touched = Date.now());
    const onScroll = () => {
      const y = window.scrollY;
      const nearEnd = y + window.innerHeight > root.scrollHeight - 120;
      if (y < 60 || nearEnd) set(true);
      else if (Date.now() - touched < 1200) {
        if (y > lastY + 8) set(false);
        else if (y < lastY - 8) set(true);
      }
      lastY = y;
    };
    set(true);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("touchmove", onTouch, { passive: true });
    window.addEventListener("wheel", onTouch, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("touchmove", onTouch);
      window.removeEventListener("wheel", onTouch);
      root.dataset.chrome = "shown";
    };
  }, []);
}
