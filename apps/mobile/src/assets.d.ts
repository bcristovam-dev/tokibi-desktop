/// Declaração mínima de ativos PNG importados via esbuild como Data URL no bundle mobile.
declare module "*.png" {
  const src: string;
  export default src;
}
