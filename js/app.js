const $=s=>document.querySelector(s),KEY="dsoPlanner.v1";
const mq=new URLSearchParams(location.search).get("mobile"),mob=mq==="1"||(mq!=="0"&&((window.matchMedia&&matchMedia("(max-width:700px)").matches)||/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)));
document.documentElement.classList.toggle("mob",mob);
const DEF={gear:{scopes:[{n:"ES 150/750",ap:150,fl:750,g:false},{n:"SV165",ap:40,fl:160,g:false}],cams:[{n:"SV605CC",w:11.28,h:11.28,g:false},{n:"ASI662MC",w:5.57,h:3.13,g:true}]},
 p:{bortle:7.7,from:"19:30",to:"04:30",minAlt:30,pref:3,prime:6,lat:17.39,lon:78.49,clip:true}};
const clone=o=>JSON.parse(JSON.stringify(o));
let cfg=(()=>{try{const s=JSON.parse(localStorage.getItem(KEY));if(s&&s.gear&&s.p)return{gear:s.gear,p:{...DEF.p,...s.p}}}catch(e){}return clone(DEF)})();
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(cfg))}catch(e){}};
const get=(o,k)=>k.split(".").reduce((a,x)=>a&&a[x],o),set=(o,k,v)=>{const a=k.split("."),l=a.pop();a.reduce((x,y)=>x[y],o)[l]=v};
const ymd=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const addD=(ds,k)=>{const[y,m,d]=ds.split("-").map(Number);return ymd(new Date(y,m-1,d+k))};
// Before the night window ends (e.g. 01:00), "today" is the night that started yesterday evening.
const today=()=>{const n=new Date(),[h,m]=cfg.p.to.split(":").map(Number);if(cfg.p.to<cfg.p.from&&n.getHours()*60+n.getMinutes()<h*60+m)n.setDate(n.getDate()-1);return ymd(n)};
const st={view:"day",date:today(),q:"",type:"",all:false,open:new Set(),tbl:new Set(),mo:new Set(),at:{},hz:"6m",yr:"",timer:null};let vis=null;
let cat=[];const byId={};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const flat=v=>v==null?[]:typeof v==="object"?Object.values(v).flatMap(flat):[v];
const norm=s=>String(s).toLowerCase().replace(/’/g,"'"),comps=s=>s.split(/\s*(?:\/|&)\s*/);
const tm=d=>d?d.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit",hour12:false}):"—";
const compass=a=>["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"][Math.round(a/22.5)%16];
// FOV (deg) = sensor (mm) / focal length (mm) x 57.3, per axis. Guiding gear is excluded everywhere.
const imaging=()=>({s:cfg.gear.scopes.filter(s=>!s.g&&s.fl>0),c:cfg.gear.cams.filter(c=>!c.g&&c.w>0&&c.h>0)});
const fovOf=(s,c)=>({w:c.w/s.fl*57.3,h:c.h/s.fl*57.3});
const P=(s,f)=>s<=f?1:Math.ceil((s-f*.1)/(f*.9)); // panels along one axis, 10% overlap
function rig(t){const a=t.fov_from_earth.major_arcmin/60,b=t.fov_from_earth.minor_arcmin/60,{s,c}=imaging(),pr=[];
 s.forEach(x=>c.forEach(y=>{const f=fovOf(x,y),n1=P(a,f.w)*P(b,f.h),n2=P(a,f.h)*P(b,f.w),r=n1<=n2,cols=r?P(a,f.w):P(a,f.h),rows=r?P(b,f.h):P(b,f.w);
  pr.push({x,y,f,n:cols*rows,g:cols+"×"+rows,fit:Math.min(Math.max(a/f.w,b/f.h),Math.max(a/f.h,b/f.w))})}));
 if(!pr.length)return{label:"Add a non-guiding scope and camera in Gear",cue:"No rig"};
 pr.sort((p,q)=>p.f.w*p.f.h-q.f.w*q.f.h); // narrowest field first; up to 6 panels (3×2) allowed
 const k=pr.find(p=>p.n<=6)||pr.reduce((m,p)=>p.n<m.n?p:m),tight=k.n===1&&k.fit>.9;
 const mode=k.n===1?(k===pr[0]?"Single frame":"Widefield single"):k.n<=6?k.g+" mosaic":"Exceeds frame ("+k.g+" panels)";
 return{label:`${k.x.n} + ${k.y.n} (${mode}${tight?", tight fit":""})`,cue:mode+(tight?", tight fit":"")}}
