import type { Config } from "@netlify/functions";

// Pays creators, books revenue, expands campaigns, closes finished ones, releases held earnings.
export default async () => {
  const res = await fetch(`${process.env.URL}/api/cron/settle`, { method: "POST", headers: { "x-cron-secret": process.env.CRON_SECRET ?? "" } });
  console.log("settlement", res.status, await res.text());
};

export const config: Config = { schedule: "*/10 * * * *" };
