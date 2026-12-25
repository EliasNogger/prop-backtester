// Switches to another strategy without reloading the page. The new log and the dashboard's own code are fetched first, then run in one go,
// so nothing worked out for the old strategy can stay behind. The chart, its candles, the open tab and the chosen settings are kept.
// This works because everything shared between the files is declared with var or function; keep it that way.
var CODE_FILES=['log','funded','quant','strat','smart','monte','normal','stages','pages','app'],BOOT=0,CARRY=null,PICKED=0;
async function pickStrategy(id,note){const me=++PICKED,old=INFO.id,name=STRATS.find(s=>s[0]==id)?.[1]||id,get=f=>fetch(f,{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error(f+' is missing');return r.text()}),at_=f=>`strategies/${id}/${f}.js`;let texts;
if(location.protocol=='file:'){localStorage.setItem('design-strategy',id);location.reload();return}
try{const info=await get(at_('info')),I=new Function(info+'\nreturn INFO')();texts=[info,...await Promise.all([at_('trades'),...(I.stops?[at_('stops')]:[]),...(I.inst.market?[`markets/${I.inst.market}.js`]:[]),...CODE_FILES.map(f=>f+'.js')].map(get))];texts.new=I}
catch(e){if(me==PICKED){setup();say(`${name} could not be loaded.`)}return}
if(me!=PICKED)return;
const same=texts.new.inst.code==INFO.inst.code&&texts.new.inst.market==INFO.inst.market,main=document.querySelector('main'),top_=main.scrollTop;
CARRY={set:{...S},per:PER(S.per),usual:S.sz==SZ0,acc,tab};tip(null);
// Take the old drawings off now, while their list still exists; a drawing still being made sees the new gen and removes itself.
gen++;if(CH)drop([...box.values(),...det.values()].flat().filter(Boolean));
if(!same){try{W?.remove()}catch{}W=CH=ready=cache=dcache=dgot=loaded=undefined;sym='';$('tv').innerHTML=''}
LOG=STOPS=MARKET=MKT=undefined;BOOT++;
try{for(const t of texts)(0,eval)(t);localStorage.setItem('design-strategy',id);history.replaceState(0,'',location.pathname+'#'+tab);main.scrollTop=top_;if(note)say(note);$('set').querySelector('[data-s]')?.focus({preventScroll:true})}
catch(e){console.error(e);if(id!=old)pickStrategy(old,`${name} has a problem in its log, so nothing was changed.`)}finally{CARRY=null}}
// A short message next to the settings.
function say(t){const a=$('set').querySelector('.act');if(a)a.textContent=t}
