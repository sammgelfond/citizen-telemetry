/** Makes the light shape of one ship away from the page's own thread, then ends (holo.ts): a few seconds, once per ship. */
import createDecoder from "draco3dgltf/draco_decoder_gltf_nodejs.js";
import decoderCode from "draco3dgltf/draco_decoder_gltf.wasm?url";
import { MeshoptEncoder } from "meshoptimizer/encoder";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import { shapeOf, type Mesh } from "./shape";

type Primitive = { extensions: { KHR_draco_mesh_compression: { bufferView: number; attributes: { POSITION: number; NORMAL: number } } } };
type Model = {
  nodes: { mesh?: number }[];
  meshes: { primitives: Primitive[] }[];
  bufferViews: { byteOffset?: number; byteLength: number }[];
};

/** The meshes of a .glb file packed with Draco, as FleetYards' "holo lite" models are. */
async function meshesOf(file: ArrayBuffer): Promise<Mesh[]> {
  const head = new DataView(file);
  const length = head.getUint32(12, true);
  const model = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, length))) as Model;
  const data = 28 + length;
  const wasmBinary = await (await fetch(decoderCode)).arrayBuffer();
  const draco = await createDecoder({ wasmBinary });
  return model.nodes.flatMap(({ mesh }) => (mesh === undefined ? [] : model.meshes[mesh].primitives)).map((primitive) => {
    const packed = primitive.extensions.KHR_draco_mesh_compression;
    const view = model.bufferViews[packed.bufferView];
    const buffer = new draco.DecoderBuffer();
    buffer.Init(new Int8Array(file, data + (view.byteOffset ?? 0), view.byteLength), view.byteLength);
    const decoder = new draco.Decoder();
    const mesh = new draco.Mesh();
    const status = decoder.DecodeBufferToMesh(buffer, mesh);
    if (!status.ok()) throw new Error(status.error_msg());
    const read = (attribute: number) => {
      const size = mesh.num_points() * 3;
      const place = draco._malloc(size * 4);
      decoder.GetAttributeDataArrayForAllPoints(mesh, decoder.GetAttributeByUniqueId(mesh, attribute), draco.DT_FLOAT32, size * 4, place);
      const values = new Float32Array(draco.HEAPF32.buffer, place, size).slice();
      draco._free(place);
      return values;
    };
    const size = mesh.num_faces() * 3;
    const place = draco._malloc(size * 4);
    decoder.GetTrianglesUInt32Array(mesh, size * 4, place);
    const corners = new Uint32Array(draco.HEAPF32.buffer, place, size).slice();
    draco._free(place);
    return { points: read(packed.attributes.POSITION), normals: read(packed.attributes.NORMAL), corners };
  });
}

async function make(file: ArrayBuffer): Promise<ArrayBuffer | null> {
  const [parts] = await Promise.all([meshesOf(file), MeshoptSimplifier.ready, MeshoptEncoder.ready]);
  return shapeOf(parts, {
    simplify: ({ points, normals, corners }, triangles) =>
      MeshoptSimplifier.simplifyWithAttributes(corners, points, 3, normals, 3, [1, 1, 1], null, triangles * 3, 0.004, ["Prune", "Permissive"])[0],
    reorder: (corners) => MeshoptEncoder.reorderMesh(corners, true, true)
  });
}

self.onmessage = async ({ data }: MessageEvent<ArrayBuffer>) => {
  const shape = await make(data).catch(() => null);
  self.postMessage(shape, { transfer: shape ? [shape] : [] });
};
