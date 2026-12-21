/** The little of Node this plugin uses: no package only for its types. */
declare module "node:fs/promises" {
  export function readFile(path: string, encoding: "utf8"): Promise<string>;
}
declare module "node:path" {
  export function join(...parts: string[]): string;
}
/** The app's version this was built with (build.mjs). */
declare const PLUGIN_VERSION: string;
declare const process: { argv: string[]; env: Record<string, string | undefined>; exit(code?: number): never };
