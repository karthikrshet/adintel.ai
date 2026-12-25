import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const config = [{ ignores: [".next/**", "out/**", "coverage/**", "next-env.d.ts"] }, ...next, ...typescript, {
  // After a login or logout the page is loaded anew on purpose: nothing of the person before may stay in memory.
  rules: { "@next/next/no-location-assign-relative-destination": "off" },
}];
export default config;
