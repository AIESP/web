// Match both source node ID and factory label. A user's rename takes
// precedence, including when the project is opened in another language.
const labels=new Map([
  ['frame',['机身与电池护框','Frame and battery guard']],
  ['phone-mount',['手机支架','Phone holder']],
  ['rear-frame',['后腿支撑架','Rear leg support']],
  ['xiao-slot',['U3 · 主控安装位','U3 · Controller socket']],
]);
for(const [side,zh,en] of [['left','左','Left'],['right','右','Right']]){
  for(const [id,cn,english] of [
    ['caster','后万向轮座','rear caster mount'],['ball','后滚珠','rear caster ball'],
    ['leg','前腿臂','front leg arm'],['foot','前腿','front leg'],
    ['motor','轮 N20 电机','N20 wheel motor'],['wheel','轮轮毂','wheel hub'],['tire','轮轮胎','tire'],
    ['bracket','侧舵机支架','servo bracket'],['servo','臂 FT1190M','FT1190M arm servo'],
    ['shoulder','肩与舵盘','shoulder and servo horn'],['arm','臂连杆','arm linkage'],
    ['palm','手掌','palm'],['claw-a','手活动爪 A','moving claw A'],['claw-b','手活动爪 B','moving claw B'],
  ])labels.set(id+'-'+side,[zh+cn,en+' '+english]);
}

export function xiaoKitLabel(modelId,nodeId,name) {
  const label=modelId==='seeed-xiao-robot-kit'&&labels.get(nodeId);
  return label&&label[0]===name?label[1]:name;
}
