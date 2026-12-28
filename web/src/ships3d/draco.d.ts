/** What shapeWorker.ts uses of Google's Draco decoder, which has no types of its own. */
declare module "draco3dgltf/draco_decoder_gltf_nodejs.js" {
  type Attribute = object;
  type Mesh = { num_points(): number; num_faces(): number };
  type Buffer = { Init(data: Int8Array, length: number): void };
  type Decoder = {
    DecodeBufferToMesh(buffer: Buffer, mesh: Mesh): { ok(): boolean; error_msg(): string };
    GetAttributeByUniqueId(mesh: Mesh, id: number): Attribute;
    GetAttributeDataArrayForAllPoints(mesh: Mesh, attribute: Attribute, type: number, bytes: number, place: number): boolean;
    GetTrianglesUInt32Array(mesh: Mesh, bytes: number, place: number): boolean;
  };
  type Draco = {
    DecoderBuffer: new () => Buffer;
    Decoder: new () => Decoder;
    Mesh: new () => Mesh;
    DT_FLOAT32: number;
    HEAPF32: Float32Array;
    _malloc(bytes: number): number;
    _free(place: number): void;
  };
  export default function createDecoder(options: { wasmBinary: ArrayBuffer }): Promise<Draco>;
}
declare module "*.wasm?url" {
  const url: string;
  export default url;
}
