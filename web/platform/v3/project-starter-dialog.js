// This is intentionally a single modal. The selected board belongs to the
// pending project and never configures the device in the existing project.
export function chooseProjectStarter({text,button,labelledInput,tr,catalog,productId,project,copy=false}){
  return new Promise(resolve=>{
    const dialog=text('dialog','v3-dialog v3-starter-dialog'),form=text('form');
    const title=text('h2','',copy?tr('另存为副本','Save a copy'):tr('新建项目','New project'));
    title.id='v3-starter-title';dialog.setAttribute('aria-labelledby',title.id);
    const name=labelledInput(tr('项目名称','Project name'));
    name.input.required=true;name.input.maxLength=240;
    const source=text('fieldset','v3-starter-options');
    source.append(text('legend','',tr('从哪里开始','Start from')));
    const directions=text('p','v3-starter-note');
    directions.setAttribute('aria-live','polite');
    const boards=catalog.products.filter(item=>item.runtime?.board);
    const board=text('select'),boardLabel=text('label','v3-field');
    boardLabel.append(text('span','',tr('主控型号','Controller model')),board);
    const search=labelledInput(tr('搜索主控','Search controllers'),{type:'search',placeholder:tr('型号、品牌或芯片','Model, brand or chip')});
    const selectBoard=text('div','v3-starter-board');
    selectBoard.append(search.root,boardLabel);
    const updateBoard=()=>{
      const key=search.input.value.trim().toLowerCase(),prior=board.value||productId;
      const items=boards.filter(b=>[b.id,b.name,b.brand,b.sku,b.chip].join(' ').toLowerCase().includes(key));
      board.replaceChildren(...items.map(b=>new Option([b.name,b.chip].filter(Boolean).join(' · '),b.id)));
      if(items.some(item=>item.id===prior))board.value=prior;
      if(!items.length)board.append(new Option(tr('没有匹配的主控','No match'),''));
      accept.disabled=!board.value;
    };
    const options=[
      ['blank',tr('单主控','One controller'),tr('空白项目','Blank project'),tr('未命名项目','Untitled project'),
        tr('从 main/main.c 开始。首次运行前需编译源码，或在固件中选择已有程序。','Start with main/main.c. Build the source or load an existing firmware before running.')],
      ['copy',tr('保留原项目','Keep the original'),tr('当前项目副本','Current project'),project.name.slice(0,224)+tr(' · 副本',' · Copy'),
        tr('复制当前主控、配件、源码、固件、机械结构与场地。副本有独立的 Flash、TF 卡和任务记录。','Copy boards, accessories, code, firmware, models and course. The copy has its own Flash, SD card and task history.')],
      ['servo-bench',tr('机电入门 · 可运行','Starter · Runnable'),tr('舵机与车轮','Servo and wheel'),tr('舵机与车轮实验台','Servo and wheel bench'),
        tr('用 StopWatch 驱动舵机和车轮。示例不点亮屏幕，启动后在「机构运动」试指令，在 UART0 查看 AS5600 角度。含 ESP32-S3 源码和固件。','Drive a servo and wheel from a StopWatch. The display stays blank. Start the firmware, try commands in Mechanism and read AS5600 angles on UART0. Includes ESP32-S3 source and firmware.')],
      ['stackoma-v6',tr('双主控 · 可运行','Dual · Runnable'),'Stackoma V6',tr('Stackoma V6 · 新项目','Stackoma V6 · New'),
        tr('使用原始整机示例。StackChan 和 Core2 各自运行固件，现有项目的修改会保留。','Start with the original assembly and separate StackChan and Core2 firmware. Your existing projects stay intact.')],
      ['seeed-xiao-robot-kit',tr('双轮与双臂 · 可运行','Wheels & arms · Runnable'),'XIAO Robot Kit','XIAO Robot Kit',
        tr('启动后依次检查两轮和双臂的 PWM 输出。在「模型」中拆装机身，在「串口与事件」中单独测试。动作按空载估算，无编码器回读。','Start for a wheel and arm PWM test. Edit the chassis in Models and test channels in Serial & Events. Motion is an unloaded preview without encoder feedback.')],
    ];
    const actions=text('div','v3-dialog-actions'),cancel=button(tr('取消','Cancel')),accept=button(tr('确定','Confirm'),'v3-button v3-primary');
    accept.type='submit';
    let starter=copy?'copy':'blank',result=null,priorName='';
    function paint([id,,,suggested,note]){
      starter=id;
      if(!name.input.value.trim()||name.input.value===priorName)name.input.value=suggested;
      priorName=suggested;
      selectBoard.hidden=id!=='blank';
      if(!selectBoard.hidden)updateBoard();
      else accept.disabled=false;
      directions.textContent=note;
    }
    for(const row of options){
      const [id,kind,caption]=row;
      const label=text('label'),choice=text('input');
      choice.type='radio';choice.name='starter';choice.value=id;choice.checked=id===starter;
      choice.addEventListener('change',()=>paint(row));
      label.append(choice,text('strong','',caption),text('small','',kind));
      source.append(label);
      if(choice.checked)paint(row);
    }
    source.hidden=copy;
    search.input.addEventListener('input',updateBoard);
    name.input.addEventListener('input',()=>name.input.setCustomValidity(''));
    actions.append(cancel,accept);
    cancel.addEventListener('click',()=>dialog.close());
    form.append(title,name.root,source,selectBoard,directions,actions);dialog.append(form);
    form.addEventListener('submit',event=>{
      event.preventDefault();
      if(!name.input.value.trim()){
        name.input.setCustomValidity(tr('请输入项目名称。','Enter a project name.'));name.input.reportValidity();return;
      }
      if(accept.disabled)return;
      result={starter,name:name.input.value.trim(),...(starter==='blank'?{productId:board.value}:{})};
      dialog.close();
    });
    dialog.addEventListener('close',()=>{dialog.remove();resolve(result);},{once:true});
    document.body.append(dialog);dialog.showModal();name.input.focus();name.input.select();
  });
}
