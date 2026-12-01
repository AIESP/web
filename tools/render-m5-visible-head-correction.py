#!/usr/bin/env python3
"""Affected rear and source-visible metal-head camera review; complete actual scene unchanged. Texture preparation or independent Blender CPU review.

python3 render-accessory-review.py --prepare INPUT_DIR
blender --background --threads 2 --python render-accessory-review.py -- --input INPUT_DIR --output OUTPUT_DIR [--ids id,id] [--size 512] [--samples 12]

This preserves exported mesh/UV/assembly. Blender shading, transparency and
lighting are independent approximations, not proof of WebGL or browser behavior.
"""
import argparse, json, math, re, sys
from pathlib import Path


def prepare(folder):
    from PIL import Image, ImageDraw, ImageFont
    textures = folder / 'textures'
    textures.mkdir(exist_ok=True)
    for path in folder.glob('m5stack-*.json'):
        scene = json.loads(path.read_text())
        for texture in scene['textures']:
            target = textures / (texture['id'] + '.png')
            if 'sourceFile' in texture:
                Image.open(texture['sourceFile']).convert('RGBA').save(target)
            else:
                canvas = texture['canvas']
                image = Image.new('RGBA', (canvas['width'], canvas['height']), (0, 0, 0, 0))
                draw = ImageDraw.Draw(image)
                for command in canvas['commands']:
                    color = command.get('fillStyle', '#000000')
                    if command['type'] == 'fillRect':
                        draw.rectangle([command['x'], command['y'], command['x']+command['w'], command['y']+command['h']], fill=color)
                    elif command['type'] == 'fillText':
                        size = int(re.search(r'(\d+)px', command['font'])[1])
                        font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf', size)
                        anchor = {'center': 'm', 'right': 'r'}.get(command['textAlign'], 'l') + ('m' if command['textBaseline'] == 'middle' else 's')
                        # The platform uses browser monospace. This CPU font is
                        # an explicit substitution, not a pixel-identical canvas.
                        draw.text((command['x'], command['y']), command['text'], font=font, anchor=anchor, fill=color)
                image.save(target)


if '--prepare' in sys.argv:
    prepare(Path(sys.argv[sys.argv.index('--prepare')+1]))
    raise SystemExit(0)

import bpy
from mathutils import Matrix, Vector
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--input', type=Path, required=True)
parser.add_argument('--output', type=Path, required=True)
parser.add_argument('--ids', default='')
parser.add_argument('--size', type=int, default=512)
parser.add_argument('--samples', type=int, default=12)
parser.add_argument('--views', default='', help='Optional explicit view names separated by commas')
args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
args.output.mkdir(parents=True, exist_ok=True)


