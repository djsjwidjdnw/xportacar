// RoRo destination ports with transit days — the seeded list (migration 004)
// that the buyer UI falls back to until the live `shipping_rates` table answers.
// Plain data, no "use client", so server components (the home page's port
// badge) and the client shipping module (lib/shipping.ts) share one list.

export const RORO_PORTS = [
  { routeKey: "roro_hamburg",     port: "Hamburg",     daysMin: 28, daysMax: 35, sort: 10 },
  { routeKey: "roro_rotterdam",   port: "Rotterdam",   daysMin: 25, daysMax: 30, sort: 11 },
  { routeKey: "roro_bremerhaven", port: "Bremerhaven", daysMin: 28, daysMax: 35, sort: 12 },
  { routeKey: "roro_antwerp",     port: "Antwerp",     daysMin: 25, daysMax: 32, sort: 13 },
  { routeKey: "roro_genoa",       port: "Genoa",       daysMin: 20, daysMax: 25, sort: 14 },
  { routeKey: "roro_barcelona",   port: "Barcelona",   daysMin: 22, daysMax: 28, sort: 15 },
] as const;
