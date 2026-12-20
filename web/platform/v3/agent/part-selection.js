// A second colour may apply to only a subset of a new assembly. Resolve
// that subset against the first saved inventory, never against the list
// the model happened to repaint. This is for review, not write authority.
const amounts={一:1,两:2,二:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10,one:1,two:2,three:3,four:4,five:5,six:6};
const number=value=>amounts[value?.toLowerCase()]??Number(value);
const family=id=>/^(.+?\D)\d+$/.exec(id)?.[1];

export function partSelection(before,between){
  // Only consider the later instruction. IDs enumerating the whole assembly
  // before “then” are not a request to change all of its parts.
  const clause=between.split(/然后|接着|随后|再|最后|→|->|\bthen\b|\bfinally\b/i).at(-1);
  if(/除了?|以外|之外|跳过|保留|不(?:改|动|含)|\b(?:except|excluding|skip|keep|without)\b/i.test(clause))return {ambiguous:true};
  // In “创建 1 个托架，先保存 4 根红柱” the relevant count is four.
  const quantities=before.matchAll(/(\d+|[两二三四五六七八九十])\s*(?:根|个|只|块|枚|条|件)|\b(\d+|two|three|four|five|six)\s+(?:posts?|parts?|pillars?|columns?)\b/ig);
  const count=Array.from(quantities,m=>number(m[1]??m[2])).filter(n=>n>1).at(-1);
  const ids=new Set();
  for(const match of clause.matchAll(/["'`“]([a-z0-9][\w.-]{0,63})["'`”]|(?<![#\w.-])([a-z][\w.-]{0,62}(?:\d|[-_][a-z]))(?![\w-])/ig))
    ids.add(match[1]??match[2]);
  if(ids.size)return {ids,count};
  const ordinal=/(前|后)\s*(\d+|[一两二三四五六七八九十])\s*(?:根|个|只|块|枚|条|件)|\b(first|last)\s+(\d+|one|two|three|four|five|six)\b/i.exec(clause);
  if(ordinal)return {take:number(ordinal[2]??ordinal[4]),last:/后|last/i.test(ordinal[1]??ordinal[3]),count};
  if(/其中|仅(?:把|将|改)|只(?:把|将|改)|部分|[左右](?:侧|边|前|后)|第[零一二三四五六七八九十\d]|\b(?:only|some of|left|right)\b/i.test(clause))return {ambiguous:true};
  return null;
}

export function selectParts(selection,items){
  if(!selection||selection.ambiguous||!items.length||items.some(t=>t.id!==items[0].id))return null;
  const {ids,count,take,last}=selection;
  // A bracket can also contain a base or plates. Never include them in a
  // numbered group just because they came first in the model_save array.
  const groups=new Map();
  for(const part of items){
    const prefix=family(part.partId);
    if(!prefix)continue;
    if(!groups.has(prefix))groups.set(prefix,[]);
    groups.get(prefix).push(part);
  }
  let group=items,chosen;
  if(ids){
    chosen=items.filter(t=>ids.has(t.partId));
    if(chosen.length!==ids.size)return null;
    const siblings=groups.get(family(chosen[0].partId));
    if(siblings&&chosen.every(t=>siblings.includes(t))&&(!count||siblings.length===count))group=siblings;
  }else{
    const candidates=[...groups.values()].filter(g=>count?g.length===count:g.length>=take);
    if(candidates.length===1)group=candidates[0];
    else if(groups.size)return null;
    if(!take||take>group.length)return null;
    chosen=last?group.slice(-take):group.slice(0,take);
  }
  if(count&&group.length!==count)return null;
  return {chosen:new Set(chosen),group:new Set(group)};
}
