const $=id=>document.getElementById(id), fmt=n=>n.toLocaleString('en-US'), text=(id,v)=>$(id).textContent=v
const date=t=>new Date(t).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'UTC'})+' UTC'
const duration=seconds=>Math.floor(seconds/86400)+'d '+Math.floor(seconds/3600%24)+'h '+Math.floor(seconds/60%60)+'m'
const tokens=n=>n>=1e9?(n/1e9).toFixed(3)+'B':(n/1e6).toFixed(1)+'M'
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length
let archive=false, live, historyData, rows=[], cursor, columns
const path=Array.from({length:32},(_,i)=>{
 let points=Array.from({length:121},(_,k)=>{
 const x=k*5,y=168+i*1.8-(120-i*1.5)*Math.exp(-(((x-380-i*4)/113)**2))-60*Math.exp(-(((x-570+i*3)/70)**2))+8*Math.sin(x/36+i/5)
 return x+','+y.toFixed(1)})
 return '<polyline fill="none" stroke="#65c49b" stroke-width=".8" points="'+points.join(' ')+'"/>'
})
$('terrain').innerHTML=path.join('')
function render(){
 const d=archive?historyData:live
 if(!d)return
 let done,total,metrics,details,notes
 if(archive){
  const p=d.progress, c=d.charts
  rows=[...c.loss_b300,...c.loss_tpu_s1,...c.loss_tpu_s2,...c.loss_b300_p2].map(x=>[x.step,x.loss_raw??x.loss,x.tok_s,x.grad_norm])
  done=p.current_step;total=p.total_steps
  text('title','Chronological pretraining');text('subtitle','The original 1800–2000 reading plan. The cooldown branches from the end of 1981.')
  text('stamp',date(d.generated_at_utc));text('status','Archived');$('status').style.color='#d1ddd8'
  text('phase',p.date.date_display+' · corpus position');text('remain','Original target · '+p.total_trained_tokens_b+'B tokens')
  metrics=[['Tokens read',p.trained_tokens_b+'B','Including replay'],['Training loss',d.live.loss.toFixed(4),'Final observation'],['Validation',d.live.val_bpb_all.toFixed(4),'Bits per byte · all'],['Saved vintages',d.vintages.saved.length,'Through 1981']]
  details=[['Last device','8 × B300'],['Model size','3.738B'],['First vintage',d.vintages.saved[0]],['Last vintage',1981],['Cooldown fork','42,390'],['Validation step',fmt(d.live.val_bpb_step)]]
  notes='Stage 1 reads dated documents in order. Its progress is measured against the original token plan. The 1982 material after the fork is excluded from the 1981 cooldown. Saved vintages: '+d.vintages.saved.join(', ')+'.'
 }else{
  rows=d.samples
  const last=rows.at(-1), recent=rows.slice(-20), sec=mean(recent.map(r=>r[5])), now=Date.now()
  done=Math.min(d.steps,Math.max(d.verified-d.base,last[0]+1-d.base));total=d.steps
  const left=total-done, stale=now-Date.parse(d.heartbeat)>12*60000, stalled=now-Date.parse(d.advanced)>20*60000
  const status=d.verified>=d.base+total?'Complete':stale?'Signal stale':d.state==='interrupted'?'Interrupted':!left?'Finalising':d.state!=='training'?'Between runs':stalled?'No recent steps':'Training'
  text('title','1981 cooldown');text('subtitle','Ante is revisiting selected texts through 1981, including worked maths and statistics problems.')
  text('status',status);$('status').style.color=['Training','Complete'].includes(status)?'var(--green)':'#ffce86'
  text('stamp','Signal · '+date(d.heartbeat))
  text('phase','Slice '+Math.min(6,Math.floor(done/416)+1)+' of 6 · '+(done<120?'Constant learning rate':'Linear decay'))
  text('remain',fmt(left)+' steps remaining')
  const eta=Date.parse(d.advanced)+sec*left*1000
  metrics=[['Tokens trained',tokens(done*d.batch),'of '+tokens(total*d.batch)+' in Stage 2'],['Throughput',fmt(Math.round(last[2])),'tokens per second'],['Training loss',last[1].toFixed(4),'Mean of '+recent.length+' samples · '+mean(recent.map(r=>r[1])).toFixed(4)],['Compute left',left?duration(sec*left):'0h',status==='Training'?'Est. '+date(eta):'At last measured pace']]
  const target=[1248,2080,2496].find(n=>n>done)
  details=[['Accelerator','TPU v6e-1'],['Global step',fmt(last[0])],['Step time',sec.toFixed(1)+' s'],['Learning rate',last[4].toPrecision(4)],['Gradient norm',last[3].toFixed(4)],['Next snapshot',target?'Step '+fmt(target):'Final'],['Last step seen',date(d.advanced)]]
  notes='Stage 2 starts at the end of 1981, from checkpoint 42,390. Each step trains on 2,097,152 tokens. The first 120 steps hold the learning rate constant, followed by 2,376 steps of linear decay. The six segments are equal parts of the training stream. Snapshot targets are 1,248, 2,080 and 2,496 steps.'
 }
 text('pct',(100*done/total).toFixed(2)+'%');text('count',fmt(done)+' / '+fmt(total)+' steps')
 const segments=archive?1:6
 $('track').innerHTML=Array.from({length:segments},(_,i)=>'<i><b style="width:'+Math.min(100,Math.max(0,(done/total*segments-i)*100))+'%"></b></i>').join('')
 $('metrics').innerHTML=metrics.map(([k,v,h])=>'<div class="metric"><div class="label">'+k+'</div><strong>'+v+'</strong><small>'+h+'</small></div>').join('')
 $('details').innerHTML=details.map(([k,v])=>'<div class="row">'+k+'<b>'+v+'</b></div>').join('')
 text('summary',archive?'Stage 1 and saved vintages':'How the cooldown works')
 $('notes').innerHTML='<p>'+notes+'</p><p>'+(archive?'The archived series uses the original tracker’s sampling.':'The tracker samples the trainer log. Missing steps are connected on the chart. Time estimates use up to 20 recent step durations and exclude downtime, restarts and uploads. A signal older than 12 minutes is marked stale.')+' Training loss measures fit to the current batch. Forecasting skill requires separate evaluation.</p>'
 text('refresh',archive?'Snapshot · '+date(d.generated_at_utc):'Feed updates every 6 min · '+fmt(rows.length)+' samples')
 $('data').href=archive?'stage1.json':'status.json'
 draw()
}
function configure(){
 columns=['Loss','Tokens / s','Gradient norm',...(archive?['Validation BPB']:['Learning rate','Step time (s)'])]
 $('metric').innerHTML=columns.map((label,i)=>'<option value="'+(i+1)+'">'+label+'</option>').join('')
 $('metric').value='1';$('range').value='0';cursor=null
 $('old').setAttribute('aria-pressed',archive);$('cool').setAttribute('aria-pressed',!archive)
}
const canvas=$('plot')
let visible=[]
function draw(){
 if(!rows.length)return
 const j=+$('metric').value,range=+$('range').value
 const series=archive&&j===4?historyData.charts.val_bpb.map(x=>[x.step,x.mean_all]):rows.map(r=>[r[0],r[j]])
 visible=series.filter(([x,y])=>Number.isFinite(y)&&(!range||x>series.at(-1)[0]-range))
 if(!visible.length)visible=series.slice(-1)
 const ctx=canvas.getContext('2d'),w=canvas.clientWidth,h=canvas.clientHeight,s=devicePixelRatio||1
 canvas.width=w*s;canvas.height=h*s;ctx.scale(s,s)
 const css=getComputedStyle(document.body),color=k=>css.getPropertyValue('--'+k).trim()
 const ys=visible.map(r=>r[1]),lo=Math.min(...ys),hi=Math.max(...ys),pad=(hi-lo)*.1||Math.abs(lo)*.02||.001
 const a=visible[0][0],b=visible.at(-1)[0],l=66,r=w-9,bot=h-28
 const X=x=>l+(x-a)/(b-a||1)*(r-l),Y=y=>bot-(y-lo+pad)/(hi-lo+2*pad)*(bot-12)
 const label=y=>j===2?fmt(Math.round(y)):j===5?y.toFixed(1):y.toFixed(j===4&&!archive?6:4)
 ctx.font='11px ui-monospace, monospace';ctx.fillStyle=color('muted');ctx.textAlign='right'
 for(let i=0;i<=4;i++){
  const val=lo-pad+(hi-lo+2*pad)*i/4,y=Y(val)
  ctx.fillText(label(val),l-9,y+4);ctx.strokeStyle=color('rule');ctx.beginPath();ctx.moveTo(l,y);ctx.lineTo(r,y);ctx.stroke()
 }
 const ticks=Math.min(b-a,Math.max(1,Math.floor((r-l)/85)))
 for(let i=0;i<=ticks;i++){
  let x=Math.round(a+(b-a)*i/(ticks||1));ctx.textAlign=i===0?'left':i===ticks?'right':'center';ctx.fillText(fmt(x),X(x),h-6)
 }
 ctx.beginPath();for(const [x,y] of visible)ctx.lineTo(X(x),Y(y))
 ctx.strokeStyle=color('accent');ctx.lineWidth=visible.length>600?1:2;ctx.stroke()
 const [x,y]=visible[Math.min(cursor??visible.length-1,visible.length-1)]
 ctx.lineWidth=1;ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(X(x),12);ctx.lineTo(X(x),bot);ctx.stroke()
 ctx.fillStyle=color('accent');ctx.beginPath();ctx.arc(X(x),Y(y),4,0,Math.PI*2);ctx.fill()
 text('readout','Step '+fmt(x)+'  ·  '+columns[j-1]+'  '+label(y))
}
canvas.onpointermove=e=>{
 if(!visible.length)return
 const x=visible[0][0]+(e.offsetX-66)/(canvas.clientWidth-75)*(visible.at(-1)[0]-visible[0][0])
 cursor=visible.reduce((best,p,i)=>Math.abs(p[0]-x)<Math.abs(visible[best][0]-x)?i:best,0);draw()
}
canvas.onpointerleave=()=>{cursor=null;draw()}
canvas.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();cursor=Math.max(0,Math.min(visible.length-1,(cursor??visible.length-1)+(e.key==='ArrowLeft'?-1:1)));draw()}}
$('range').onchange=$('metric').onchange=()=>{cursor=null;draw()}
window.onresize=draw;matchMedia('(prefers-color-scheme: dark)').onchange=draw
async function load(old){
 try{
  const res=await fetch(old?'stage1.json':'status.json?t='+Math.floor(Date.now()/60000),{cache:'no-store'})
  if(!res.ok)throw Error(res.status)
  const data=await res.json()
  if(old)historyData=data;else live=data
  if(archive===old){render();$('warning').hidden=true}
 }catch(e){$('warning').hidden=false;text('warning','Could not refresh the feed. Showing the last available reading.');if(!rows.length)text('status','Offline')}
}
$('old').onclick=async()=>{if(!historyData)await load(true);if(historyData){archive=true;configure();render()}}
$('cool').onclick=()=>{archive=false;configure();render();load(false)}
configure();load(false);setInterval(()=>{if(!archive){render();load(false)}},60000)
