// Task-only incident exercises. No writes to course progress or grades.
window.installIncidents = function(idx, ready, mark) {
// 阶段、标题、现场、核对入口、线索、处理、误选、反馈、模拟恢复
const casesByDevice = [
[
['装头后','枪头疑似松动','连接处出现明显晃动，安装状态发生变化。','查看连接状态','安装记录为已完成，但当前连接状态异常。','暂停并报告松动','沿用安装记录继续','之前的安装记录不能证明当前连接可靠。应暂停并报告异常。','已模拟更换并复核连接。'],
['调节体积时','读数显示异常','停止调节后，读数仍在跳动。','回看读数','连续两次读数不同，期间没有调节动作。','暂停并标记设备异常','选最后一次读数','读数不稳定时不能任取一个数值，应暂停并反馈设备异常。','模拟设备已复核，读数恢复稳定。'],
['吸液后','枪头内出现气泡','液柱中出现一段明显的空隙。','查看液柱','检测到气泡，当前移取结果尚未确认。','暂停转移并申请复核','只看刻度继续转移','刻度不能排除气泡带来的偏差。应暂停转移，按实验室规程复核。','模拟复核已完成，液柱状态已恢复。'],
null,
['退枪头前','废弃物容器已满','容器内的废弃物已到达警戒线。','查看容量标识','容量警报已触发，当前容器停止接收。','暂停投放并通知负责人','再投放一次','容器达到警戒线就应停止投放，联系负责人安排处理。','已模拟更换合规容器。'],
['收尾时','台面发现不明液滴','归位区域旁出现一处来源不明的液滴。','查看现场记录','来源未确认，暂无处置记录。','避免接触并报告','用手边纸巾擦掉','未知液滴应避免接触，提醒周围人员并报告负责人。','已模拟完成现场处置。']
],
[
['装管时','样品管外观异常','一支管的侧壁出现可疑裂纹。','查看异常标记','管壁完整性存疑，尚未通过复核。','暂停装载并报告','继续使用这支管','可疑破损可能导致泄漏。应停用可疑样品管并报告。','已模拟完成更换与复核。'],
['合盖时','安全状态异常','盖子看起来已经合上，安全指示却仍为红色。','查看安全指示','外观与设备联锁状态不一致。','暂停启动并报告','按外观判断已合好','外观无法替代联锁确认。安全状态异常时应暂停启动并报告。','模拟联锁状态已复核。'],
['启动时','设备自检未通过','启动请求已收到，但设备发出自检故障提示。','查看自检记录','自检未通过，当前运行许可无效。','中止本次启动并报修','重复按启动键','不要反复尝试启动故障设备。应中止启动并通知负责人。','模拟检修和重新自检已完成。'],
null,
['运行中','出现异常噪声','正常运行声中突然夹杂重复的撞击声。','查看声音记录','异响持续出现，屏幕暂未显示故障代码。','暂停演练并报告异响','等出现故障码再处理','没有故障码也不能忽略异常声音。应报告并按设备应急规程处理。','模拟设备已检查，异常声已解除。'],
['结束时','停机状态未确认','计时结束，但设备状态出现冲突。','核对状态灯','计时已结束，安全状态仍未确认。','保持距离并报告','尝试开盖查看','计时结束不能作为安全确认。请勿尝试开盖，按现场规程报告。','已模拟完成安全复核。']
],
[
['装管前','样品编号无法识别','扫描结果缺少编号末位。','核对样品记录','当前编号无法与任务单唯一匹配。','暂停并核实身份','按摆放顺序推断','位置不能代替唯一编号。确认样品身份后才能继续。','负责人已模拟完成身份核验。'],
null,
['设置完成后','任务信息不一致','确认页与任务单显示的任务编号不同。','核对两个编号','任务单 T-018 ｜ 确认页 T-081','暂停并退回复核','按相似编号确认','编号相似仍可能属于不同任务。应暂停并核实记录。','模拟复核后已统一任务编号。'],
['启动时','设备自检异常','启动阶段出现自检警告。','展开故障详情','设备自检未完成，启动状态不可用。','暂停启动并报告','跳过自检','自检结果未确认时应暂停并报告，不能跳过检查。','已模拟完成检修与自检。'],
['运行中','温度传感器故障','屏幕读数停滞，监测信号已中断。','查看监测状态','最后一次读数已失效，实时状态未知。','暂停演练并报告','按旧读数继续判断','失效读数不能代表当前状态。请报告故障并遵循现场规程。','已模拟恢复监测。'],
['结束后','高温警告尚未解除','程序已结束，设备仍显示高温标记。','核对安全状态','程序结束与安全状态确认是两项独立记录。','等待安全确认并报告','直接开盖','程序结束不代表已解除高温风险。请勿开盖，等待安全确认。','已模拟解除警告并完成安全确认。']
]]
const scenes=[
['移液器','pipette.png','排液前','容器编号有变化','扫码记录与当前任务存在差异。','核对任务与标签','任务单　PCR 5 ｜ 现场标签　PCR 6','暂停并报告编号不符','沿用当前容器','编号不一致时先暂停任务，报告差异，等待负责人核实。','已模拟核实，现场标签已更正。'],
['离心机','centrifuge.jpg','运行中','机身突然持续振动','设备发出异响，运行指示仍亮着。','查看设备警报','振动监测异常 · 设备状态待确认','暂停演练并报告异常','忽略警报，继续等待','停止当前任务并报告设备异常。按本实验室设备应急规程处理。','模拟故障已由负责人解除，演练恢复。'],
['PCR 仪','pcr.jpg','屏幕设置时','收到任务单更新','负责人发布了新版任务单，请留意版本变化。','核对新旧版本','当前 V1 ｜ 已批准 V2 · 更新了任务编号，设置内容相同。','确认使用 V2','继续使用 V1','先核对任务单，再确认使用已批准的新版。','已切换为 V2，保留已有设置。']]
const library=casesByDevice.map((rows,i)=>rows.map(row=>row?[...scenes[i].slice(0,2),...row]:scenes[i]))
const TWO_EVENT_RATE=.5
function drawPlan(i,random=Math.random){
 const first=Math.floor(random()*6)
 if(random()>=TWO_EVENT_RATE)return [first]
 // Keep two notices in separate phases. Vibration and noise share one run window.
 const options=[0,1,2,3,4,5].filter(n=>n!==first&&!(i===1&&[3,4].includes(first)&&[3,4].includes(n)))
 return [first,options[Math.floor(random()*options.length)]].sort((a,b)=>a-b)
}

const host=document.createElement('div')
host.id='task-incidents'
const root=host.attachShadow({mode:'open'})
root.innerHTML=`<style>[hidden]{display:none!important}
*{box-sizing:border-box}body{margin:0;background:#eff5f6;color:#153443;font:15px/1.6 system-ui}button{cursor:pointer;font:inherit;font-weight:600;border:1px solid #cfdddf;background:white;color:inherit;border-radius:11px;padding:10px 16px}button:hover{border-color:#008477;background:#effaf8}button.main{background:#087568;color:white;border-color:transparent}button.main:hover{background:#005950}header{height:62px;background:white;padding:0 3vw;display:flex;align-items:center;gap:14px;border-bottom:1px solid #dbe5e6}header button{padding:6px 13px;font-size:14px}header b{margin-right:auto}small{font-weight:700;color:#147a70;letter-spacing:1px}main{max-width:1090px;margin:7vh auto;padding:0 24px}h1{font-size:clamp(28px,4vw,44px);margin:5px 0}p{color:#506977;margin:6px 0 18px}section{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin-top:32px}article,aside,dialog{background:white;border-radius:20px;padding:22px;box-shadow:0 8px 32px #133a4710;border:1px solid #dae6e8}article img{width:100%;height:155px;object-fit:contain;margin-bottom:12px}article h2{margin:5px 0}article button,aside button{width:100%;margin-top:9px}article p{min-height:48px}#desk{position:relative;height:calc(100dvh - 62px)}iframe{width:100%;height:100%;border:0;display:block}aside{position:absolute;right:18px;top:16px;width:320px;max-width:92vw;border-top:5px solid #e96832;box-shadow:0 12px 55px #00131e42;max-height:96%;overflow:auto}aside small{color:#b43b11}aside h2{margin:10px 0;font-size:22px}aside time{float:right;font-variant-numeric:tabular-nums}aside p{margin-bottom:8px}aside strong,dialog div{display:block;padding:13px;background:#eef6f5;border-radius:12px;margin:12px 0}dialog{width:min(420px,92vw);color:inherit;text-align:center;padding:28px}dialog::backdrop{background:#07172899}dialog i{font:700 74px/98px system-ui;display:block;width:100px;margin:auto;border-radius:50%;background:#ffefed;color:#ce3529;animation:pop .28s ease-out}dialog i.ok{background:#dcf7eb;color:#00835a}dialog button{margin:5px}dialog div{text-align:left}#scores{margin-top:20px}#hint{font-size:13px;color:#ac4a14} @keyframes pop{from{transform:scale(.55)}75%{transform:scale(1.1)}}@media(max-width:800px){section{grid-template-columns:1fr}header{gap:6px;font-size:12px}header button{font-size:12px;padding:5px}aside{right:5px}}
#desk{overflow:hidden;background:#e6eff1}
iframe{transform-origin:left center;transition:transform .38s cubic-bezier(.2,.75,.25,1),opacity .25s}
#desk.loading iframe{opacity:0;pointer-events:none}
#desk.loading:after{content:'正在加载仪器…';position:absolute;inset:0;display:grid;place-items:center;color:#125b57}
#desk.notice iframe{transform:scale(var(--fit))}
aside{border-radius:17px;top:5%;max-height:90%;animation:slide .35s ease-out both;box-shadow:0 10px 28px #1534481a}
aside strong{animation:slide .22s ease-out}
aside button{transition:background .16s}
@keyframes slide{from{opacity:0;transform:translateY(-14px)}to{opacity:1;transform:none}}
@media(max-width:950px){#desk.notice iframe{transform-origin:top center;transform:scale(.68)}aside{width:96%;left:2%;top:auto;bottom:1%;max-height:40%;padding:10px 16px}aside h2{font-size:17px;margin:0}aside p,aside strong{margin:3px 0}#choices{display:flex;gap:5px}aside button{padding:6px;font-size:13px}}
@media(prefers-reduced-motion:reduce){iframe,aside,dialog i,aside strong{transition:none;animation:none}}

#desk.notice iframe{transform:none}
#desk:before{content:"";position:absolute;inset:0;z-index:1;pointer-events:none;background:rgba(9,15,24,.58);box-shadow:inset 0 0 110px #cf102955;opacity:0;transition:opacity .26s}
#desk.notice:before{opacity:1}
#desk aside{z-index:2;inset:50% auto auto 50%;translate:-50% -50%;width:min(660px,94%);max-height:94%;padding:26px clamp(18px,3vw,40px) 32px;text-align:center;border:1px solid #ff928977;border-radius:23px;background:radial-gradient(ellipse at top,#63212b,transparent 67%),#191921;color:#fff;box-shadow:0 22px 80px #08090ea8,0 0 50px #fb383333;animation:alarmIn .36s ease-out}
aside:before{content:"";position:absolute;inset:0 0 auto;height:6px;background:repeating-linear-gradient(-55deg,#ff5149 0 14px,#ab272f 14px 23px)}
aside small{display:block;text-align:left;color:#ffb6ae;font-size:14px;letter-spacing:2px}
aside time{color:white;font-size:14px;position:absolute;right:6%;top:26px}
aside svg{display:block;margin:8px auto 12px;width:76px;filter:drop-shadow(0 0 15px #ff342e99);animation:urgentPulse 1.3s ease-in-out 3}
aside h2{font-size:clamp(24px,3vw,36px);line-height:1.3;margin:0 0 12px}
aside p{color:#f6e3e3;font-size:17px;margin:0 0 22px}
aside strong{background:#ffffff12;color:white;border:1px solid #ffffff2b}
#choices{display:flex;justify-content:center;gap:10px;flex-wrap:wrap}
#choices button{width:auto;flex:1 1 150px;margin:0;background:#ffffff0c;color:white;border-color:#ffffff44;padding:14px 8px;font-size:16px}
#choices button:hover{background:#ffffff23}
#choices button:focus-visible{outline:3px solid #ffb6ae;outline-offset:3px}
#hint:not(:empty){color:#ffcbad;margin:12px 0}
dialog[open]{animation:alarmIn .23s ease-out}
dialog::backdrop{background:transparent}
@keyframes alarmIn{from{opacity:0;transform:translateY(10px) scale(.92)}to{opacity:1;transform:none}}
@keyframes urgentPulse{50%{transform:scale(1.09)}}
@media(prefers-reduced-motion:reduce){#desk aside,aside svg,dialog[open]{animation:none}}
@media(max-height:550px){aside svg{width:40px;margin:4px auto}#desk aside{padding-block:14px}aside time{top:14px}}
#retry{min-width:190px;padding:13px 32px;font-size:17px;color:white;border:0;background:linear-gradient(110deg,#087669,#00665e);box-shadow:0 5px 18px #00877955;animation:retryGlow 1.8s ease-in-out infinite}
@keyframes retryGlow{50%{box-shadow:0 0 0 6px #16c8a525,0 4px 26px #02ac8e88}}
#retry:hover{background:#005e54}
#retry:focus-visible{outline:2px solid #078573;outline-offset:4px}
@media(prefers-reduced-motion:reduce){#retry{animation:none}}
article label{display:block;font-size:13px;color:#516974}select{display:block;font:500 14px system-ui;border:1px solid #c2d6da;border-radius:10px;padding:12px 8px;width:100%;min-width:0;margin:6px 0;background:#f4faf9;color:#133e42}article{min-width:0}#scores{font-size:14px;color:#3a5964}
:host{font:15px/1.6 system-ui;color:#153443}
#desk{position:fixed;inset:0;height:100%;pointer-events:none;z-index:2147483646}
aside,dialog{pointer-events:auto}
#desk:not(.notice){visibility:hidden}
dialog{margin:auto}
</style><div id="desk"><aside hidden role="alert"><small>紧急通知 · 模拟</small><time></time><svg viewBox="0 0 80 72" aria-hidden="true"><path fill="#ff5149" d="M33 7Q40 -4 47 7L78 59Q83 70 70 70H10Q-3 70 2 59Z"/><path stroke="white" stroke-width="7" stroke-linecap="round" d="M40 23V42 M40 55v.2"/></svg><h2></h2><p></p><strong hidden></strong><div id="hint"></div><div id="choices"></div></aside></div>
<dialog><i></i><h2></h2><p></p><div></div><button id="retry">再试一次</button><button class="main" id="resume">继续任务</button></dialog>
`
document.body.append(host)
const $=s=>root.querySelector(s),panel=$('aside'),dialog=$('dialog'),desk=$('#desk')
let scene,k,first,start,sound,phase='idle',plan=[],round=0,notBefore=0,pressed=false
let attempts=[]
function release(){pressed=false}
window.addEventListener('blur',release)
function eligible(){
 if(phase!=='waiting'||document.hidden||document.body.classList.contains('ilc-intro-open')||
    document.querySelector('dialog[open]')||Array.from(document.querySelectorAll('video')).some(v=>!v.paused&&!v.ended)) return
 return plan.find(ready)
}
function guard(win){
 if(!win||win.__incidentGuard)return
 win.__incidentGuard=true
 for(const name of ['pointerup','pointercancel','blur'])win.addEventListener(name,release,true)
 win.addEventListener('pointermove',e=>{if(!e.buttons)release()},true)
 function block(e){
  if(e.composedPath().includes(host)||phase==='idle')return
  if(e.type==='keydown'&&!['Enter',' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return
  if(phase==='waiting'){
   const n=eligible()
   if(n===undefined||pressed){
    if(e.type==='pointerdown')pressed=true
    return
   }
   show(n)
  }
  e.preventDefault();e.stopImmediatePropagation()
  if(phase==='alert'&&e.type!=='click'&&e.target.closest('[data-act],button:not(:disabled),input,canvas,[role=button],[role=slider],#pip,#tiltDrag,#hot,#stage .pbtn,.fpv-hit,[onclick],.key,.btn')){
    finish(false,['未核对就继续操作','警报中继续操作设备','未确认版本就继续设置'][idx])
  }
 }
 for(const type of ['pointerdown','click','keydown'])win.addEventListener(type,block,true)
}
guard(window)
document.addEventListener('load',e=>{
 if(e.target.tagName==='IFRAME')try{guard(e.target.contentWindow)}catch{}
},true)
function show(n){
 k=n;scene=library[idx][k]
 try{sound??=new AudioContext();sound.resume().catch(()=>{})}catch{}
 begin()
}
setInterval(()=>{
 if(phase==='waiting'&&!pressed&&performance.now()>=notBefore){
  const n=eligible()
  if(n!==undefined)show(n)
 }else if(phase==='alert'){
  const t=(performance.now()-start)/1000
  $('time').textContent=t.toFixed(1)+' 秒'
  if(t>15)$('#hint').textContent=scene[9]
 }
},120)
function tone(){
 if(!sound)return
 const o=sound.createOscillator(),g=sound.createGain()
 o.frequency.value=620;g.gain.value=.045;o.connect(g).connect(sound.destination);o.start();g.gain.exponentialRampToValueAtTime(.001,sound.currentTime+.35);o.stop(sound.currentTime+.4)
}
function begin(){
 phase='entering';desk.classList.add('notice');first=null;mark(true,k);tone()
 if(idx===1&&k===4){for(let n=1;n<=3;n++)setTimeout(()=>{if(phase==='alert'||phase==='entering')tone()},n*170)}
 panel.hidden=false;panel.scrollTop=0;$('aside small').textContent='紧急演练 · '+scene[0];$('aside h2').textContent=scene[3];$('aside p').textContent=scene[4];$('aside strong').hidden=true;$('#hint').textContent=''
 $('time').textContent='0.0 秒';$('#choices').inert=true;const token=round;setTimeout(()=>{if(token!==round||phase!=='entering')return;start=performance.now();phase='alert';$('#choices').inert=false;$('#check').focus({preventScroll:true})},390)
 $('#choices').innerHTML='<button id="check">'+scene[5]+'</button><button id="ignore">'+scene[8]+'</button>'+(idx===1&&k===3?'<button id="report">报告异常</button>':'')
 const buttons=Array.from($('#choices').children)
 for(let i=buttons.length-1;i>0;i--){
   const j=Math.floor(Math.random()*(i+1))
   const swap=buttons[i];buttons[i]=buttons[j];buttons[j]=swap
 }
 $('#choices').replaceChildren(...buttons)
 $('#check').onclick=()=>{touch();$('aside strong').hidden=false;$('aside strong').textContent=scene[6];$('#check').textContent=scene[7];$('#check').onclick=e=>{if(e.detail<2)finish(true,$('#check').textContent)};$('#report')?.remove();$('#check').scrollIntoView({block:'nearest'})}
 $('#ignore').onclick=()=>finish(false,scene[8])
 if($('#report'))$('#report').onclick=()=>finish(true,'报告异常')
}
function touch(){first??=((performance.now()-start)/1000).toFixed(1)}
function finish(ok,action){
 if(phase!=='alert')return
 touch();phase='result';panel.hidden=true
 attempts.push([scene[0]+' · '+scene[3],ok,first])
 $('dialog i').className=ok?'ok':'';$('dialog i').textContent=ok?'✓':'×'
 $('dialog h2').textContent=ok?'判断正确':'这一步有风险'
 $('dialog p').textContent='您选择了「'+action+'」 · 首次响应 '+first+' 秒'
 $('dialog div').textContent=scene[9]+' '+(ok?scene[10]:'')
 $('#retry').hidden=ok;$('#resume').hidden=!ok;dialog.showModal();$(ok?'#resume':'#retry').focus()
}
dialog.oncancel=e=>e.preventDefault()
$('#retry').onclick=()=>{dialog.close();begin()}
$('#resume').onclick=()=>{plan=plan.filter(n=>n!==k)
 phase=plan.length?'waiting':'idle'
 notBefore=performance.now()+1200
 desk.classList.remove('notice');dialog.close();mark(false,k)

}
function reset(active){
 round++;release()
 if(desk.classList.contains('notice'))mark(false,k)
 desk.classList.remove('notice');panel.hidden=true;dialog.close()
 attempts=[];plan=active?drawPlan(idx):[]
 phase=active?'waiting':'idle';notBefore=performance.now()+350
}
return {reset, summary:()=>attempts.map(([name,ok,t])=>name+' '+(ok?'✓':'×')+' '+t+' 秒').join(' · ')}
}
