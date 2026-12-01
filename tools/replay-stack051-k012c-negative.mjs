// Reproduce actual frozen-loader rejections from retained invalid product inputs.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,basename} from 'node:path';
import * as T from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const directory=resolve(process.argv[2]),receipt=JSON.parse(await readFile(directory+'/failure.json','utf8'));
const old={fetch:globalThis.fetch,document:globalThis.document,texture:T.TextureLoader.prototype.loadAsync};let model;
try{
 globalThis.fetch=async u=>new Response(await readFile(directory+'/'+basename(new URL(u).pathname)));globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})};T.TextureLoader.prototype.loadAsync=async()=>new T.Texture();
 model=createManufacturerModel({id:'m5stack-base-lan-poe-v12-k012-c',model:{url:'./assets/m5stack-base-lan-poe-v12-k012-c/model.json'},controls:[]});await assert.rejects(model.ready,e=>e.message===receipt.actualLoaderError);console.log(JSON.stringify({actualCurrentLoaderRejection:receipt.actualLoaderError,pass:true,firmwareExecuted:false}));
}finally{model?.dispose();globalThis.fetch=old.fetch;globalThis.document=old.document;T.TextureLoader.prototype.loadAsync=old.texture;}