function renderGear(){const g=cfg.gear,i=(k,ty,ph)=>`<input ${ty==="number"?'type="number" step="any" min="0"':""} data-k="${k}" value="${esc(get(cfg,k))}" placeholder="${ph}" aria-label="${ph}">`,
 gd=k=>`<label class="chk" title="Tick only for dedicated guiding hardware. It stays saved but is left out of imaging, framing and mosaic suggestions."><input type="checkbox" data-k="${k}" ${get(cfg,k)?"checked":""}> Guiding</label>`;
 $("#gear").innerHTML=`<h3>Scopes (${g.scopes.length}/5)</h3>`+g.scopes.map((s,n)=>`<div class="gr">${i(`gear.scopes.${n}.n`,"text","Scope name")}${i(`gear.scopes.${n}.ap`,"number","Aperture mm")}${i(`gear.scopes.${n}.fl`,"number","Focal length mm")}${gd(`gear.scopes.${n}.g`)}<button class="x" data-rm="scopes.${n}" aria-label="Remove scope">✕</button></div>`).join("")
 +`<button data-add="scopes" ${g.scopes.length>=5?"disabled":""}>Add scope</button><h3>Cameras (${g.cams.length}/5)</h3>`+g.cams.map((s,n)=>`<div class="gr">${i(`gear.cams.${n}.n`,"text","Camera name")}${i(`gear.cams.${n}.w`,"number","Sensor width mm")}${i(`gear.cams.${n}.h`,"number","Sensor height mm")}${gd(`gear.cams.${n}.g`)}<button class="x" data-rm="cams.${n}" aria-label="Remove camera">✕</button></div>`).join("")
 +`<button data-add="cams" ${g.cams.length>=5?"disabled":""}>Add camera</button> `}
function fovHTML(){const{s,c}=imaging();if(!s.length||!c.length)return'<p class="mu">Add a non-guiding scope and camera.</p>';
 return`<div class="sc"><table><tr><th></th>${c.map(y=>`<th>${esc(y.n)}</th>`).join("")}</tr>${s.map(x=>`<tr><th>${esc(x.n)}</th>${c.map(y=>{const f=fovOf(x,y);return`<td>${f.w.toFixed(2)}° × ${f.h.toFixed(2)}°</td>`}).join("")}</tr>`).join("")}</table></div><p class="mu">FOV = sensor size ÷ focal length × 57.3, per axis. Guiding gear is left out.</p>`}
