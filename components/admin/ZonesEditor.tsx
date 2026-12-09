"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { DEFAULT_ZONES, MAP_CENTER, ZONE_COLORS, zoneLabel, type Zone } from "@/lib/zones";

const ZoneMap = dynamic(() => import("../ZoneMap").then((m) => m.ZoneMap), {
  ssr: false,
  loading: () => <div className="zone-map zone-map-loading">Loading map</div>,
});

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function ZonesEditor({ initial, onSaved }: { initial: Zone[]; onSaved: () => void }) {
  const [zones, setZones] = useState<Zone[]>(initial);
  const [selected, setSelected] = useState<string | null>(initial[0]?.id ?? null);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const update = (next: Zone[]) => {
    setZones(next);
    setDirty(true);
    setMsg(null);
  };
  const patch = (id: string, change: Partial<Zone>) => update(zones.map((z) => (z.id === id ? { ...z, ...change } : z)));

  function addZone() {
    const id = `zone-${Date.now().toString(36)}`;
    const [lat, lng] = MAP_CENTER;
    const d = 0.008;
    const zone: Zone = {
      id,
      code: `Zone ${zones.length + 1}`,
      name: `New zone ${zones.length + 1}`,
      color: ZONE_COLORS[zones.length % ZONE_COLORS.length],
      day: null,
      description: "",
      points: [
        [lat + d, lng - d * 1.6],
        [lat + d, lng + d * 1.6],
        [lat - d, lng + d * 1.6],
        [lat - d, lng - d * 1.6],
      ],
    };
    update([...zones, zone]);
    setSelected(id);
  }

  async function save() {
    const res = await fetch("/api/admin/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ zones }) });
    const json = (await res.json()) as { error?: string };
    if (res.ok) {
      setDirty(false);
      setMsg("Zones saved. The map on the website updated.");
      onSaved();
    } else setMsg(json.error ?? "Couldn't save the zones.");
  }

  const current = zones.find((z) => z.id === selected) ?? null;

  return (
    <div className="zones-editor">
      <div className="panel" style={{ padding: 18 }}>
        <p className="note" style={{ marginTop: 0 }}>
          Pick a zone, then drag its corner points to fit the homes on the satellite view. Drag the middle of a line to add a corner. Drag the whole shape to move
          it. Zoom with the scroll wheel.
        </p>
        <ZoneMap zones={zones} height={620} editable selectedId={selected} onSelect={setSelected} onChange={update} />
      </div>
      <aside className="panel zones-side">
        <div className="toolbar" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Zones</h2>
          <button className="btn btn-line btn-sm" onClick={addZone}>
            Add zone
          </button>
        </div>
        <ul className="zone-list compact">
          {zones.map((z) => (
            <li key={z.id}>
              <button type="button" className={selected === z.id ? "on" : ""} onClick={() => setSelected(z.id)}>
                <i style={{ background: z.color }} />
                <span>
                  <b>{zoneLabel(z)}</b>
                  <small>
                    {z.day === null ? "By appointment" : `${DAYS[z.day]}s`}
                    {typeof z.homeEstimate === "number" ? `, about ${z.homeEstimate} homes` : ""}
                  </small>
                </span>
              </button>
            </li>
          ))}
        </ul>

        {current && (
          <div className="zone-form">
            <div className="field">
              <label htmlFor="zcode">Colour name customers pick (e.g. Red, Yellow 4)</label>
              <input id="zcode" type="text" value={current.code} onChange={(e) => patch(current.id, { code: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="zname">Area name</label>
              <input id="zname" type="text" value={current.name} onChange={(e) => patch(current.id, { name: e.target.value })} />
            </div>
            <div className="field">
              <span className="label">Colour</span>
              <div className="swatches">
                {ZONE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Colour ${c}`}
                    aria-pressed={current.color === c}
                    className={current.color === c ? "on" : ""}
                    style={{ background: c }}
                    onClick={() => patch(current.id, { color: c })}
                  />
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="zday">Service day</label>
              <select id="zday" value={current.day ?? ""} onChange={(e) => patch(current.id, { day: e.target.value === "" ? null : Number(e.target.value) })}>
                <option value="">By appointment</option>
                {DAYS.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="zhomes">Homes in this zone (your estimate)</label>
              <input
                id="zhomes"
                type="number"
                min={0}
                value={current.homeEstimate ?? ""}
                onChange={(e) => patch(current.id, { homeEstimate: e.target.value === "" ? undefined : Number(e.target.value) })}
              />
            </div>
            <div className="field">
              <label htmlFor="zdesc">Description for customers</label>
              <input id="zdesc" type="text" value={current.description} onChange={(e) => patch(current.id, { description: e.target.value })} />
            </div>
            <button
              type="button"
              className="btn btn-line btn-sm"
              style={{ color: "var(--full)" }}
              disabled={zones.length <= 1}
              onClick={() => {
                if (!confirm(`Delete the zone "${current.name}"?`)) return;
                const rest = zones.filter((z) => z.id !== current.id);
                update(rest);
                setSelected(rest[0]?.id ?? null);
              }}
            >
              Delete this zone
            </button>
          </div>
        )}

        <div className="actions" style={{ alignItems: "center" }}>
          <button
            type="button"
            className="btn btn-line btn-sm"
            onClick={() => {
              if (confirm("Put the zones back to the original draft? Your changes will be lost when you save.")) {
                update(structuredClone(DEFAULT_ZONES));
                setSelected(DEFAULT_ZONES[0].id);
              }
            }}
          >
            Reset to draft
          </button>
          <button type="button" className="btn btn-gold" onClick={save} disabled={!dirty}>
            {dirty ? "Save zones" : "Saved"}
          </button>
        </div>
        {msg && <p className="note">{msg}</p>}
      </aside>
    </div>
  );
}
