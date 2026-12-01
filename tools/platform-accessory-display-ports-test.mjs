import {readFile} from 'node:fs/promises';
import {syntheticDisplay,installSyntheticFetch,checkFactory} from './alias-fixtures/accessory-display-ports.js';
const fixture=syntheticDisplay(),restore=installSyntheticFetch(fixture);
try{console.log(JSON.stringify(await checkFactory(fixture,await readFile(new URL('../web/platform/app.js',import.meta.url),'utf8')),null,2));}finally{restore();}