const fd=ds=>{const[y,m,d]=ds.split("-").map(Number);return new Date(y,m-1,d).toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short",year:"numeric"})};
// Status colour: green at or above your minimum altitude, orange above the horizon but below it, red below the horizon.
const stat=a=>a<0?["rd","Below the horizon"]:a<cfg.p.minAlt?["o","Above the horizon, below your minimum altitude"]:["g","At or above your minimum altitude"];
const azalt=(t,d)=>{const a=E.altaz(t.coordinates.ra_deg,t.coordinates.dec_deg,cfg.p.lat,cfg.p.lon,E.jd(d)),[k,l]=stat(a.alt);return{k,l,alt:a.alt,txt:`Alt ${a.alt.toFixed(1)}°  Az ${a.az.toFixed(1)}° ${compass(a.az)}`}};
const live=t=>{const x=azalt(t,new Date());return x.txt+(x.k==="rd"?" (below horizon)":"")};
const lvHTML=t=>{const x=azalt(t,new Date());return`<span class="s lv" data-t="${t.id}"><i class="dot live ${x.k}" title="${x.l}"></i><span class="lt">${x.txt}</span></span>`};
const ldt=d=>ymd(d)+"T"+String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");
const atHTML=(t,v)=>{const d=new Date(v);if(!v||isNaN(d))return"Pick a date and time";const x=azalt(t,d);return`<i class="dot ${x.k}" title="${x.l}"></i>${x.txt}${x.k==="rd"?" (below horizon)":""}`};
const ln=(a,b,k)=>`<div class="ln${k?" key":""}"><b>${a}:</b> ${b}</div>`,grp=(h,i)=>`<h4>${h}</h4>`+i.join("");
function periods(){const td=today(),[Y,M]=td.split("-").map(Number);
 const mon=(y,m)=>{const cur=y===Y&&m===M-1;return{k:y+"-"+m,m,cur,label:new Date(y,m,1).toLocaleDateString(undefined,{month:"long",year:"numeric"}),ref:cur?td:ymd(new Date(y,m,15)),from:cur?td:ymd(new Date(y,m,1)),to:ymd(new Date(y,m+1,0))}};
 if(st.yr){const y=+st.yr,s=y===Y?M-1:0;return Array.from({length:12-s},(_,i)=>mon(y,s+i))}
 if(st.hz==="week")return Array.from({length:7},(_,i)=>{const d=addD(td,i);return{k:d,day:true,cur:i===0,label:fd(d),ref:d,from:d,to:d}});
 const c={month:1,"6m":6,"1y":12}[st.hz]||6;return Array.from({length:c},(_,i)=>mon(Y+Math.floor((M-1+i)/12),(M-1+i)%12))}
const visOK=()=>{const m=vis.meta,p=cfg.p;return m.lat===p.lat&&m.lon===p.lon&&m.from===p.from&&m.to===p.to&&m.minAlt===p.minAlt&&m.clip===p.clip&&m.tz===Intl.DateTimeFormat().resolvedOptions().timeZone};
function monthStat(t,pd,NN){if(vis&&!pd.cur&&!pd.day&&visOK()){const v=vis.m[pd.m][t.id];if(v)return{h:v[0],lo:v[1],hi:v[2]}}
 const hs=NN.map(x=>E.usable(t,x.N,cfg.p).h);return{h:hs[NN.findIndex(x=>x.ds===pd.ref)],lo:Math.min(...hs),hi:Math.max(...hs)}}
function pick(pd,hf){let hid=0;const q=norm(st.q).split(/\s+/).filter(Boolean),rows=[];
 cat.forEach(t=>{if(st.type&&!comps(t.object_type).includes(st.type))return;const r=rig(t);
  if(q.length){const b=norm(flat(t).join(" ")+" "+r.label),c=b.replace(/\s/g,"");if(!q.every(w=>b.includes(w)||c.includes(w)))return}
  const u=hf(t);if(!st.all&&u.h<cfg.p.pref){hid++;return}rows.push({t,u,r})});
 const q4=h=>Math.round(h*4),pk=x=>x.u.peak??90-Math.abs(cfg.p.lat-x.t.coordinates.dec_deg); // ties at 0.25 h, then peak altitude, difficulty, magnitude
 rows.sort((a,b)=>q4(b.u.h)-q4(a.u.h)||pk(b)-pk(a)||a.t.difficulty-b.t.difficulty||a.t.magnitude-b.t.magnitude);return{rows,hid}}
function monthTable(t,pd){const p=cfg.p,td=today(),[y,m]=pd.ref.split("-").map(Number);let a=ymd(new Date(y,m-1,1));const b=ymd(new Date(y,m,0)),R=[];if(st.view==="cal"&&a<td)a=td;
 for(let ds=a;ds<=b;ds=addD(ds,1)){const N=E.night(p,ds),u=E.usable(t,N,p),rs=E.riseSet(t,p,ds),mo=E.moon(N.s[N.s.length>>1].j);
  R.push(`<tr><td>${fd(ds)}</td><td>${rs.r?tm(rs.r.t):rs.k==="circ"?"Circumpolar":"Never rises"}</td><td>${rs.r?rs.r.az.toFixed(0)+"° "+compass(rs.r.az):"—"}</td><td>${rs.s?tm(rs.s.t):"—"}</td><td>${u.peak.toFixed(0)}° at ${tm(u.peakT)}${u.h?"":" (below minimum)"}</td><td>${tm(u.start)}</td><td>${tm(u.end)}</td><td>${mo.ill.toFixed(0)}% ${mo.ph}</td></tr>`)}
 return R.length?`<div class="sc"><table><tr><th>Date</th><th>Rise Time</th><th>Rise Azimuth</th><th>Set Time</th><th>Altitude / Peak Context</th><th>Ideal Start Time</th><th>Ideal End Time</th><th>Moon</th></tr>${R.join("")}</table></div>`:'<p class="mu">No upcoming dates this month.</p>'}
function detail(t,r,pd,key){const p=cfg.p,NN=E.night(p,pd.ref),u=E.usable(t,NN,p),rs=E.riseSet(t,p,pd.ref),c=t.coordinates,e=esc,atv=st.at[key]||ldt(u.start||NN.s[0].t),mo=E.moon(NN.s[NN.s.length>>1].j),sp=E.sep(c.ra_deg,c.dec_deg,mo.ra,mo.dec);
 const rise=rs.k==="ok"?`${tm(rs.r.t)} at azimuth ${rs.r.az.toFixed(0)}° ${compass(rs.r.az)}`:rs.k==="circ"?"Circumpolar (never sets)":"Never rises at this latitude",on=st.tbl.has(key);
 return'<div class="d">'+grp("Object",[ln("Target ID",t.id),ln("Catalog ID",e(t.catalog_id)),ln("Constellation",e(t.constellation)),ln("Object type",e(`${t.object_type} (${t.subtype})`)),ln("Coordinates (J2000)",`RA ${e(c.ra)}, Dec ${e(c.dec)}`),ln("Magnitude",t.magnitude),ln("Angular size",e(t.fov_from_earth.angular_size_deg)),ln("Altitude / azimuth at chosen date and time",`<span class="at"><input type="datetime-local" data-at="${key}" value="${atv}" aria-label="Date and time"><span data-atr="${key}">${atHTML(t,atv)}</span></span>`,1)])
+grp("Session on "+fd(pd.ref),[ln("Recommended rig",e(r.label),1),ln("Usable hours",`${u.h.toFixed(1)} h above ${p.minAlt}°`,1),ln("Ideal start",tm(u.start),1),ln("Ideal end",tm(u.end),1),ln("Moon (mid-night)",`${mo.ill.toFixed(0)}% ${mo.ph}, ${sp.toFixed(0)}° from this target${/Moonless/i.test(t.filter_type)&&mo.ill>25?" (catalog advises moonless nights)":""}`,1),ln("Peak altitude",`${u.peak.toFixed(0)}° at ${tm(u.peakT)}`),ln("Rise",rise),ln("Set",rs.s?tm(rs.s.t):"—")])
 +grp("Imaging plan",[ln("Recommended filter",e(t.filter_type),1),ln("Ideal integration",e(t.ideal_integration),1),ln("Minimum integration",e(t.min_integration)),ln("Spectral profile",e(t.spectral_profile)),ln("Emitted elements",e(t.emitted_elements.join(", ")))])
 +grp("Ratings and visibility",[ln("Difficulty",t.difficulty+" of 5"),ln("Visibility rating",t.visibility_rating+" of 10"),ln("Peak transit month",e(t.peak_transit_month)),ln("Max altitude at your latitude",(90-Math.abs(p.lat-c.dec_deg)).toFixed(1)+"°"),ln("Catalog suggested min altitude",t.base_min_altitude_deg+"°")])
 +`<button class="mt" data-mt="${key}">${on?"Hide month data":"Get full month calendar"}</button>`+(on?monthTable(t,pd):"")+"</div>"}
function row({t,u,r},k,pd){const key=pd.k+"|"+t.id,o=st.open.has(key),c=t.coordinates,rg=u.lo!=null&&u.hi-u.lo>.05?` (${u.lo.toFixed(1)} to ${u.hi.toFixed(1)} h across the month)`:"";
 return`<button class="r" data-id="${key}" aria-expanded="${o}"><span class="rk">${k}</span><span class="tx"><span class="t">${esc(t.name)}${u.h>=cfg.p.prime?'<b class="pr">Prime</b>':""}</span>${lvHTML(t)}<span class="s">${esc(t.catalog_numbers.join(", "))}</span><span class="s">RA ${esc(c.ra)}   Dec ${esc(c.dec)}</span><span class="s hl">${u.h.toFixed(1)} h usable${rg}</span><span class="s">${esc(r.cue)}, difficulty ${t.difficulty}/5, visibility ${t.visibility_rating}/10</span></span><i class="cv"></i></button>`+(o?detail(t,r,pd,key):"")}
function dayHTML(){const p=cfg.p,pd={k:"day",day:true,ref:st.date,from:st.date,to:st.date},N=E.night(p,st.date),mo=E.moon(N.s[N.s.length>>1].j),{rows,hid}=pick(pd,t=>E.usable(t,N,p));
 $("#info").textContent=`${fd(st.date)}: night ${p.from} to ${p.to} (${N.dark.toFixed(1)} h counted as dark), minimum altitude ${p.minAlt}°, Bortle ${p.bortle}, Moon ${mo.ill.toFixed(0)}% ${mo.ph}. ${rows.length} targets shown${hid?`, ${hid} hidden below ${p.pref} h`:""}.`;$("#dp").value=st.date;
 return rows.map((x,i)=>row(x,i+1,pd)).join("")||'<p class="mu">No targets match.</p>'}
function calHTML(){$("#info").textContent="Upcoming nights only. Each month is ranked on its 15th (today for the current month); the range shows the best and worst of three nights.";let out="";
 periods().forEach(pd=>{const open=st.mo.has(pd.k);let body="",n="";
  if(open){const NN=[...new Set([pd.from,pd.ref,pd.to])].map(ds=>({ds,N:E.night(cfg.p,ds)})),{rows,hid}=pick(pd,t=>monthStat(t,pd,NN));n=rows.length+" targets";
   body=rows.map((x,i)=>row(x,i+1,pd)).join("")||'<p class="mu">No targets match.</p>';if(hid)body+=`<p class="mu">${hid} hidden below ${cfg.p.pref} h</p>`}
  out+=`<section class="mo"><button class="mh" data-pk="${pd.k}" aria-expanded="${open}"><span>${pd.label}${pd.cur?'<b class="pr">Now</b>':""}</span><span class="s">${n}</span><i class="cv"></i></button>${body}</section>`});return out}
const sum=()=>{const p=cfg.p,i=imaging();$("#sum").textContent=`${p.lat}, ${p.lon} | ${p.from} to ${p.to} | min ${p.minAlt}° | ${i.s.length} imaging scope${i.s.length===1?"":"s"}, ${i.c.length} imaging camera${i.c.length===1?"":"s"}`};
function refresh(){if(!cat.length)return;const day=st.view==="day";$("#dayc").hidden=!day;$("#calc").hidden=day;$("#vDay").classList.toggle("on",day);$("#vCal").classList.toggle("on",!day);
 $("#list").innerHTML=day?dayHTML():calHTML();if(!$("#fov").hidden)$("#fov").innerHTML=fovHTML();sum();syncTick()}
const tick=()=>{const now=new Date();document.querySelectorAll("[data-live]").forEach(el=>{el.textContent=live(byId[el.dataset.live])});
 document.querySelectorAll(".lv").forEach(el=>{const x=azalt(byId[el.dataset.t],now),d=el.firstChild,c="dot live "+x.k;el.lastChild.textContent=x.txt;if(d.className!==c){d.className=c;d.title=x.l}})};
function syncTick(){clearInterval(st.timer);st.timer=null;if(document.querySelector(".lv")&&!document.hidden){tick();st.timer=setInterval(tick,1000)}}
document.addEventListener("visibilitychange",syncTick);
const fill=()=>document.querySelectorAll('[data-k^="p."]').forEach(e=>{const v=get(cfg,e.dataset.k);e.type==="checkbox"?e.checked=!!v:e.value=v});
const tg=(s,k)=>s.has(k)?s.delete(k):s.add(k);
document.addEventListener("input",e=>{const k=e.target.dataset.k;if(!k)return;const t=e.target;set(cfg,k,t.type==="checkbox"?t.checked:t.type==="number"?(t.value===""?0:+t.value):t.value);save();refresh()});
document.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;const d=b.dataset;
 if(d.add){const l=cfg.gear[d.add];if(l.length<5)l.push(d.add==="scopes"?{n:"",ap:0,fl:0,g:false}:{n:"",w:0,h:0,g:false});save();renderGear();refresh()}
 else if(d.rm){const[k,n]=d.rm.split(".");cfg.gear[k].splice(+n,1);save();renderGear();refresh()}
 else if(d.id){tg(st.open,d.id);refresh()}else if(d.pk){tg(st.mo,d.pk);refresh()}else if(d.mt){tg(st.tbl,d.mt);refresh()}});
