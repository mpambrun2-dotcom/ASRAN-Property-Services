"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { Zone } from "@/lib/zones";

const ZoneMap = dynamic(() => import("./ZoneMap").then((m) => m.ZoneMap), {
  ssr: false,
  loading: () => <div className="zone-map zone-map-loading">Loading map</div>,
});

/** Public "Where we work": the map, then colour buttons; a colour opens its areas with a short description. */
export function ServiceArea({ zones }: { zones: Zone[] }) {
  const [colour, setColour] = useState<string | null>(null);
  const [area, setArea] = useState<string | null>(null);

  const groups = useMemo(() => {
    const out: { code: string; color: string; zones: Zone[] }[] = [];
    for (const z of zones) {
      const g = out.find((x) => x.code === z.code);
      if (g) g.zones.push(z);
      else out.push({ code: z.code, color: z.color, zones: [z] });
    }
    return out;
  }, [zones]);
  const open = groups.find((g) => g.code === colour) ?? null;

  function pickColour(code: string) {
    setArea(null);
    setColour(colour === code ? null : code);
  }
  function pickArea(id: string) {
    const z = zones.find((x) => x.id === id);
    if (!z) return;
    setColour(z.code);
    setArea(area === id ? null : id);
  }

  return (
    <div className="area-wrap">
      <ZoneMap zones={zones} height="min(64vh, 600px)" selectedId={area} highlightCode={colour} onSelect={pickArea} />
      <div className="colour-row" role="group" aria-label="Pick a colour to see its areas">
        {groups.map((g) => (
          <button key={g.code} type="button" className={`colour-btn${colour === g.code ? " on" : ""}`} onClick={() => pickColour(g.code)} aria-pressed={colour === g.code}>
            <i style={{ background: g.color }} aria-hidden="true" />
            <b>{g.code}</b>
            <small>{g.zones.length} areas</small>
          </button>
        ))}
      </div>
      {open ? (
        <ul className="area-cards" aria-label={`${open.code} areas`}>
          {open.zones.map((z) => (
            <li key={z.id}>
              <button type="button" className={area === z.id ? "on" : ""} onClick={() => pickArea(z.id)} aria-pressed={area === z.id} style={{ borderColor: z.color }}>
                <b>{z.name}</b>
                {z.description && <span>{z.description}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="area-hint">Tap a colour to see the areas it covers, or tap the map.</p>
      )}
    </div>
  );
}
