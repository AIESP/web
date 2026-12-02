#!/usr/bin/env node
import {checkPublishedKnowledge} from './knowledge-publication.mjs';
import {writeFile} from 'node:fs/promises';
const [source,destination,output]=process.argv.slice(2);if(!destination)throw Error('Usage: node tools/check-staged-knowledge.mjs <source-web> <published-web> [receipt.json]');
const result=await checkPublishedKnowledge({source,destination});if(output)await writeFile(output,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
