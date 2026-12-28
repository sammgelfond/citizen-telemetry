/** Media files bundled by Vite: importing one gives its URL (small ones are inlined as data URLs). */
declare module "*.mp4" {
  const url: string;
  export default url;
}

/** Always inlined, whatever its size. */
declare module "*.mp4?inline" {
  const url: string;
  export default url;
}

/** Vite: the files of a pattern, each with its address in the build. */
interface ImportMeta {
  glob<T>(pattern: string, options: { eager: true; query: string; import: string }): Record<string, T>;
}