def make_material(record, name):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.use_backface_culling = record['side'] == 0
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    output = nodes.new('ShaderNodeOutputMaterial')
    shader = nodes.new('ShaderNodeBsdfPrincipled')
    shader.inputs['Base Color'].default_value = [*record['color'], 1]
    shader.inputs['Roughness'].default_value = record['roughness']
    shader.inputs['Metallic'].default_value = record['metalness']
    shader.inputs['IOR'].default_value = record['ior']
    if 'Transmission Weight' in shader.inputs:
        shader.inputs['Transmission Weight'].default_value = record.get('transmission', 0)
    shader.inputs['Alpha'].default_value = record['opacity']
    if record['type'] != 'MeshBasicMaterial':
        shader.inputs['Emission Color'].default_value = [*record.get('emissive',[0,0,0]),1]
        shader.inputs['Emission Strength'].default_value = record.get('emissiveIntensity',1)

    if record['type'] == 'MeshBasicMaterial':
        # BasicMaterial is unlit in Three; use an emission shader to retain
        # printed labels and UNKNOWN without tinting from the studio lamps.
        shader = nodes.new('ShaderNodeEmission')
        shader.inputs['Color'].default_value = [*record['color'], 1]
        shader.inputs['Strength'].default_value = 1
    texture = record.get('map')
    alpha = None
    if texture:
        image = nodes.new('ShaderNodeTexImage')
        image.image = bpy.data.images.load(str(args.input / 'textures' / (texture['id']+'.png')), check_existing=True)
        image.interpolation = 'Linear'
        # Match Three TextureLoader's ClampToEdgeWrapping for projected paper UVs.
        image.extension = 'EXTEND'
        uv = nodes.new('ShaderNodeTexCoord')
        matrix = texture['uvMatrix']
        combine = nodes.new('ShaderNodeCombineXYZ')
        for axis, row in enumerate([(matrix[0], matrix[3], matrix[6]), (matrix[1], matrix[4], matrix[7])]):
            dot = nodes.new('ShaderNodeVectorMath')
            dot.operation = 'DOT_PRODUCT'
            dot.inputs[1].default_value = (row[0], row[1], 0)
            links.new(uv.outputs['UV'], dot.inputs[0])
            offset = nodes.new('ShaderNodeMath')
            offset.operation = 'ADD'
            offset.inputs[1].default_value = row[2]
            links.new(dot.outputs['Value'], offset.inputs[0])
            if axis == 1 and not texture.get('flipY', True):
                invert = nodes.new('ShaderNodeMath')
                invert.operation = 'SUBTRACT'
                invert.inputs[0].default_value = 1
                links.new(offset.outputs[0], invert.inputs[1])
                links.new(invert.outputs[0], combine.inputs[axis])
            else:
                links.new(offset.outputs[0], combine.inputs[axis])
        # Local assets use TextureLoader flipY=true, matching Blender's UV
        # bottom-left convention. Explicit false requires the inverse transform.
        links.new(combine.outputs[0], image.inputs['Vector'])
        color = nodes.new('ShaderNodeMixRGB')
        color.blend_type = 'MULTIPLY'
        color.inputs[0].default_value = 1
        color.inputs[2].default_value = [*record['color'], 1]
        links.new(image.outputs['Color'], color.inputs[1])
        links.new(color.outputs[0], shader.inputs['Color' if record['type'] == 'MeshBasicMaterial' else 'Base Color'])
        if record['transparent'] or record['alphaTest'] > 0:
            alpha = image.outputs['Alpha']
    base_output = shader.outputs[0]
    if alpha is not None or record['opacity'] < 1:
        transparent = nodes.new('ShaderNodeBsdfTransparent')
        mix = nodes.new('ShaderNodeMixShader')
        links.new(transparent.outputs[0], mix.inputs[1])
        links.new(base_output, mix.inputs[2])
        if alpha is not None:
            factor = nodes.new('ShaderNodeMath')
            factor.operation = 'GREATER_THAN' if record['alphaTest'] > 0 else 'MULTIPLY'
            factor.inputs[1].default_value = record['alphaTest'] if record['alphaTest'] > 0 else record['opacity']
            links.new(alpha, factor.inputs[0]); links.new(factor.outputs[0], mix.inputs[0])
        else:
            mix.inputs[0].default_value = record['opacity']
        base_output = mix.outputs[0]
    if record['side'] in (0, 1):
        # Cycles is double-sided by default; match the exported Three side
        # explicitly instead of relying on viewport-only backface culling.
        geometry = nodes.new('ShaderNodeNewGeometry')
        transparent = nodes.new('ShaderNodeBsdfTransparent')
        mix = nodes.new('ShaderNodeMixShader')
        links.new(base_output, mix.inputs[1])
        links.new(transparent.outputs[0], mix.inputs[2])
        if record['side'] == 0:
            links.new(geometry.outputs['Backfacing'], mix.inputs[0])
        else:
            invert = nodes.new('ShaderNodeMath')
            invert.operation = 'SUBTRACT'
            invert.inputs[0].default_value = 1
            links.new(geometry.outputs['Backfacing'], invert.inputs[1])
            links.new(invert.outputs[0], mix.inputs[0])
        base_output = mix.outputs[0]
    links.new(base_output, output.inputs['Surface'])
    return material


def point_camera(camera, center, direction):
    camera.location = center + Vector(direction).normalized() * .25
    camera.rotation_euler = (center-camera.location).to_track_quat('-Z', 'Y').to_euler()


