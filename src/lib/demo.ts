/** SEED_PASSWORD on the server is what turns demo mode on. Leave it unset in a real deployment. */
export const demoPassword = () => process.env.SEED_PASSWORD || null;

export const demoAccounts = [
  { user: "staff", name: "Prudent analyst", detail: "Prepares and publishes reports" },
  { user: "reviewer", name: "Prudent reviewer", detail: "Verifies a colleague's report" },
  { user: "investor.a", name: "Investor A", detail: "Funds Alpha and Horizon" },
  { user: "investor.b", name: "Investor B", detail: "Funds Meridian only" },
  { user: "alpha", name: "Alpha Commodities", detail: "Investee, sesame" },
  { user: "horizon", name: "Horizon Trading", detail: "Investee, soybeans" },
  { user: "meridian", name: "Meridian Minerals", detail: "Investee, lithium ore" },
] as const;
