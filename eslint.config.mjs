import next from "eslint-config-next/core-web-vitals";

const config = [
  ...next,
  { ignores: [".next/**", ".open-next/**", ".wrangler/**", "cloudflare-env.d.ts", "node_modules/**"] },
];

export default config;
