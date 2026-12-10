"use client";

import { useMemo, useState } from "react";
import type { Settings } from "@/lib/config";
import { addDays, formatISO, isBookableDate, parseDate, prettyDate, todayInSask, weekday } from "@/lib/pricing";

export type CalendarAvailability = Pick<
  Settings,
  "calendarStart" | "calendarEnd" | "operatingDays" | "blackoutDates" | "dailyCapacity" | "maxCutsPerBooking" | "openingDay"
> & {
  dayLoad: Record<string, number>;
  /** Weekdays this customer's zone is serviced on. */ allowedDays?: number[];
  /** Homes this customer's zone can still add on each date (from the weekly planner). */ spots?: Record<string, number> | null;
  lockTime?: string;
};

function spotsLeft(date: string, a: CalendarAvailability) {
  if (a.spots) return a.spots[date] ?? 0;
  return Math.max(0, a.dailyCapacity - (a.dayLoad[date] ?? 0));
}

type DayState = "closed" | "full" | "filling" | "open";

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function dayState(date: string, a: CalendarAvailability): DayState {
  const settingsLike = { ...a } as unknown as Settings;
  if (!isBookableDate(date, settingsLike)) return "closed";
  if (a.allowedDays && !a.allowedDays.includes(weekday(date))) return "closed";
  const left = spotsLeft(date, a);
  if (left <= 0) return "full";
  if (left <= 6) return "filling";
  return "open";
}

function monthKey(date: string) {
  return date.slice(0, 7);
}

export function BookingCalendar({
  availability,
  selected,
  onChange,
}: {
  availability: CalendarAvailability;
  selected: string[];
  onChange: (dates: string[]) => void;
}) {
  const months = useMemo(() => {
    const out: string[] = [];
    let cursor = `${availability.calendarStart.slice(0, 7)}-01`;
    while (cursor.slice(0, 7) <= availability.calendarEnd.slice(0, 7)) {
      out.push(cursor.slice(0, 7));
      const d = parseDate(cursor);
      d.setUTCMonth(d.getUTCMonth() + 1);
      cursor = formatISO(d);
    }
    return out;
  }, [availability.calendarStart, availability.calendarEnd]);

  const firstUseful = useMemo(() => {
    const today = todayInSask();
    const idx = months.findIndex((m) => m >= monthKey(today));
    return idx === -1 ? 0 : idx;
  }, [months]);

  const [monthIdx, setMonthIdx] = useState(firstUseful);
  const [weeks, setWeeks] = useState(8);
  const [message, setMessage] = useState<string | null>(null);
  const month = months[Math.min(monthIdx, months.length - 1)];

  const cells = useMemo(() => {
    const first = `${month}-01`;
    const startPad = weekday(first);
    const out: (string | null)[] = Array.from({ length: startPad }, () => null);
    let d = first;
    while (d.slice(0, 7) === month) {
      out.push(d);
      d = addDays(d, 1);
    }
    return out;
  }, [month]);

  const max = availability.maxCutsPerBooking;

  function toggle(date: string) {
    setMessage(null);
    if (selected.includes(date)) {
      onChange(selected.filter((d) => d !== date));
      return;
    }
    if (selected.length >= max) {
      setMessage(`You can book up to ${max} cuts at a time.`);
      return;
    }
    onChange([...selected, date].sort());
  }

  function fillWeekly() {
    setMessage(null);
    const start = [...selected].sort()[0];
    if (!start) {
      setMessage("Tap your first cut day on the calendar, then use this to repeat it weekly.");
      return;
    }
    const next = new Set([start]);
    const skipped: string[] = [];
    let d = start;
    let guard = 0;
    while (next.size < Math.min(weeks, max) && guard < 60) {
      d = addDays(d, 7);
      guard++;
      if (d > availability.calendarEnd) break;
      const state = dayState(d, availability);
      if (state === "open" || state === "filling") next.add(d);
      else skipped.push(d);
    }
    onChange([...next].sort());
    const dayName = DOW[weekday(start)];
    setMessage(
      `Booked every ${dayName} for ${next.size} week${next.size === 1 ? "" : "s"}.` +
        (skipped.length ? ` Skipped ${skipped.length} full or closed day(s): ${skipped.map((s) => prettyDate(s)).join(", ")}.` : ""),
    );
  }

  const monthLabel = parseDate(`${month}-01`).toLocaleDateString("en-CA", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <div>
      <div className="cal-top">
        <h3>{monthLabel}</h3>
        <div className="cal-nav">
          <button type="button" aria-label="Previous month" disabled={monthIdx <= 0} onClick={() => setMonthIdx((i) => i - 1)}>
            ‹
          </button>
          <button type="button" aria-label="Next month" disabled={monthIdx >= months.length - 1} onClick={() => setMonthIdx((i) => i + 1)}>
            ›
          </button>
        </div>
      </div>
      <div className="cal" role="grid" aria-label={`Available cut days in ${monthLabel}`}>
        {DOW.map((d) => (
          <div className="dow" key={d}>
            {d}
          </div>
        ))}
        {cells.map((date, i) => {
          if (!date) return <div className="day blank" key={`b${i}`} />;
          const state = dayState(date, availability);
          const isSel = selected.includes(date);
          const left = spotsLeft(date, availability);
          const disabled = !isSel && (state === "closed" || state === "full");
          const label =
            state === "closed" ? "" : state === "full" ? "Full" : isSel ? "Selected" : state === "filling" ? `${left} left` : "Open";
          return (
            <button
              type="button"
              key={date}
              className={`day ${isSel ? "sel" : state}`}
              disabled={disabled}
              aria-pressed={isSel}
              aria-label={`${prettyDate(date, { weekday: "long", month: "long" })}: ${state === "closed" ? "not available" : label}`}
              onClick={() => toggle(date)}
            >
              <span className="d">{Number(date.slice(8))}</span>
              <span className="s">{label}</span>
            </button>
          );
        })}
      </div>
      <div className="legend" aria-hidden="true">
        <span>
          <i style={{ background: "var(--ok-bg)", border: "1px solid #bfe0c8" }} /> Open
        </span>
        <span>
          <i style={{ background: "var(--warn-bg)", border: "1px solid #f0d59c" }} /> Filling up
        </span>
        <span>
          <i style={{ background: "var(--full-bg)" }} /> Full
        </span>
        <span>
          <i style={{ background: "var(--stripes)", border: "1px solid var(--gold)" }} /> Your picks
        </span>
        <span>
          <i style={{ background: "transparent", border: "1px solid var(--line)" }} /> No service
        </span>
      </div>
      <div className="quick">
        <strong>Weekly cuts?</strong>
        <span>Repeat my first day for</span>
        <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} aria-label="Number of weeks">
          {[2, 4, 6, 8, 10, 12, 16, 20, 24].filter((n) => n <= max).map((n) => (
            <option key={n} value={n}>
              {n} weeks
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-dark btn-sm" onClick={fillWeekly}>
          Repeat weekly
        </button>
        {selected.length > 0 && (
          <button type="button" className="btn btn-line btn-sm" onClick={() => onChange([])}>
            Clear all
          </button>
        )}
      </div>
      {message && (
        <p className="note" role="status" style={{ marginTop: 10 }}>
          {message}
        </p>
      )}
      {selected.length > 0 && (
        <div className="chips" aria-label="Selected dates">
          {selected.map((d) => (
            <span className="chip" key={d}>
              {prettyDate(d)}
              <button type="button" aria-label={`Remove ${prettyDate(d)}`} onClick={() => toggle(d)}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
