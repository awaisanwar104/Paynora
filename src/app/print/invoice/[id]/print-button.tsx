"use client";
export function PrintButton() {
  return <button className="pn-btn pn-btn-primary" onClick={() => window.print()}>Print or save as PDF</button>;
}
