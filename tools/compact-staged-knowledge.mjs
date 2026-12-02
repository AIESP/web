#!/usr/bin/env node
// Optional post-stage proof runner; use only a new private copy, never the live release.
import {compactPublishedKnowledge,rebindPublishedKnowledgeAudit,checkPublishedKnowledge} from './knowledge-publication.mjs';
const [source,destination]=process.argv.slice(2);if(!destination)throw Error('Usage: node tools/compact-staged-knowledge.mjs <readonly-prior-stage> <owned-stage-copy>');
const compacted=await compactPublishedKnowledge({source,destination}),audit=compacted.applied?await rebindPublishedKnowledgeAudit(destination):null,checked=await checkPublishedKnowledge({source,destination});console.log(JSON.stringify({compacted,audit,checked},null,2));
