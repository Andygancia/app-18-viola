"use client";

import { useLayoutEffect } from "react";

// Several themed screens can be mounted at once (Next keeps recent routes alive, hidden).
let active = 0;

/**
 * Paints <body> with the VV18 background while a themed screen (guest side or the host shell)
 * is visible, so overscroll and short pages never flash white. Effects are torn down when Next
 * hides a route with <Activity>, so an unthemed page visited afterwards gets the light body
 * back. CSS `:has()` cannot do this: it would also match hidden, still-mounted routes.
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
