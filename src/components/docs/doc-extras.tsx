"use client";
// Fields shared by document forms: class and location tags, and the exchange rate for foreign contacts.

export type Opt = { id: string; label: string };
export type Tags = { classId: string; locationId: string };
export type SavedRates = Record<string, { rate: string; date: string }>;

export function TagFields({ classes, locations, value, onChange }: { classes: Opt[]; locations: Opt[]; value: Tags; onChange: (v: Tags) => void }) {
  return (
    <>
      {classes.length > 0 && (
        <div>
          <label className="pn-label" htmlFor="classId">Class <span className="font-normal text-muted">(optional)</span></label>
          <select className="pn-input" id="classId" value={value.classId} onChange={(e) => onChange({ ...value, classId: e.target.value })}>
            <option value="">No class</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
      )}
      {locations.length > 0 && (
        <div>
          <label className="pn-label" htmlFor="locationId">Location <span className="font-normal text-muted">(optional)</span></label>
          <select className="pn-input" id="locationId" value={value.locationId} onChange={(e) => onChange({ ...value, locationId: e.target.value })}>
            <option value="">No location</option>
            {locations.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
      )}
    </>
  );
}

/** Rate field for a foreign-currency document: blank uses the latest saved rate on or before the date. */
export function FxField({ currency, home, saved, value, onChange }: { currency: string; home: string; saved: SavedRates; value: string; onChange: (v: string) => void }) {
  const s = saved[currency];
  return (
    <div>
      <label className="pn-label" htmlFor="fxRate">Exchange rate</label>
      <input className="pn-input text-right" id="fxRate" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder={s?.rate ?? "e.g. 1.0850"} />
      <p className="pn-hint">{home} for 1 {currency}. {s ? `Blank uses the saved rate (${s.rate} on ${s.date}).` : "No saved rate yet: type one, or add rates in Settings → Currencies."}</p>
    </div>
  );
}
