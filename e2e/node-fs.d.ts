// This lab has no @types/node, and tsc checks e2e/ too. challenge.spec.ts reads the
// kit's programs from disk and needs only this one function.
declare module "node:fs" {
  export function readFileSync(path: URL, encoding: "utf8"): string;
}
