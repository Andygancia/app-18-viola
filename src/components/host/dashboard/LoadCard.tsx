"use client";

import { useEffect, useRef, useState } from "react";
import {
  dbStatus,
  nextSamples,
  serverStatus,
  type LoadSample,
  type LoadStatus,
} from "@/lib/host/load";
import { Sparkline } from "./Sparkline";

const INTERVAL_MS = 10_000;
const TIMEOUT_MS = 8_000;

function statusClass(s: LoadStatus): string {
  if (s === "Normale") return "text-vv-ok";
  if (s === "Sotto sforzo") return "text-vv-warn";
  return "text-vv-ko";
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function sample(): Promise<Omit<LoadSample, "qps">> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const t = Date.now();
  const fail = {
    t,
    ok: false,
    serverMs: null,
    dbClients: null,
    dbMax: null,
    dbActive: null,
    xact: null,
  };
  try {
    const started = performance.now();
    const res = await fetch("/api/host/load", {
      cache: "no-store",
      signal: ctrl.signal,
    });
    if (!res.ok) return fail;
    const j = await res.json();
    const serverMs = Math.round(performance.now() - started);
    return {
      t,
      ok: true,
      serverMs,
      dbClients: num(j?.dbClients),
      dbMax: num(j?.dbMax),
      dbActive: num(j?.dbActive),
      xact: num(j?.xact),
    };
  } catch {
    return fail;
  } finally {
    clearTimeout(timer);
  }
}

export function LoadCard() {
  const [samples, setSamples] = useState<LoadSample[]>([]);
  const inFlight = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function tick() {
      if (document.visibilityState === "hidden" || inFlight.current) return;
      inFlight.current = true;
      try {
        const s = await sample();
        if (!cancelled) setSamples((prev) => nextSamples(prev, s));
      } finally {
        inFlight.current = false;
      }
    }

    function onVisible() {
      if (document.visibilityState === "visible") void tick();
    }

    void tick();
    const id = setInterval(() => void tick(), INTERVAL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const last = samples[samples.length - 1];
  const dbSt = dbStatus(last?.dbClients ?? null, last?.dbMax ?? null);
  const srvSt = serverStatus(last ? last.serverMs : null);
  const dbMax = last?.dbMax ?? undefined;

  // The dashboard Card around it supplies the "Carico" heading.
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm text-vv-text">Database</span>
          <span className={`text-sm font-medium ${last ? statusClass(dbSt) : "text-vv-text2"}`}>
            {last ? dbSt : "In attesa"}
          </span>
        </div>
        <div className="text-xs text-vv-text2">
          {last?.dbClients != null && last.dbMax != null
            ? `${last.dbClients}/${last.dbMax} connessioni`
            : "Connessioni non disponibili"}
          {last?.dbActive != null && ` · ${last.dbActive} attive`}
          {last?.qps != null && ` · ${last.qps.toFixed(1)} query/s`}
        </div>
        <Sparkline
          values={samples.map((s) => s.dbClients)}
          max={dbMax}
          label="Andamento connessioni al database"
        />
      </div>

      <div className="space-y-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm text-vv-text">Server</span>
          <span className={`text-sm font-medium ${last ? statusClass(srvSt) : "text-vv-text2"}`}>
            {last ? srvSt : "In attesa"}
          </span>
        </div>
        <div className="text-xs text-vv-text2">
          {last?.serverMs != null
            ? `${last.serverMs} ms`
            : "Tempo di risposta non disponibile"}
        </div>
        <Sparkline
          values={samples.map((s) => s.serverMs)}
          label="Andamento tempo di risposta del server"
        />
      </div>
    </div>
  );
}
