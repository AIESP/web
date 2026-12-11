# Mechanical mesh imports

The model importer runs locally in the browser. It does not upload models, fetch
dependencies, or execute a CAD conversion service. Supported inputs are:

| Input | Geometry and structure | Materials | Coordinates |
| --- | --- | --- | --- |
| GLB 2.0 | Static, dense triangle meshes; node hierarchy and authored transforms | Solid glTF PBR factors and vertex colors | Native metres, Y up |
| glTF 2.0 | Same as GLB; select local `.bin` dependencies together, or use base64 data buffers | Same as GLB | Native metres, Y up |
| STL | Binary or complete ASCII; ASCII solids become separate nodes | Binary VisCAM/Magics facet colors; ordinary STL has no material definition | Explicit source unit and up axis required |
| OBJ | Faces, concave planar polygons, negative indices, objects/groups, normals, UVs, vertex colors, smoothing groups | Select referenced local MTL files; solid diffuse/emissive/opacity/PBR factors | Explicit source unit and up axis required |

STL/OBJ source units are `mm`, `cm`, `m`, `in`, or `ft`; source up axes are
`x-up`, `y-up`, or `z-up`. Conversion preserves right-handed coordinates and
stores the resulting mesh in metres with Y up. It does not recenter assemblies
or guess dimensions from their bounding boxes. Legacy MTL Phong shininess is
approximated as PBR roughness; original MTL files remain available.

Textures, animations, skins, sparse arrays, glTF extensions/compression, OBJ
curves/surfaces, and non-planar OBJ polygons are explicit unsupported cases.
Export a static, uncompressed triangle mesh with solid materials first. A
successful import does not claim that a mesh provides CAD B-rep editing or a
physics collider; the assembly configuration defines physical bodies and mounts.

## Shared human and agent API

```js
const prepared = await prepareImportedMesh({
  file: mainFile,
  files: [mainFile, {file: localBuffer, path: 'buffers/part.bin'}],
  unit: 'mm',       // required for STL/OBJ; GLB/glTF always use native m/Y-up
  upAxis: 'z-up',   // required for STL/OBJ
  project, store,
  id: 'chassis', name: 'Chassis', signal,
});
controller.apply(prepared.operations);
```

`files` can contain `File` objects or `{file, path}` descriptors. Descriptors
retain directory structure; a plain multi-file selection can resolve an
unambiguous basename such as `part.bin` for `buffers/part.bin`. Only selected
files are eligible. URLs, absolute paths, encoded traversal, and parent segments
are rejected. An agent binds existing local project resources to these same
file descriptors rather than supplying arbitrary filesystem paths or URLs.

All validation and decoding precede preparation of project changes. The caller
applies the returned operations as one transaction after checking its project
context. Invalid input does not change the project. The store can retain an
unreferenced source blob when a later storage operation or context check fails;
this follows the existing source-asset retention policy.

The renderer continues to use one content-addressed `model-mesh` GLB resource.
Converted formats also retain their exact selected input bytes in local
`model-source` resources, referenced by
`model.source.original = {format, unit, axis, files:[{path, assetId}]}`.
Project ZIP export hashes and includes both canonical and original resources.
Removing the last model that references an input removes its project resource
reference; it does not erase source bytes from the local store.

Budgets: 64 selected files and 64 MiB total input; 64 MiB canonical GLB; 4 MiB
glTF JSON; 512 scene nodes, 32 hierarchy levels, 768 material draws, one million
rendered vertices, and 1.5 million triangles. An OBJ polygon has at most 256
vertices. Coordinates after conversion must fit the existing ±1000 m mesh
budget. Project ZIP retains its independent 128 MiB archive/expanded-size limit.

## SketchUp

Native `.skp` is not supported. No compatible local SKP converter is bundled.
Use an export format supported above. As checked on 2026-12-12, SketchUp's
official documentation describes:

- [Desktop GLB export](https://help.sketchup.com/en/sketchup/working-gltf-files):
  File → Export → 3D Model → GLTF Binary File. The AIESP static/solid-material
  restrictions still apply to the exported file.
- [STL export](https://help.sketchup.com/en/sketchup/importing-and-exporting-stl-files-3d-printing):
  binary/ASCII, source unit, and a Y/Z option. Match those settings in AIESP.
- [SketchUp for Web export](https://help.sketchup.com/en/sketchup-web/file-management):
  STL export is available; supported subscription exports also include OBJ.
  Web OBJ export creates a ZIP that must be extracted before selecting its OBJ
  and MTL files. This importer does not treat arbitrary CAD ZIP files as projects.
