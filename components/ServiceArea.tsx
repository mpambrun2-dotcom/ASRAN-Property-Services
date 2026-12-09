"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { zoneLabel, type Zone } from "@/lib/zones";
import { dayLabel } from "./ZoneMap";

const ZoneMap = dynamic(() => import("./ZoneMap").then((m) => m.ZoneMap), {
  ssr: false,
  loading: () => <div className="zone-map zone-map-loading">Loading map</div>,
});

export function ServiceArea({ zones }: { zones: Zone[] }) {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <div className="area-grid">
      <ZoneMap zones={zones} height={720} selectedId={selected} onSelect={setSelected} />
      <ul className="zone-list" aria-label="Service zones">
        {zones.map((z) => (
          <li key={z.id}>
            <button type="button" className={selected === z.id ? "on" : ""} onClick={() => setSelected(selected === z.id ? null : z.id)} aria-pressed={selected === z.id}>
              <i style={{ background: z.color }} aria-hidden="true" />
              <span>
                <b>{zoneLabel(z)}</b>
                <small>{dayLabel(z.day)}</small>
                {z.description && <em>{z.description}</em>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
