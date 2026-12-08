import { ImageResponse } from "next/og";

/** App icons drawn from the logo mark, at the sizes phones ask for. */
export function generateStaticParams() {
  return [{ size: "192" }, { size: "512" }, { size: "maskable" }, { size: "apple" }];
}

export async function GET(_: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size } = await params;
  const px = size === "192" ? 192 : size === "apple" ? 180 : 512;
  // Maskable and Apple icons are cropped by the phone, so they get a full-bleed background and a smaller mark.
  const bleed = size === "maskable" || size === "apple";
  const mark = Math.round(px * (bleed ? 0.62 : 1));
  return new ImageResponse(
    (
      <div style={{ width: px, height: px, display: "flex", alignItems: "center", justifyContent: "center", background: bleed ? "#3B3FD8" : "transparent" }}>
        <svg width={mark} height={mark} viewBox="0 0 64 64">
          {!bleed && <rect width="64" height="64" rx="16" fill="#3B3FD8" />}
          <path d="M16 44c8 0 10-8 16-14s10-8 16-8" fill="none" stroke="#14C8A0" strokeWidth="6" strokeLinecap="round" />
          <path d="M40 16h10v10" fill="none" stroke="#14C8A0" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    ),
    { width: px, height: px },
  );
}
