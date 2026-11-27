#!/usr/bin/env python3
"""Boundary tests for portable texture paths; visual values remain exact."""
import copy,importlib.util,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('completeness',Path(__file__).with_name('check-catm-completeness.py'))
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
KEYS=['geometry','textures','variants','expanded','boundsMm']

def document(root):
 texture={'sourceFile':root+'/assets/unit/paper.webp','flipY':True,'uvMatrix':[1,0,0,0,1,0,0,0,1]}
 return {'geometry':[{'position':[0,1,2],'uv':[.1,.2]}],'textures':[copy.deepcopy(texture)],'variants':{'original':[{'material':{'map':copy.deepcopy(texture),'roughness':.4}}]},'expanded':[{'material':{'map':copy.deepcopy(texture)}}],'boundsMm':[24,32,8]}

class PortableCpuTests(unittest.TestCase):
 def test_paths_in_material_maps_and_original_input_preserved(self):
  left=document('/checkout-one');right=document('/checkout-two');snapshot=copy.deepcopy(left)
  self.assertEqual(module.portable(left,KEYS),module.portable(right,KEYS));self.assertEqual(left,snapshot)
  self.assertEqual(module.portable(left,KEYS)['expanded'][0]['material']['map']['sourceFile'],'paper.webp')
 def test_geometry_uv_and_material_changes_still_rejected(self):
  left=document('/one')
  for section,change in [('geometry',lambda d:d['geometry'][0]['position'].__setitem__(0,.001)),('uv',lambda d:d['geometry'][0]['uv'].__setitem__(0,.11)),('material',lambda d:d['variants']['original'][0]['material'].__setitem__('roughness',.5))]:
   with self.subTest(section=section):
    right=document('/two');change(right);self.assertNotEqual(module.portable(left,KEYS),module.portable(right,KEYS))
 def test_filename_and_malformed_nested_path_are_not_ignored(self):
  left=document('/one');right=document('/two');right['expanded'][0]['material']['map']['sourceFile']='/two/assets/unit/other.webp'
  self.assertNotEqual(module.portable(left,KEYS),module.portable(right,KEYS))
  right['expanded'][0]['material']['map']['sourceFile']=None
  with self.assertRaises(AssertionError):module.portable(right,KEYS)

if __name__=='__main__':unittest.main()
