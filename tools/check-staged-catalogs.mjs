#!/usr/bin/env node
import {checkPublishedCatalogs} from './catalog-publication.mjs';import {writeFile} from 'node:fs/promises';
const [source,destination,output]=process.argv.slice(2);if(!destination)throw Error('Usage: node tools/check-staged-catalogs.mjs <readonly-source-web> <published-web> [receipt.json]');const checked=await checkPublishedCatalogs({source,destination});if(output)await writeFile(output,JSON.stringify(checked,null,2)+'\n');console.log(JSON.stringify(checked));
