import assert from 'node:assert/strict';
import {test} from 'node:test';
import {auditPreviewSelection,accessoryPreviewLinkLabel} from '../web/platform/accessory-planner.js';

test('archived exact SKU links to its delivery instead of a different local model',()=>{
 const archived={id:'old',sku:'M125',visual:{previewUrl:'https://example.org/#batch-047',previewArchive:{number:'047'}}},current={id:'current',sku:'A093',visual:{modelUrl:'./assets/current/model.json'}};
 const choice=auditPreviewSelection({catalogIds:['old','current'],skus:['M125','A093']},[archived,current],'M125');
 assert.equal(choice.selectedId,'old');assert.equal(choice.entries[0].visual.modelUrl,undefined);
 assert.equal(accessoryPreviewLinkLabel(archived),'批次 047 下载');
});

test('previous volume previews retain their label and archive numbers cannot inject text',()=>{
 assert.equal(accessoryPreviewLinkLabel({visual:{previewUrl:'https://example.org/other-model'}}),'前批模型');
 assert.equal(accessoryPreviewLinkLabel({visual:{previewArchive:{number:'047<script>'}}}),'前批模型');
});
