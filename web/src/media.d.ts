/** Media files bundled by Vite: importing one gives its URL (small ones are inlined as data URLs). */
declare module "*.mp4" {
  const url: string;
  export default url;
}
