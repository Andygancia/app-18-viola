"use client";

import { useLayoutEffect } from "react";

// Several themed screens can be mounted at once (Next keeps recent routes alive, hidden).
let active = 0;

/**
 * Paints <body> with the VV18 background while a guest screen is visible, so overscroll
 * and short pages never flash white. Effects are torn down when Next hides a route with
 * <Activity>, so host pages visited afterwards get their light body back. CSS `:has()`
 * cannot do this: it would also match the hidden, still-mounted guest routes.
 */
export function VvBodyTheme() {
  useLayoutEffect(() => {
    active += 1;
    document.body.classList.add("vv-body");
    return () => {
      active -= 1;
      if (active === 0) document.body.classList.remove("vv-body");
    };
  }, []);
  return null;
}
