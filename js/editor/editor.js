// Level Editor v3.0: Explicit Fixed Terrain vs Independent Platform, Multi-Layer Drop Preview & Playtest
(() => {
"use strict";
const $ = id => document.getElementById(id);
const { Optics, EditorChecks } = window.OA;
const templates = window.OA_TEMPLATES;
const clone = obj => JSON.parse(JSON.stringify(obj));
const fmt = JSON.stringify;
const clamp = (v,lo,hi) => Math.max(lo, Math.min(hi,v));
const esc = s => String(s ?? "").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const round = x=>Math.round(x*1000)/1000;
const svg = $("board");
const glyphs = {
  ground:"M2 10h20v11H2zM5 10l-3 5m8-5-4 7m9-7-4 7m9-7-4 7",
  platform:"M3 9h18v6H3zM6 9v3m4-3v3m4-3v3m4-3v3M5 9v6M19 9v6",
  wall:"M8 2h8v20H8zM8 8h8M8 15h8",
  start:"M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8 9h8v7H8zM10 16l-2 6m6-6 2 6M4 22h16",
  goal:"M5 22V9a7 7 0 0 1 14 0v13H5ZM12 8l1.3 3.7L17 13l-3.7 1.3L12 18l-1.3-3.7L7 13l3.7-1.3Z",
  lens:"M17.5 10A7.5 7.5 0 1 1 2.5 10a7.5 7.5 0 1 1 15 0ZM15.5 15.5l6 6M7 10h6m-3-3v6",
  rail:"M4 8h16M4 16h16M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM3 5v14M21 5v14",
  passage:"M3 21V5h10v5m0 7v4H3m5-8h13m-4-4 4 4-4 4M9 2h8v4",
  mark:"M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM2 12h6m8 0h6M12 2v6m0 8v6",
  front:"M3 8h13v13H3zM8 5V3h13v13h-2",
  back:"M8 3h13v13H8zM5 8H3v13h13v-2",
  copy:"M8 8h13v13H8zM16 5V3H3v13h2",
  save:"M4 3h13l4 4v14H3V3h1ZM7 3v6h9V3M7 21v-8h10v8",
  play:"M6 3l14 9-14 9z",help:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3v.3",
  undo:"M9 5 3 11l6 6M3 11h12a6 6 0 0 1 6 6v2",
  redo:"M15 5l6 6-6 6M21 11H9a6 6 0 0 0-6 6v2",
  route:"M7 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm14-14a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM7 19h10a3.5 3.5 0 0 0 0-7H7a3.5 3.5 0 0 1 0-7h10",
  folder:"M2 7V4h8l2 3h9v3M2 7v13h18l2-10H5l-3 9",
  download:"M12 3v12M7 10l5 5 5-5M4 15v6h16v-6",reset:"M3 4v6h6M3 10a9 9 0 1 1 1 7",
  backArrow:"M21 12H3m7-7-7 7 7 7",del:"M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"
};
const icon=(type,size=17)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.65" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[type]}"/></svg>`;
for(const b of document.querySelectorAll("[data-icon]")) b.insertAdjacentHTML("afterbegin",icon(b.dataset.icon));

const labels={
  ground:"固定地形",
  platform:"独立平台",
  wall:"墙与梁",
  lens:"透镜",
  rail:"导轨",
  passage:"层门",
  start:"起点",
  goal:"终点",
  mark:"刻痕"
};
const names={left_floor:"左岸",right_floor:"右岸",door_lintel:"门楣",left_bank:"左岸",ferry_stone:"浮台",balcony:"中转台",lift_stone:"升降台",high_cliff:"高台"};
const legacyPlatformIds=new Set(["ferry_stone","lift_stone"]);

$("palette").innerHTML=Object.entries(labels).map(([k,v])=>'<button data-add="'+k+'"'+(k==="mark"?' class="span2"':"")+'>'+icon(k,k==="mark"?18:22)+v+'</button>').join("");
let serial=0;
function unique(prefix){return prefix+"-"+Date.now().toString(36)+"-"+(++serial)}

function normalizeLegacyTerrains(lv){
  let missing=0,fixedCount=0,platformCount=0;
  const rooms=[lv.solids,lv.backRoom?.solids].filter(Boolean);
  for(const list of rooms){
    for(const s of list){
      if(s.terrain!=="fixed"&&s.terrain!=="platform"){
        missing++;
        s.terrain=legacyPlatformIds.has(s.id)?"platform":"fixed";
      }
      if(s.terrain==="platform")platformCount++;
      else fixedCount++;
    }
  }
  return {missing,fixedCount,platformCount};
}

function draft(data,base){
  const lv=clone(data);
  lv.markers ||= [];
  lv.passages ||= [];
  if(lv.backRoom) lv.backRoom.markers ||= [];
  const norm=normalizeLegacyTerrains(lv);
  const importNotice=norm.missing>0?`导入旧草稿：原件未标注地形分类，已按默认规则标为「固定地形 ${norm.fixedCount} 处、独立平台 ${norm.platformCount} 处」，请在场景对象或右侧属性栏核对。`:"";
  return {lv,base,initial:clone(lv),saved:fmt(lv),undo:[],redo:[],room:0,sel:"lens",tested:"",route:"",importNotice};
}

const drafts=templates.levels.map(lv=>draft(lv,lv));
const requested = templates.levels.findIndex(lv => lv.id === location.hash.slice(1));
let tab=Math.max(0,requested),pending="",drag=null,timer,analysis;
let viewX=0,fitAll=false;
const active=()=>drafts[tab], level=()=>active().lv;
const scene=()=>active().room?level().backRoom:level();
const putBack=()=>level().backRoom ||= {solids:[],markers:[]};
const worldW=()=>Optics.getWorldWidth(level());
const viewW=()=>fitAll?worldW():Math.min(Optics.LOGIC_W,worldW());
const maxViewX=()=>Math.max(0,worldW()-Optics.LOGIC_W);
function syncView(){
  const ww=worldW();
  const wide=ww>Optics.LOGIC_W;
  if(!wide){fitAll=false;viewX=0}
  else viewX=clamp(viewX,0,ww-Optics.LOGIC_W);
  const vx=fitAll?0:viewX;
  const vw=viewW();
  svg.setAttribute("viewBox",`${vx} 0 ${vw} 720`);
  svg.style.aspectRatio=`${vw} / 720`;
  $("gridBg").setAttribute("width",String(ww));
  $("canvasSize").textContent=`${ww} × 720`;
  $("wideBar").hidden=!wide;
  document.querySelector(".sheet").classList.toggle("fit-wide",fitAll);
  if(wide){
    $("panX").max=String(ww-Optics.LOGIC_W);
    $("panX").value=String(Math.round(viewX));
    $("panX").disabled=fitAll;
    $("panReadout").textContent=fitAll?`全图 ${ww}`:`${Math.round(vx)}–${Math.round(vx+vw)}`;
    $("panAll").setAttribute("aria-pressed",String(fitAll));
  }
}
function ensureVisible(r){
  if(!r||!r.obj||fitAll||worldW()<=Optics.LOGIC_W)return;
  const o=r.obj;
  const cx=r.type==="rail"||(r.type==="mark"&&o.kind==="zone")?(o.x1+o.x2)/2:(o.x+(o.w||0)/2);
  if(cx<viewX+60||cx>viewX+Optics.LOGIC_W-60){
    viewX=clamp(cx-Optics.LOGIC_W/2,0,maxViewX());
  }
}
function note(msg){$("toast").hidden=false;$("toast").textContent=msg;clearTimeout(timer);timer=setTimeout(()=>$("toast").hidden=true,3800)}

function solidType(o){
  if(Optics.resolveSolidTerrain(o)==="platform")return "platform";
  return o.h>o.w*2?"wall":"ground";
}
function terrainTag(o){
  if(o.nonWalkable)return "[桁架]";
  return Optics.resolveSolidTerrain(o)==="platform"?"[平台]":"[固定]";
}

function records(){
  const v=level(),room=scene(),result=[];
  function add(id,type,obj,caption,list,badge=""){result.push({id,type,obj,caption:caption||labels[type],list,badge})}
  if(room){
    room.solids.forEach((o,i)=>{
      const type=solidType(o);
      const baseName=o.name||(Object.hasOwn(names,o.id)?names[o.id]:"")||labels[type]+" "+(i+1);
      add("s"+i,type,o,baseName,room.solids,terrainTag(o));
    });
    room.markers.forEach((o,i)=>add("m"+i,"mark",o,o.label||"刻痕 "+(i+1),room.markers));
  }
  v.mounts.forEach((o,i)=>{if(o.kind==="rail") add("r"+i,"rail",o,o.label,v.mounts)});
  v.passages.forEach((o,i)=>add("p"+i,"passage",o,o.name||"层门 "+(i+1),v.passages));
  if(!active().room) add("start","start",v.start);
  if((v.goal.room||0)===active().room) add("goal","goal",v.goal);
  add("lens","lens",v.initialLens,v.initialLens.m===2?"凸透镜  ×2":"凹透镜  ×½");
  return result;
}
const find=id=>records().find(o=>o.id===id);
const current=()=>find(active().sel);
const rail=()=>level().mounts.find(m=>m.id===level().initialLens.mountId&&m.kind==="rail");
const solid=r=>r&&["ground","platform","wall"].includes(r.type);
function syncLens(){
  const v=level(),l=v.initialLens,m=rail();
  if(m)Object.assign(l,Optics.getRailPoint(m,l.t||0));
  else {
    const f=v.mounts.find(m=>m.id===l.mountId);
    if(f)Object.assign(f,{defaultX:l.x,defaultY:l.y});
  }
}
function attach(id) {
  const v=level(),l=v.initialLens;
  let m=v.mounts.find(a=>a.id===id);
  if(!m){m={id:unique("free"),label:"手持镜架",kind:"free"};v.mounts.push(m)}
  Object.assign(l,{mountId:m.id,t:m.defaultT||0,inRack:false});
  syncLens();
}
function remember(){return {lv:clone(level()),room:active().room,sel:active().sel}}
function commit(prev){
  const d=active(),v=d.lv;
  if(v.backRoom&&!v.goal.room&&!v.passages.length&&!v.backRoom.solids.length&&!v.backRoom.markers.length)delete v.backRoom;
  if(fmt(prev.lv)===fmt(level())){render();return}
  try{EditorChecks.validate(level())}catch(e){Object.assign(d,prev);note(e.message);render();return}
  d.undo.push(prev);
  if(d.undo.length>90)d.undo.shift();
  d.redo=[];d.tested=d.route="";render();
}
function edit(fn){const old=remember();fn();commit(old)}
function history(from,to){
  cancel();
  const d=active();
  if(!d[from].length)return;
  d[to].push(remember());
  Object.assign(d,d[from].pop());d.route=d.tested="";render();
}
function changeRoom(room){
  active().room=room;active().sel="";pending="";render();
}
function setTab(i){tab=i;pending="";viewX=0;fitAll=false;render();$("objects").scrollTop=0}
function choose(id){active().sel=id;pending="";ensureVisible(current());render()}
function append(type,p){
  const v=level();
  if(active().room&&["ground","platform","wall","mark","goal"].includes(type))putBack();
  const room=scene();
  let id=type;
  if(type==="ground"||type==="platform"||type==="wall"){
    id="s"+room.solids.length;
    const isPlat=type==="platform",isWall=type==="wall";
    const w=isWall?36:isPlat?120:200;
    const h=isWall?160:isPlat?20:60;
    room.solids.push({
      id:unique(type),
      terrain:isPlat?"platform":"fixed",
      x:p.x-w/2,
      y:p.y,
      w,
      h
    });
  }else if(type==="goal")Object.assign(v.goal,p,{room:active().room});
  else if(type==="start"){active().room=0;Object.assign(v.start,p)}
  else if(type==="passage"){
    putBack();id="p"+v.passages.length;
    v.passages.push({id:unique("door"),name:"层门 "+(v.passages.length+1),...p});
  }else if(type==="lens"){
    Object.assign(v.initialLens,p);
    attach(v.mounts.find(m=>m.kind==="free")?.id);
  }else if(type==="rail"){
    id="r"+v.mounts.length;
    const x=clamp(p.x-100,0,Math.max(0,worldW()-200));
    const m={id:unique("rail"),kind:"rail",label:"导轨 "+(v.mounts.filter(t=>t.kind==="rail").length+1),x1:x,x2:x+200,y1:p.y,y2:p.y,socketX:x,socketY:p.y,defaultT:0};
    v.mounts.push(m);attach(m.id);
  }else if(type==="mark"){
    id="m"+room.markers.length;room.markers.push({kind:"crosshair",...p,label:"刻痕"});
  }
  active().sel=id;
}
function remove(){
  const r=current();
  if(!r?.list)return;
  edit(()=>{
    const v=level(),o=r.obj;
    r.list.splice(r.list.indexOf(o),1);
    if(r.type==="rail"&&o.id===v.initialLens.mountId)attach(v.mounts[0]?.id);
    active().sel="";
  });
}
function duplicate(){
  const r=current();
  if(!r?.list)return;
  edit(()=>{
    const o=clone(r.obj);
    if(o.id)o.id=unique(r.type);
    if(r.type==="rail")o.label+=" 副本";
    else if(r.type==="mark")o.label=(r.caption+" 副本").slice(0,60);
    else o.name=(r.caption+" 副本").slice(0,60);
    const delta=(o.x??o.x1)>worldW()-130?-30:30;
    if(r.type==="rail"||(r.type==="mark"&&o.kind==="zone")){o.x1+=delta;o.x2+=delta;if(r.type==="rail"&&o.socketX!==undefined)o.socketX+=delta}
    else o.x+=delta;
    if(r.type==="rail"){o.y1-=30;o.y2-=30;if(o.socketY!==undefined)o.socketY-=30}
    else if(solid(r))o.y-=30;
    active().sel=r.id[0]+r.list.length;r.list.push(o);
  });
}

function shape(r,selected){
  const o=r.obj;
  const isPlat=solid(r)&&Optics.resolveSolidTerrain(o)==="platform";
  const ink=selected?"#087b63":isPlat?"#7a4f17":"#283933";
  const tint=selected?"#dceee5":isPlat?"#f3e7cf":"#ecece5";
  const line=' stroke="'+ink+'" stroke-width="'+(selected?3:2.1)+'"';
  const dot=(x,y,radius,fill="#fffef9")=>'<circle cx="'+x+'" cy="'+y+'" r="'+radius+'" fill="'+fill+'"'+line+'/>';
  const path=(d,fill="none")=>'<path d="'+d+'" fill="'+fill+'"'+line+'/>';
  let s="";
  if(solid(r)){
    if(o.nonWalkable){
      const step=Math.max(12,Math.min(24,Math.round(o.h*1.35)));
      let diag="";
      for(let bx=0;bx<o.w-1;bx+=step){
        const nx=Math.min(o.w,bx+step);
        diag+="M"+bx+" 0L"+nx+" "+o.h+"M"+nx+" 0L"+bx+" "+o.h;
      }
      s='<g transform="translate('+o.x+' '+o.y+')"><rect width="'+o.w+'" height="'+o.h+'" fill="'+(selected?"rgba(220,238,229,0.55)":"rgba(255,253,248,0.12)")+'"'+line+'/><path d="'+diag+'" stroke="'+ink+'" stroke-width="1.2" opacity=".78" pointer-events="none"/></g>';
    }else if(isPlat){
      const cap=Math.min(5,o.w*0.16);
      let ticks="";
      for(let tx=12;tx<=o.w-10;tx+=20)ticks+="M"+tx+" 0V"+Math.min(7,o.h*0.45);
      if(o.w>=16)ticks+="M"+cap+" 2V"+(o.h-2)+"M"+(o.w-cap)+" 2V"+(o.h-2);
      s='<g transform="translate('+o.x+' '+o.y+')"><rect width="'+o.w+'" height="'+o.h+'" fill="'+tint+'"'+line+'/><path d="'+ticks+'" stroke="'+ink+'" stroke-width="1.5" opacity=".72"/></g>';
    }else{
      s='<g transform="translate('+o.x+' '+o.y+')"><rect width="'+o.w+'" height="'+o.h+'" fill="'+tint+'"'+line+'/><rect width="'+o.w+'" height="'+Math.min(o.h,22)+'" fill="url(#hatch)"/></g>';
    }
  }else if(r.type==="lens"){
    const c=o.m===2?"#c58939":"#4584be";
    s='<g transform="translate('+o.x+' '+o.y+')" stroke="'+(selected?"#147c65":c)+'"><circle r="'+o.r+'" stroke-width="4" fill="'+c+'" fill-opacity=".085" pointer-events="none"/><circle r="'+o.r+'" stroke="transparent" stroke-width="26" fill="none"/>'+
    '<g transform="rotate(45) translate('+o.r+' 0)"><path d="M0 0h34" stroke-width="7"/><circle cx="38" r="13" fill="white" stroke-width="3"/></g>'+
    '<circle r="22" fill="#fcfbf4" stroke-width="2"/><path d="M-10 0H10M0 -10V10" stroke-width="2"/>'+
    '<text class="tag" y="'+(-o.r+35)+'" text-anchor="middle">'+(o.m===2?"×2":"×½")+'</text></g>';
  }else if(r.type==="rail"){
    const d="M"+o.x1+" "+o.y1+"L"+o.x2+" "+o.y2;
    s='<path d="'+d+'" stroke="transparent" stroke-width="26"/><path d="'+d+'" stroke="'+(selected?ink:"#986426")+'" stroke-width="4" stroke-dasharray="8 6"/>'+dot(o.x1,o.y1,12)+dot(o.x2,o.y2,7,ink);
  }else if(r.type==="start"){
    s=dot(0,-38,8)+dot(3,-38,1.5,ink)+path("M-8 -30H8V-13H-8Z","#fff")+path("M-4 -13L-7 0M4 -13L7 0");
  }else if(r.type==="goal"||r.type==="passage"){
    s=path("M-17 0V-48a17 17 0 0 1 34 0V0Z",r.type==="goal"?"#fff3d5":"#d8e9f4")+
      (r.type==="goal"?path("M0 -45L4 -33 13 -30 4 -27 0 -16 -4 -27 -13 -30 -4 -33Z","#d79534"):path("M-10 -36H10l-6 -6M10 -24H-10l6 6"));
  }else if(r.type==="mark"&&o.kind==="zone"){
    const d="M"+o.x1+" "+(o.y-3)+"H"+o.x2;
    s='<path d="'+d+'" stroke="#648975" stroke-dasharray="6 5" stroke-width="4"/><path d="'+d+'" stroke="transparent" stroke-width="18"/>';
  }else if(o.kind==="label"){
    s='<text font-size="18" text-anchor="middle" fill="'+ink+'">'+esc(o.label)+'</text>';
  }else s=dot(0,0,8)+path("M-14 0H14M0 -14V14");
  if(!solid(r)&&!["rail","lens"].includes(r.type)&&!(r.type==="mark"&&o.kind==="zone")){
    const high=r.type==="start"?52:r.type==="mark"?23:70;
    s='<g transform="translate('+o.x+' '+o.y+')"><rect x="-18" y="-'+high+'" width="36" height="'+(high+5)+'" fill="transparent"/>'+s+'</g>';
  }
  return '<g data-object="'+r.id+'">'+s+'</g>';
}
function outline(r){
  if(!r)return "";
  const o=r.obj,ww=worldW();
  let pts=[],box="",x=o.x,y=o.y;
  if(solid(r)){
    const x2=x+o.w,y2=y+o.h, xm=clamp((x+x2)/2,15,ww-15),ym=clamp((y+y2)/2,15,705);
    pts=[["nw",x,y],["ne",x2,y],["sw",x,y2],["se",x2,y2],["n",xm,y],["s",xm,y2],["e",x2,ym],["w",x,ym]];
    if(o.w<65)pts=pts.filter(([p])=>!["n","s"].includes(p));
    if(o.h<38)pts=pts.filter(([p])=>!["w","e"].includes(p));
  }else if(r.type==="rail"){
    pts=[["one",o.x1,o.y1],["two",o.x2,o.y2]];x=o.x1;y=o.y1;
  }else if(r.type==="lens"){
    pts=[["radius",x+o.r,y],["radius",x-o.r,y],["radius",x,y-o.r],["radius",x,y+o.r]];
    y-=o.r;
  }else if(r.type==="mark"&&o.kind==="zone"){
    pts=[["left",o.x1,y],["right",o.x2,y]];x=o.x1;
  }else{
    const height=r.type==="mark"?26:r.type==="start"?53:72;
    box='<rect pointer-events="none" x="'+(x-24)+'" y="'+(y-height)+'" width="48" height="'+(height+7)+'" fill="none" stroke="#147c65" stroke-width="2" stroke-dasharray="6 4"/>';
    y-=height;
  }
  const tag=r.caption.slice(0,18)+(solid(r)?" "+terrainTag(o)+" · "+o.w+" × "+o.h:"");
  return box+pts.map(([k,a,b])=>'<rect class="handle" data-handle="'+k+'" data-object="'+r.id+'" x="'+(a-9)+'" y="'+(b-9)+'" width="18" height="18" rx="2"/>').join("")+
    '<text class="tag" x="'+clamp(x+12,15,Math.max(15,ww-320))+'" y="'+clamp(y-20,28,695)+'">'+esc(tag)+'</text>';
}
function paint(){
  const d=active(),v=level(),rs=records(),r=current();
  let html="";
  const other=d.room?v:v.backRoom;
  if(other&&$("ghost").checked){
    html+='<g opacity=".6" stroke="#7896ad" stroke-width="2" stroke-dasharray="9 7" fill="#dce8ee" fill-opacity=".6" pointer-events="none">'+
      other.solids.map(o=>'<rect x="'+o.x+'" y="'+o.y+'" width="'+o.w+'" height="'+o.h+'"/>').join("")+'</g>';
  }
  for(const item of rs)html+=shape(item,item.id===d.sel);
  if($("reach").checked){
    for(const n of analysis.reachable){
      html+='<path d="M'+n.x1+" "+(n.y-5)+"H"+n.x2+'" stroke="#168353" stroke-width="6" stroke-linecap="round" pointer-events="none"/>';
    }
    for(const n of analysis.dropReachable||[]){
      html+='<path d="M'+n.x1+" "+(n.y-5)+"H"+n.x2+'" stroke="#2b9464" stroke-width="5" stroke-dasharray="8 6" stroke-linecap="round" pointer-events="none"/>';
    }
    for(const lk of analysis.dropLinks||[]){
      html+='<path d="M'+lk.edgeX+" "+(lk.upperY-4)+"H"+lk.dropX+"V"+(lk.landY-6)+'" fill="none" stroke="#168353" stroke-width="2.2" stroke-dasharray="5 5" pointer-events="none"/>';
    }
  }
  $("drawing").innerHTML=html+outline(r);
  $("ghostObject").replaceChildren();
  $("tip").textContent=pending?"在画布上放置"+labels[pending]+" · Esc 取消":r?.type==="lens"?"拖圆心移镜 · 拖方点改半径":r?.type==="rail"?"拖导轨移动 · 拖端点调整":solid(r)?"拖动摆放 · 右侧可切换「固定地形 / 独立平台」":"拖动摆放 · 方向键微调";
  $("roomTitle").textContent=(d.room?"后景":"前景")+($("reach").checked?(d.room?" · 首扇可站层门可达（虚线为单次下落可达）":" · 起点可达（虚线为单次下落可达）"):" · 原始布局");
  svg.classList.toggle("placing",!!pending);
}
function inspect(){
  try{analysis=EditorChecks.inspect(level(),active().room)}
  catch(e){analysis={errors:[e.message],warnings:[],reachable:[],dropReachable:[],dropLinks:[]}}
  const {errors,warnings}=analysis;
  const notice=active().importNotice?'<p class="warn">'+esc(active().importNotice)+'</p>':"";
  $("checks").innerHTML=notice+errors.map(t=>'<p class="error">'+esc(t)+'</p>').join("")+warnings.map(t=>'<p class="warn">'+esc(t)+'</p>').join("")||
    '<p class="ok">初始落脚检查通过</p>';
  $("status").className=errors.length?"error":(warnings.length||active().importNotice)?"warn":"";
  $("status").textContent=errors.length?"起点受阻":warnings.length?warnings.length+" 处提醒":active().importNotice?"请核对地形分类":"起点可站立";
  $("routeResult").textContent=active().route;
  $("replay").disabled=!active().base?.solution;
  $("play").disabled=$("release").disabled=!!errors.length;
}
function field(key,title,value,kind="number"){
  return '<label class="field">'+title+'<input data-field="'+key+'" type="'+kind+'" '+(kind==="number"?'step="any"':'maxlength="56"')+' value="'+esc(value)+'"></label>';
}
function select(key,label,items,value){
  return '<label class="field">'+label+'<select data-field="'+key+'">'+items.map(([k,title])=>'<option value="'+esc(k)+'"'+(String(k)===String(value)?" selected":"")+'>'+esc(title)+'</option>').join("")+'</select></label>';
}
function properties(){
  const r=current(),v=level(),panel=$("properties");
  if(!r){
    panel.innerHTML='<div class="small">'+(active().room?"在后景放置地形、独立平台和层门。两层共用透镜，学徒从前景出发。":"选择一个对象以修改参数（可切换固定地形/独立平台），或从左侧拖入新模块。")+'</div>';
    return;
  }
  const o=r.obj,isRail=r.type==="rail",isLens=r.type==="lens";
  let content='<div class="propHead">'+icon(r.type,20)+esc(r.caption)+'</div>';
  if(r.list)content+=field(isRail||r.type==="mark"?"label":"name","显示名称",r.caption,"text");
  if(solid(r)){
    const curTerrain=Optics.resolveSolidTerrain(o);
    content+=select("terrain","地形分类",[
      ["fixed","固定地形（岸 / 长廊 / 墙梁 · 人留原地）"],
      ["platform","独立平台（浮石 / 升降台 · 人随板走）"]
    ],curTerrain);
    content+=select("nonWalkable","结构属性",[
      ["false","常规可站立实体"],
      ["true","镂空桁架 / 不可站立阻挡（nonWalkable）"]
    ],String(!!o.nonWalkable));
    content+='<span class="small">'+(o.nonWalkable?"作为镂空拉杆/桁架阻挡穿越与下落，顶部不可站立。":curTerrain==="platform"?"移镜时学徒跟随此板上的同一点移动；接岸后走上岸才留在岸上。":"移镜扫过时，只要仍有足宽与净空支撑，学徒保持水平位置不变。")+'</span>';
  }
  const coords=isRail?["x1","y1","x2","y2"]:r.type==="mark"&&o.kind==="zone"?["x1","x2","y"]:solid(r)?["x","y","w","h"]:isLens&&rail()?[]:["x","y"];
  content+='<div class="fieldGrid">'+coords.map(key=>field(key,({x:"X",y:"Y",w:"宽度",h:"高度",x1:"起点 X",x2:"终点 X",y1:"起点 Y",y2:"终点 Y"})[key],round(o[key]))).join("")+'</div>';
  if(isLens){
    const mounts=v.mounts.map(m=>[m.id,m.label||m.id]);
    if(!v.mounts.some(m=>m.kind==="free"))mounts.push(["","添加手持镜架"]);
    content+='<div class="fieldGrid">'+field("r","半径",o.r)+select("m","倍率",[[2,"凸 ×2"],[.5,"凹 ×½"]],o.m)+'</div>'+select("mountId","初始镜架",mounts,o.mountId);
    if(Array.isArray(v.lensOptions)&&v.lensOptions.length>1){
      content+='<span class="small">双镜轮换：'+v.lensOptions.map(m=>m===2?"×2":"×½").join(" / ")+'（编辑、导出与试玩均保留）。</span>';
    }
    if(v.mounts.length>1&&v.mounts.some(m=>m.kind==="free"&&m.id===o.mountId))content+='<button class="full" id="dropFree">移除手持镜架</button>';
    if(rail())content+=field("t","沿轨位置（0 至 1）",round(o.t||0));
  }
  if(r.type==="goal")content+=select("room","终点所在层",[[0,"前景"],[1,"后景"]],o.room||0);
  if(r.type==="passage")content+='<span class="small">同一位置双向通行，两个场景都需要地面。</span>';
  if(isRail)content+='<button id="equip" class="full" '+(rail()===o?"disabled":"")+'>'+(rail()===o?"已安装透镜":"将透镜装到这条轨道")+'</button>';
  if(solid(r))content+='<button id="send">移到'+(active().room?"前":"后")+'景</button>';
  if(r.list)content+='<div class="row"><button id="duplicate">'+icon("copy")+'复制</button><button id="remove" class="danger">'+icon("del")+'删除</button></div>';
  panel.innerHTML=content;
  if($("dropFree"))$("dropFree").onclick=()=>edit(()=>{
    v.mounts=v.mounts.filter(m=>m.id!==o.mountId);
    attach(v.mounts[0].id);
  });
  if($("duplicate"))$("duplicate").onclick=duplicate;
  if($("remove"))$("remove").onclick=remove;
  if($("equip"))$("equip").onclick=()=>edit(()=>{attach(o.id);active().sel="lens"});
  if($("send"))$("send").onclick=()=>edit(()=>{
    putBack();r.list.splice(r.list.indexOf(o),1);active().room=1-active().room;
    if(scene().solids.some(m=>m.id===o.id))o.id=unique("solid");
    active().sel="s"+scene().solids.length;scene().solids.push(o);
  });
}
function render(){
  const d=active(),v=d.lv;
  $("levels").innerHTML=drafts.map((a,i)=>'<option value="'+i+'">'+esc(a.lv.title||a.lv.id)+(fmt(a.lv)!==a.saved?" *":"")+'</option>').join("");
  $("levels").value=tab;
  $("title").value=v.title||v.id;
  $("worldWidth").value=worldW();
  syncView();
  const dirty=fmt(v)!==d.saved;
  $("saveState").textContent=(dirty?"● 未另存":"工作副本")+(d.tested?" · "+d.tested:"");
  $("saveState").classList.toggle("changed",dirty);
  $("undo").disabled=!d.undo.length;$("redo").disabled=!d.redo.length;
  $("front").setAttribute("aria-pressed",String(!d.room));$("back").setAttribute("aria-pressed",String(!!d.room));
  for(const b of $("palette").children)b.setAttribute("aria-pressed",String(b.dataset.add===pending));
  const rs=records();
  $("count").textContent=rs.length;
  $("objects").innerHTML=rs.map(r=>'<button data-pick="'+r.id+'" aria-pressed="'+(d.sel===r.id)+'">'+icon(r.type)+'<span>'+esc(r.caption)+'</span>'+(r.badge?'<em class="badgeTag '+(r.obj.terrain==="platform"?"plat":"fix")+'">'+esc(r.badge)+'</em>':"")+'</button>').join("");
  properties();inspect();paint();
}
function adjust(r,key,value){
  const o=r.obj;
  if(key==="terrain"){active().importNotice="";o.terrain=value==="platform"?"platform":"fixed";return}
  if(key==="nonWalkable"){if(value==="true")o.nonWalkable=true;else delete o.nonWalkable;return}
  if(key==="mountId"){attach(value);return}
  if(key==="room"){if(value)putBack();active().room=value}
  if(key==="r")value=clamp(value,24,360);
  if(key==="m"){
    for(const free of level().mounts)if(free.kind==="free"&&["手持凸镜","手持凹镜"].includes(free.label))free.label="手持镜架";
  }
  if(key==="t")value=clamp(value,0,1);
  o[key]=value;
  if(r.type==="rail"){o.socketX=o.x1;o.socketY=o.y1}
  syncLens();
}
$("properties").onchange=e=>{
  const el=e.target,k=el.dataset.field;
  if(!k||!current())return;
  if(k!=="mountId"&&!el.value.trim()){properties();return}
  const val=["name","label","mountId","terrain","nonWalkable"].includes(k)?el.value.trim():Number(el.value);
  edit(()=>adjust(current(),k,val));
};
$("title").onchange=()=>edit(()=>{level().title=$("title").value.trim()||level().id});
$("worldWidth").onchange=()=>edit(()=>{
  const w=clamp(Math.round(Number($("worldWidth").value)||Optics.LOGIC_W),Optics.LOGIC_W,4096);
  if(w<=Optics.LOGIC_W&&level().worldWidth===undefined)delete level().worldWidth;
  else level().worldWidth=w;
});
$("panX").oninput=()=>{fitAll=false;viewX=Number($("panX").value)||0;syncView()};
$("panLeft").onclick=()=>{fitAll=false;viewX=0;syncView()};
$("panMid").onclick=()=>{fitAll=false;viewX=Math.round(maxViewX()/2);syncView()};
$("panRight").onclick=()=>{fitAll=false;viewX=maxViewX();syncView()};
$("panAll").onclick=()=>{fitAll=!fitAll;syncView()};
$("objects").onclick=e=>{const b=e.target.closest("[data-pick]");if(b)choose(b.dataset.pick)};

function point(e){
  const b=svg.getBoundingClientRect();
  const vx=fitAll?0:viewX;
  return {x:vx+(e.clientX-b.left)*viewW()/b.width,y:(e.clientY-b.top)*720/b.height};
}
function inside(p){return p.x>=0&&p.x<=worldW()&&p.y>=0&&p.y<=720}
function grid(e){return e.altKey?1:Number($("snap").value)}
function snap(n,g){return Math.round(n/g)*g}
function floorSnap(x,y){
  const floors=(scene()?.solids||[]).filter(s=>x>=s.x&&x<=s.x+s.w&&!s.disabled&&!s.nonWalkable);
  let yBest=y, gap=15;
  for(const f of floors){
    const dist=Math.abs(f.y-y);
    if(dist<gap){gap=dist;yBest=f.y}
  }
  return yBest;
}
function placement(type,p,e){
  const g=grid(e),x=snap(p.x,g);
  let y=snap(p.y,g);
  if(!e.altKey&&["start","goal","passage"].includes(type))y=floorSnap(x,y);
  return {x,y};
}
function place(type,p,e){
  pending="";
  edit(()=>append(type,placement(type,p,e)));
}
function ghost(type,p,e){
  const target=$("ghostObject");
  if(!type||!inside(p)){
    if(target.firstChild)target.replaceChildren();
    return;
  }
  const o=placement(type,p,e);
  if(type==="ground")Object.assign(o,{x:o.x-100,w:200,h:60,terrain:"fixed"});
  if(type==="platform")Object.assign(o,{x:o.x-60,w:120,h:20,terrain:"platform"});
  if(type==="wall")Object.assign(o,{x:o.x-18,w:36,h:160,terrain:"fixed"});
  if(type==="lens")Object.assign(o,{m:level().initialLens.m,r:level().initialLens.r});
  if(type==="rail"){
    const a=clamp(o.x-100,0,Math.max(0,worldW()-200));
    Object.assign(o,{x1:a,x2:a+200,y1:o.y,y2:o.y});
  }
  target.innerHTML=shape({type,id:"preview",obj:o},true);
  $("xy").textContent="X "+o.x+"　Y "+o.y;
}
function shift(r,a,dx,dy,g,handle="",p){
  const o=r.obj;
  const X=v=>dx?snap(v+dx,g):v,Y=v=>dy?snap(v+dy,g):v;
  Object.assign(o,a);
  if(handle==="radius"){
    o.r=clamp(snap(Math.hypot(p.x-a.x,p.y-a.y),g),24,360);
  }else if(r.type==="rail"){
    if(handle!=="two"){o.x1=X(a.x1);o.y1=Y(a.y1)}
    if(handle!=="one"){
      o.x2=handle?X(a.x2):a.x2+o.x1-a.x1;
      o.y2=handle?Y(a.y2):a.y2+o.y1-a.y1;
    }
    o.socketX=o.x1;o.socketY=o.y1;
  }else if(r.type==="mark"&&a.kind==="zone"){
    if(handle==="left")o.x1=Math.min(X(a.x1),a.x2-1);
    else if(handle==="right")o.x2=Math.max(X(a.x2),a.x1+1);
    else {o.x1=X(a.x1);o.x2=a.x2+o.x1-a.x1;o.y=Y(a.y)}
  }else if(solid(r)&&handle){
    if(handle.includes("w")){o.x=Math.min(X(a.x),a.x+a.w-1);o.w=a.w+a.x-o.x}
    if(handle.includes("n")){o.y=Math.min(Y(a.y),a.y+a.h-1);o.h=a.h+a.y-o.y}
    if(handle.includes("e"))o.w=Math.max(1,X(a.x+a.w)-a.x);
    if(handle.includes("s"))o.h=Math.max(1,Y(a.y+a.h)-a.y);
  }else{
    o.x=X(a.x);o.y=Y(a.y);
    if(dy&&g>1&&["start","goal","passage"].includes(r.type))o.y=floorSnap(o.x,o.y);
    if(r.type==="lens"&&rail())Object.assign(o,Optics.projectPointToRail(rail(),o.x,o.y));
  }
  syncLens();
}
function cancel(){
  if(!drag&&!pending)return;
  if(drag?.prev)Object.assign(active(),drag.prev);
  drag=null;pending="";render();
}
$("palette").onpointerdown=e=>{
  const b=e.target.closest("[data-add]");
  if(!b||e.button||drag)return;
  e.preventDefault();
  document.activeElement?.blur();
  drag={pid:e.pointerId,add:b.dataset.add};
  b.setPointerCapture(e.pointerId);
};
$("palette").onclick=e=>{
  const b=e.target.closest("[data-add]");
  if(b&&e.detail===0){pending=b.dataset.add;render()}
};
svg.onpointerdown=e=>{
  if(e.button||drag)return;
  e.preventDefault();
  document.activeElement?.blur();
  const p=point(e);
  if(pending){place(pending,p,e);return}
  const target=e.target.closest("[data-object]");
  if(!target){choose("");return}
  const id=target.dataset.object;
  svg.setPointerCapture(e.pointerId);
  choose(id);
  drag={pid:e.pointerId,start:p,id,orig:clone(current().obj),prev:remember(),handle:target.dataset.handle||""};
};
function move(e){
  const p=point(e);
  $("xy").textContent=inside(p)?"X "+Math.round(p.x)+"　Y "+Math.round(p.y):"X —　Y —";
  if(!drag||drag.add){ghost(drag?.add||pending,p,e);return}
  if(e.pointerId!==drag.pid)return;
  let dx=clamp(p.x,0,worldW())-drag.start.x,dy=clamp(p.y,0,720)-drag.start.y;
  if(!drag.moved&&Math.hypot(dx,dy)<3)return;
  drag.moved=true;
  shift(find(drag.id),drag.orig,Math.abs(dx)<1?0:dx,Math.abs(dy)<1?0:dy,grid(e),drag.handle,p);
  inspect();paint();properties();
}
window.addEventListener("pointermove",move);
window.addEventListener("pointerup",e=>{
  if(!drag||e.pointerId!==drag.pid)return;
  const a=drag,p=point(e);
  if(a.add){
    drag=null;$("ghostObject").replaceChildren();
    if(inside(p))place(a.add,p,e);
    else if(document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-add]")){
      pending=pending===a.add?"":a.add;render();
    }
  }else{
    move(e);drag=null;
    if(a.moved)commit(a.prev);
  }
});
window.addEventListener("pointercancel",e=>{if(e.pointerId===drag?.pid)cancel()});
window.addEventListener("blur",cancel);
$("front").onclick=()=>changeRoom(0);
$("back").onclick=()=>changeRoom(1);
$("ghost").onchange=$("reach").onchange=paint;
$("levels").onchange=()=>setTab(Number($("levels").value));
$("undo").onclick=()=>history("undo","redo");
$("redo").onclick=()=>history("redo","undo");
$("branch").onclick=()=>{
  const d=draft(level(),active().base);
  d.lv.id=d.lv.key=unique("draft");
  d.lv.title=((level().title||level().id).slice(0,43)+" · 副本");
  d.initial=clone(d.lv);d.saved="";d.room=active().room;
  drafts.push(d);setTab(drafts.length-1);
};
$("reset").onclick=()=>edit(()=>{const d=active();d.lv=clone(d.initial);d.sel="lens";d.room=0;pending=""});
$("help").onclick=()=>$("guide").showModal();
$("replay").onclick=()=>{
  const d=active();
  const result=EditorChecks.replay(clone(d.lv),d.base?.solution);
  d.route=result.message;inspect();
};

function exportedLevel(){
  const d=active(),v=clone(d.lv);
  normalizeLegacyTerrains(v);
  for(const k of ["solution","altSolutions","antiBypassTests","restoreTests","editorSourceKey"])delete v[k];
  if(d.base)v.editorSourceKey=d.base.key;
  if(!d.base||fmt(draft(d.base,d.base).lv)!==fmt(d.lv)){
    v.chapter="手札 · 试玩";
  }
  return v;
}
function gameHtml(v,preview){
  const data=JSON.stringify({version:templates.version,canvas:templates.canvas,levels:[v]}).replace(/</g,"\\u003c");
  const setup=preview?';window.OA_EDITOR_PREVIEW=true;window.addEventListener("keydown",e=>{if(e.code==="Escape")parent.postMessage({type:"oa-exit"},"*")})':"";
  return window.OA_GAME.replace("__OA_LEVEL_DATA__",()=>data+setup);
}
const frame=document.querySelector("#preview iframe");
function playing(on){
  for(const el of document.querySelectorAll("header,main"))el.inert=on;
  $("preview").hidden=!on;
}
$("play").onclick=()=>{
  cancel();inspect();
  if(analysis.errors.length){note(analysis.errors[0]);return}
  const v=exportedLevel();
  $("playTitle").textContent=v.title||v.id;
  $("pass").textContent="";
  $("toast").hidden=true;
  playing(true);
  frame.onload=()=>{if(!$("preview").hidden)frame.focus()};
  frame.srcdoc=gameHtml(v,true);
};
function leave(){
  playing(false);frame.onload=null;frame.removeAttribute("srcdoc");
  render();$("play").focus();
}
$("leave").onclick=leave;
window.addEventListener("message",e=>{
  if($("preview").hidden||e.source!==frame.contentWindow)return;
  if(e.data?.type==="oa-exit")leave();
  if(e.data?.type==="oa-win"&&e.data.levelId===level().id){
    active().tested="已试玩通关";
    $("pass").textContent="本次试玩已通关";
  }
});
$("open").onclick=()=>$("file").click();
$("file").onchange=async e=>{
  const f=e.target.files[0];e.target.value="";
  if(!f)return;
  try{
    if(f.size>2097152)throw Error("请打开 2 MB 以内的关卡 JSON。");
    const data=JSON.parse(await f.text(),(k,v)=>k==="__proto__"?undefined:v);
    const list=Array.isArray(data?.levels)?data.levels:[data];
    if(!list.length||list.length>40)throw Error("一次可打开 1 至 40 关。");
    let legacyCount=0;
    const added=list.map(lv=>{
      EditorChecks.validate(lv);
      const base=templates.levels.find(b=>b.key===(lv.editorSourceKey||lv.key));
      const d=draft(lv,base);
      if(d.importNotice)legacyCount++;
      const l=d.lv.initialLens,m=d.lv.mounts.find(a=>a.id===l.mountId);
      if(m?.kind==="rail")Object.assign(l,Optics.getRailPoint(m,l.t??0));
      d.initial=clone(d.lv);d.saved=fmt(d.lv);
      return d;
    });
    const first=drafts.length;
    drafts.push(...added);setTab(first);
    note(legacyCount?`已打开 ${added.length} 份工作副本（原件保留，请核对旧草稿的地形分类）`:"已打开 "+added.length+" 份工作副本");
  }catch(err){note("打开失败 · "+err.message)}
};
let blobUrl;
async function save(html){
  const d=active();
  try{
    const v=exportedLevel();
    EditorChecks.validate(v);
    const ext=html?".html":".json";
    const type=html?"text/html":"application/json";
    const name=String(v.title||v.id).replace(/[\\/:*?"<>|\x00-\x1f]/g,"_").slice(0,60)+(html?"-试玩":"-草稿")+ext;
    const blob=new Blob([html?gameHtml(v,false):JSON.stringify(v,null,2)+"\n"],{type});
    if(window.showSaveFilePicker){
      try{
        const handle=await window.showSaveFilePicker({id:"oa-drafts",suggestedName:name,types:[{description:html?"单关试玩包":"关卡草稿",accept:{[type]:[ext]}}]});
        if(["levels.json","editor.html","index.html","optical-apprentice-batch1.html"].includes(handle.name.toLowerCase())||!handle.name.toLowerCase().endsWith(ext)){
          note("请为草稿选择单独的文件名，并保留 "+ext+" 后缀。");return;
        }
        const stream=await handle.createWritable();
        await stream.write(blob);await stream.close();
        if(!html){d.importNotice="";d.saved=fmt(d.lv);render()}
        note("已保存 "+handle.name);return;
      }catch(err){
        if(err.name==="AbortError")return;
        if(!["SecurityError","NotAllowedError","NotSupportedError"].includes(err.name))throw err;
      }
    }
    if(blobUrl)URL.revokeObjectURL(blobUrl);
    const link=$("downloadLink");
    link.href=blobUrl=URL.createObjectURL(blob);link.download=name;
    link.onclick=()=>{$("downloadBox").close();if(!html){d.importNotice="";render()}note("已请求下载，请检查文件。浏览器无法确认保存结果。")};
    $("downloadBox").showModal();
  }catch(err){note("保存失败 · "+err.message)}
}
$("save").onclick=()=>save(false);
$("release").onclick=()=>save(true);
window.addEventListener("beforeunload",e=>{
  if(drafts.some(d=>fmt(d.lv)!==d.saved)){e.preventDefault();e.returnValue=""}
});
window.addEventListener("keydown",e=>{
  if(document.querySelector("dialog[open]"))return;
  if(!$("preview").hidden){if(e.key==="Escape")leave();return}
  if(e.key==="Escape"){cancel();e.target.blur?.();return}
  if(e.isComposing)return;
  const ctrl=e.ctrlKey||e.metaKey;
  if(ctrl&&e.code==="KeyS"&&!drag){e.preventDefault();e.target.blur?.();save(false);return}
  if(e.target.matches?.("input,select,textarea")){
    if(e.key==="Enter")e.target.blur();
    return;
  }
  if(drag)return;
  if(ctrl&&(e.code==="KeyZ"||e.code==="KeyY")){
    e.preventDefault();$(e.shiftKey||e.code==="KeyY"?"redo":"undo").click();
  }else if(ctrl&&e.code==="KeyD"){e.preventDefault();duplicate()}
  else if(!ctrl&&e.code==="KeyP"){e.preventDefault();$("play").click()}
  else if(e.key==="Delete"||e.key==="Backspace"){e.preventDefault();remove()}
  else if(e.key.startsWith("Arrow")&&current()){
    e.preventDefault();
    const delta=e.shiftKey?10:1;
    const dx=e.key==="ArrowLeft"?-delta:e.key==="ArrowRight"?delta:0;
    const dy=e.key==="ArrowUp"?-delta:e.key==="ArrowDown"?delta:0;
    edit(()=>shift(current(),clone(current().obj),dx,dy,1));
  }
});
render();
})();
