// Offline ephemeris: LST, hour angle, altitude/azimuth, usable hours, rise/set. No network.
const E=(()=>{
const R=Math.PI/180,STEP=5,mod=(x,m)=>((x%m)+m)%m;
const jd=d=>d.getTime()/864e5+2440587.5,gmst=j=>280.46061837+360.98564736629*(j-2451545);
function altaz(ra,dec,lat,lon,j){const H=mod(gmst(j)+lon-ra,360)*R,p=lat*R,d=dec*R,ch=Math.cos(H);
 return{alt:Math.asin(Math.sin(p)*Math.sin(d)+Math.cos(p)*Math.cos(d)*ch)/R,
  az:mod(Math.atan2(-Math.sin(H)*Math.cos(d),Math.sin(d)*Math.cos(p)-Math.cos(d)*ch*Math.sin(p))/R,360)}}
function sunAlt(lat,lon,j){const n=j-2451545,g=(357.528+.9856003*n)*R,l=(280.46+.9856474*n+1.915*Math.sin(g)+.02*Math.sin(2*g))*R,e=(23.439-4e-7*n)*R;
 return altaz(Math.atan2(Math.cos(e)*Math.sin(l),Math.cos(l))/R,Math.asin(Math.sin(e)*Math.sin(l))/R,lat,lon,j).alt}
// A night belongs to the evening date ds ("YYYY-MM-DD"); samples every 5 min across the window.
function night(p,ds){const[y,m,d]=ds.split("-").map(Number),[fh,fm]=p.from.split(":").map(Number),[th,tm]=p.to.split(":").map(Number);
 const len=mod(th*60+tm-fh*60-fm,1440)||1440,t0=new Date(y,m-1,d,fh,fm),s=[];
 for(let k=0;k<len/STEP;k++){const t=new Date(t0.getTime()+k*STEP*6e4),j=jd(t);s.push({t,j,g:gmst(j)+p.lon,dark:!p.clip||sunAlt(p.lat,p.lon,j)<-18})}
 return{s,dark:s.filter(x=>x.dark).length*STEP/60}}
function usable(t,N,p,full){const ra=t.coordinates.ra_deg,de=t.coordinates.dec_deg,mx=90-Math.abs(p.lat-de);
 if(!full&&mx<p.minAlt)return{h:0,start:null,end:null,peak:mx,peakT:null}; // can never reach the minimum altitude here
 const a=Math.sin(p.lat*R)*Math.sin(de*R),b=Math.cos(p.lat*R)*Math.cos(de*R),sm=Math.sin(p.minAlt*R);let c=0,f=-1,l=-1,pk=-2,pi=0;
 for(let i=0;i<N.s.length;i++){const x=N.s[i],v=a+b*Math.cos((x.g-ra)*R);if(v>pk){pk=v;pi=i}if(v>=sm&&x.dark){c++;if(f<0)f=i;l=i}}
 return{h:c*STEP/60,start:f<0?null:N.s[f].t,end:l<0?null:new Date(N.s[l].t.getTime()+STEP*6e4),peak:Math.asin(Math.min(1,pk))/R,peakT:N.s[pi].t}}
// Horizon (0°) rise and set within 24 h from noon of the evening date.
function riseSet(t,p,ds){const[y,m,d]=ds.split("-").map(Number),t0=new Date(y,m-1,d,12),ra=t.coordinates.ra_deg,de=t.coordinates.dec_deg;
 let prev=null,r=null,s=null;
 for(let k=0;k<=288;k++){const x=new Date(t0.getTime()+k*STEP*6e4),a=altaz(ra,de,p.lat,p.lon,jd(x));
  if(prev!==null){if(prev<0&&a.alt>=0&&!r)r={t:x,az:a.az};if(prev>=0&&a.alt<0&&r&&!s)s={t:x}}prev=a.alt}
 return{r,s,k:r?"ok":(de>0?(90-p.lat<de?"circ":"never"):(-(90-p.lat)>de?"never":"circ"))}}
// Moon: low-precision position (about 1 degree), phase and separation. Parallax is ignored.
function moon(j){const d=j-2451543.5,s=Math.sin,c=Math.cos,rd=x=>x*R,N=rd(125.1228-.0529538083*d),w=rd(318.0634+.1643573223*d),M=rd(115.3654+13.0649929509*d),e=.0549;
 let u=M+e*s(M)*(1+e*c(M));for(let k=0;k<6;k++)u-=(u-e*s(u)-M)/(1-e*c(u));
 const xv=60.2666*(c(u)-e),yv=60.2666*Math.sqrt(1-e*e)*s(u),vw=Math.atan2(yv,xv)+w,r=Math.hypot(xv,yv),i=rd(5.1454);
 let lo=Math.atan2(r*(s(N)*c(vw)+c(N)*s(vw)*c(i)),r*(c(N)*c(vw)-s(N)*s(vw)*c(i)))/R,la=Math.asin(s(vw)*s(i))/R;
 const Msd=356.047+.9856002585*d,Ms=rd(Msd),Ls=282.9404+4.70935e-5*d+Msd,Lm=(N+w+M)/R,D=rd(Lm-Ls),F=rd(Lm-N/R),Mm=M;
 lo+=-1.274*s(Mm-2*D)+.658*s(2*D)-.186*s(Ms)-.059*s(2*Mm-2*D)-.057*s(Mm-2*D+Ms)+.053*s(Mm+2*D)+.046*s(2*D-Ms)+.041*s(Mm-Ms)-.035*s(D)-.031*s(Mm+Ms);
 la+=-.173*s(F-2*D)-.055*s(Mm-F-2*D)-.046*s(Mm+F-2*D)+.033*s(F+2*D)+.017*s(2*Mm+F);
 const sl=Ls+1.915*s(Ms)+.02*s(2*Ms),el=mod(lo-sl,360),ep=rd(23.4393-3.563e-7*d),x=c(rd(lo))*c(rd(la)),y=s(rd(lo))*c(rd(la)),z=s(rd(la));
 return{ra:mod(Math.atan2(y*c(ep)-z*s(ep),x)/R,360),dec:Math.asin(y*s(ep)+z*c(ep))/R,ill:(1-c(rd(el)))*50,
  ph:["New moon","Waxing crescent","First quarter","Waxing gibbous","Full moon","Waning gibbous","Last quarter","Waning crescent"][Math.floor(mod(el+22.5,360)/45)]}}
const sep=(a,b,c,d)=>Math.acos(Math.min(1,Math.max(-1,Math.sin(b*R)*Math.sin(d*R)+Math.cos(b*R)*Math.cos(d*R)*Math.cos((a-c)*R))))/R;
return{jd,altaz,sunAlt,night,usable,riseSet,moon,sep}})();