const setHz=(hz,yr)=>{st.hz=hz;st.yr=yr;$("#hz").value=hz;$("#yr").value=yr;st.mo=new Set([periods()[0].k]);refresh()}; // the two horizon controls are mutually exclusive
$("#hz").onchange=e=>setHz(e.target.value||"6m","");$("#yr").onchange=e=>e.target.value?setHz("",e.target.value):setHz("6m","");
$("#jc").onclick=()=>{const k=periods()[0].k;st.mo.add(k);refresh();const el=document.querySelector(`[data-pk="${k}"]`);el&&el.scrollIntoView&&el.scrollIntoView({behavior:"smooth"})};
$("#ea").onclick=()=>{st.mo=new Set(periods().map(p=>p.k));refresh()};$("#ca").onclick=()=>{st.mo.clear();refresh()};
$("#vDay").onclick=()=>{st.view="day";refresh()};$("#vCal").onclick=()=>{st.view="cal";refresh()};
$("#fovBtn").onclick=()=>{const f=$("#fov");f.hidden=!f.hidden;if(!f.hidden)f.innerHTML=fovHTML()};
$("#d0").onclick=()=>{st.date=today();refresh()};$("#d1").onclick=()=>{st.date=addD(today(),1);refresh()};
$("#dp").onchange=e=>{if(e.target.value){st.date=e.target.value;refresh()}};
$("#q").oninput=e=>{st.q=e.target.value;refresh()};$("#type").onchange=e=>{st.type=e.target.value;refresh()};$("#all").onchange=e=>{st.all=e.target.checked;refresh()};
$("#reset").onclick=()=>{cfg=clone(DEF);save();fill();renderGear();st.date=today();refresh()};
$("#fetch").onclick=()=>{const s=$("#geo");if(!navigator.geolocation||!window.isSecureContext){s.textContent="Location needs HTTPS or localhost. Enter coordinates manually.";return}
 s.textContent="Requesting location…";navigator.geolocation.getCurrentPosition(g=>{cfg.p.lat=+g.coords.latitude.toFixed(4);cfg.p.lon=+g.coords.longitude.toFixed(4);save();fill();s.textContent="Location set.";refresh()},x=>{s.textContent="Couldn’t get location ("+x.message+"). Enter it manually."})};
