"use client";
export function PrintButton() {
  return <button type="button" className="pn-btn pn-btn-secondary" onClick={() => window.print()}>Print or PDF</button>;
}