ids = set(args.ids.split(',')) if args.ids else None
receipt = {'method': 'Independent Blender Cycles CPU review of actual Three.js loader mesh/UV/world matrices; shading and transparency differ from WebGL; no photo-fit, firmware or browser acceptance.', 'models': []}
for path in sorted(args.input.glob('m5stack-*.json')):
    data = json.loads(path.read_text())
    if ids and data['id'] not in ids:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = args.samples
    scene.cycles.use_denoising = False
    scene.render.resolution_x = scene.render.resolution_y = args.size
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'Medium High Contrast' if 'Medium High Contrast' in [x.identifier for x in scene.view_settings.bl_rna.properties['look'].enum_items] else 'None'
    world = bpy.data.worlds.new('Studio')
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (.12, .15, .18, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = .55
    minimum, maximum = [Vector(v)*.001 for v in [data['boundsMm']['min'], data['boundsMm']['max']]]
    center, size = (minimum+maximum)/2, maximum-minimum
    span = max(size)*1.4
    camera_data = bpy.data.cameras.new('Review camera')
    camera = bpy.data.objects.new('Review camera', camera_data)
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera_data.type = 'ORTHO'
    camera_data.ortho_scale = span
    camera_data.clip_start = .0001
    camera_data.clip_end = 10
    for name, position, strength, width in [('Key', (-1,1,2), .35,.075), ('Fill',(1,-.5,1),.12,.08), ('Rim',(1,1,-1),.22,.055)]:
        lamp_data = bpy.data.lights.new(name, 'AREA')
        lamp_data.energy = strength
        lamp_data.shape = 'DISK'
        lamp_data.size = width
        lamp = bpy.data.objects.new(name, lamp_data)
        lamp.location = center+Vector(position)*max(size)*2.5
        lamp.rotation_euler = (center-lamp.location).to_track_quat('-Z','Y').to_euler()
        scene.collection.objects.link(lamp)
    objects = {}
    for geometry in data['geometry']:
        positions = geometry['vertices']
        vertices = [tuple(x*.001 for x in positions[i:i+3]) for i in range(0,len(positions),3)]
        indices = geometry['index'] if geometry['index'] is not None else list(range(len(vertices)))
        faces = [indices[i:i+3] for i in range(0,len(indices),3)]
        mesh = bpy.data.meshes.new(geometry['name'])
        mesh.from_pydata(vertices, [], faces)
        mesh.update()
        uv = geometry['uv']
        if uv:
            layer = mesh.uv_layers.new(name='Exported Three UV')
            for loop in mesh.loops:
                layer.data[loop.index].uv = uv[loop.vertex_index*2:loop.vertex_index*2+2]
        normals = geometry.get('normals')
        if normals:
            mesh.normals_split_custom_set_from_vertices([normals[i:i+3] for i in range(0,len(normals),3)])
            for polygon in mesh.polygons:
                polygon.use_smooth = True
        obj = bpy.data.objects.new(geometry['name'], mesh)
        scene.collection.objects.link(obj)
        objects[geometry['id']] = obj
    views = [('original-front','original',(0,0,1)),('original-back','original',(0,0,-1)),('original-side','original',(1,0,0)),('gold-oblique','gold',(.5,-.7,1)),('gold-back','gold',(0,0,-1)),('purple-oblique','purple-clear',(.5,-.7,1)),('purple-back','purple-clear',(0,0,-1))]
    views += [('head-original-back','original',(0,0,-1)),('head-gold-back','gold',(0,0,-1)),('head-purple-back','purple-clear',(0,0,-1))]
    if data.get('expanded'):
        views += [('expanded-front','expanded',(.8,-1,.8)),('expanded-back','expanded',(.8,-1,-.8))]
    if args.views:
        requested = set(args.views.split(','))
        views = [view for view in views if view[0] in requested]
    files = []
    for view, variant, direction in views:
        records = data['expanded'] if variant == 'expanded' else data['variants'][variant]
        for part in records:
            obj = objects[part['id']]
            matrix = part['matrixWorld']
            transform = Matrix([matrix[i::4] for i in range(4)])
            for i in range(3):
                transform[i][3] *= .001
            obj.matrix_world = transform
            obj.hide_render = not part['visible'] or part['material']['opacity'] == 0
            obj.data.materials.clear()
            obj.data.materials.append(make_material(part['material'],part['name']+'-'+variant))
        review_center = center.copy()
        if variant == 'expanded':
            coords = [obj.matrix_world@Vector(corner) for obj in objects.values() if not obj.hide_render for corner in obj.bound_box]
            low = Vector([min(v[i] for v in coords) for i in range(3)])
            high = Vector([max(v[i] for v in coords) for i in range(3)])
            review_center = (low+high)/2
            camera_data.ortho_scale = max(high-low)*1.3
        else:
            camera_data.ortho_scale = span
        if view.startswith('head-'):
            head = next(part for part in records if part['name']=='rear-head-source-visible-face')
            review_center = Vector([head['matrixWorld'][12+i]*.001 for i in range(3)])
            camera_data.ortho_scale = .008
        point_camera(camera,review_center,direction)
        target = args.output/(data['id']+'-'+view+'.png')
        scene.render.filepath = str(target)
        bpy.ops.render.render(write_still=True)
        files.append(target.name)
    receipt['models'].append({'id':data['id'],'modelSha256':data['modelSha256'],'renders':files,'unknownCanvasFont':'DejaVuSansMono-Bold; browser font substitution','meshUVAssembly':'Actual createManufacturerModel output; no substitute meshes','browserWebGL':'not tested','sameViewPhotoFit':'not tested'})
    (args.output/'render-receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