document.addEventListener("input",e=>{const k=e.target.dataset.at;if(!k)return;st.at[k]=e.target.value;const r=document.querySelector(`[data-atr="${k}"]`);if(r)r.innerHTML=atHTML(byId[k.split("|")[1]],e.target.value)});
// Collapsible settings: remembered; closed by default on mobile.
const setCfg=o=>{$("#cfg").hidden=!o;$("#sum").hidden=o;$("#cfgBtn").textContent=o?"Hide settings":"Show settings";$("#cfgBtn").setAttribute("aria-expanded",o);try{localStorage.setItem(KEY+".cfg",o?"1":"0")}catch(e){}};
$("#cfgBtn").onclick=()=>setCfg($("#cfg").hidden);
const mv=$("#mv");mv.href="?mobile="+(mob?0:1);mv.textContent=mob?"Switch to desktop view":"Switch to mobile view";
let co=!mob;try{const s=localStorage.getItem(KEY+".cfg");if(s!==null)co=s==="1"}catch(e){}
const setRed=o=>{document.documentElement.classList.toggle("red",o);$("#rm").textContent=o?"Normal colours":"Red night mode";try{localStorage.setItem(KEY+".red",o?"1":"0")}catch(e){}};
$("#rm").onclick=()=>setRed(!document.documentElement.classList.contains("red"));let rd0=false;try{rd0=localStorage.getItem(KEY+".red")==="1"}catch(e){}setRed(rd0);
fill();renderGear();setCfg(co);
const Y0=new Date().getFullYear();for(let i=0;i<10;i++){const o=document.createElement("option");o.textContent=o.value=Y0+i;$("#yr").append(o)}
st.mo=new Set([periods()[0].k]);
fetch("data/monthly_visibility.json").then(r=>r.json()).then(j=>{vis=j;refresh()}).catch(()=>{});
fetch("data/master_catalog.json").then(r=>{if(!r.ok)throw new Error("HTTP "+r.status);return r.json()}).then(j=>{cat=j.targets;cat.forEach(t=>byId[t.id]=t);
 [...new Set(cat.flatMap(t=>comps(t.object_type)))].sort().forEach(x=>{const o=document.createElement("option");o.textContent=x;$("#type").append(o)});refresh()})
 .catch(e=>{$("#list").innerHTML=`<p class="mu">Couldn’t start the planner (${esc(e.message)}). If the catalog didn’t load, serve this folder over HTTP: run <code>python3 -m http.server</code> here and open localhost:8000.</p>`});
