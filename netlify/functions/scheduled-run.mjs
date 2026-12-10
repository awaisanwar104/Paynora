// Netlify scheduled function: once an hour, ask the app to create recurring transactions that
// have come due and to charge automatic late fees. Scheduled functions only run on the
// published (production) deploy. Set CRON_SECRET in Netlify's environment variables; without
// it this does nothing, and recurring items are still created whenever someone opens the app.
export default async () => {
  const secret = process.env.CRON_SECRET;
  const base = process.env.URL;
  if (!secret || !base) {
    console.log("scheduled-run: CRON_SECRET or URL not set; skipping");
    return;
  }
  const res = await fetch(`${base}/api/cron/run`, { method: "POST", headers: { authorization: `Bearer ${secret}` } });
  console.log(`scheduled-run: ${res.status} ${await res.text()}`);
};

export const config = { schedule: "@hourly" };
