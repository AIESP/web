#!/usr/bin/env node
import {compactExistingPublishedCatalogs,checkPublishedCatalogs} from './catalog-publication.mjs';
const [source,destination]=process.argv.slice(2);if(!destination)throw Error('Usage: node tools/compact-staged-catalogs.mjs <readonly-completed-stage> <owned-independent-stage-copy>');
const compacted=await compactExistingPublishedCatalogs({source,destination}),checked=await checkPublishedCatalogs({source,destination});console.log(JSON.stringify({compacted,checked},null,2));
