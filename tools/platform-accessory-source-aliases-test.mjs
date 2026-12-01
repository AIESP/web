import {readFile} from 'node:fs/promises';
import {checkFactory,projectWithApp,presentation} from './alias-fixtures/accessory-source-aliases.js';
const source=await readFile(new URL('../web/platform/app.js',import.meta.url),'utf8');
console.log(JSON.stringify(await checkFactory(projectWithApp(source,presentation())),null,2));
