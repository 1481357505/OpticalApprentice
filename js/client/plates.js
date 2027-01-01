// Two impressions of each level, registered on the same world-space solids.
// No collision rects, lens transforms or route decisions are authored here.
(function (root) {
  "use strict";
  const {Optics} = root.OA;
  const H = Optics.LOGIC_H, tau = 2 * Math.PI;
  const entries = {
    "first-sight":"1-1", "against-the-lens":"1-2", "tower-vanishing-floor":"1-3",
    "second-stone":"2-1", "long-bridge-underpass":"2-2", "door-once-passed":"2-3",
    "halfway-lift":"3-1", "paper-reverse":"3-2", "last-page":"3-3"
  };
  const artId = level => entries[level?.key];
  const ink = "#211e1b", paper = "#fff8e7";
  const smooth = v => (v=Math.max(0,Math.min(1,v)),v*v*(3-2*v));
  function surface(w,h) {
    const el=document.createElement("canvas");
    el.width=Math.round(w); el.height=Math.round(h);
    return el;
  }
  function grad(c,x1,y1,x2,y2,steps) {
    const g=c.createLinearGradient(x1,y1,x2,y2);
    steps.forEach((color,i)=>g.addColorStop(i/(steps.length-1),color)); return g;
  }
  function rule(c,x1,y1,x2,y2,color,width=1) {
    c.beginPath(); c.moveTo(x1,y1); c.lineTo(x2,y2);
    c.strokeStyle=color; c.lineWidth=width; c.stroke();
  }
  function disc(c,x,y,r,fill,edge,w=1) {
    c.beginPath(); c.arc(x,y,r,0,tau);
    if(fill){c.fillStyle=fill; c.fill()}
    if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke()}
  }
  function bloom(c,x,y,r,color,opacity) {
    const halo=c.createRadialGradient(x,y,0,x,y,r);
    halo.addColorStop(0,color); halo.addColorStop(1,color+"00");
    c.save(); c.globalAlpha*=opacity;c.fillStyle=halo;
    c.fillRect(x-r,y-r,2*r,2*r);c.restore();
  }
  function mask(c,x,y,w,h) {
    c.beginPath(); c.rect(x,y,w,h); c.clip();
  }
  function bevel(c,x,y,w,h,palette,vertical=false) {
    c.fillStyle=grad(c,x,y,x+(vertical?w:0),y+(vertical?0:h),palette);
    c.fillRect(x,y,w,h);
  }
  function bead(c,x,y,r,col) {
    const g=c.createRadialGradient(x-r*.35,y-r*.45,r*.07,x,y,r);
    g.addColorStop(0,paper);g.addColorStop(.34,col[2]);g.addColorStop(.69,col[1]);g.addColorStop(1,col[0]);
    disc(c,x,y,r,g,ink,Math.min(1,r*.27));
  }

  // The atlas is measured in the original collision units. Only layout data and
  // the two printed impressions are shipped. All authoring passes stay off-line.
  const fileKey = (id, name) => "v6/" + id + "/" + name;
  const plateURL = (id, name) => "assets/levels/" + id + "/v6/" + name;
  let pending, current;
  const inline = (id,name) => root.OA_INLINE_PLATES?.[fileKey(id,name)];
  function available(level) {
    const id=artId(level);
    return !!id && !root.OA_EDITOR_PREVIEW &&
      (!root.OA_INLINE_PLATES || !!inline(id,"layout"));
  }
  async function manifest(id) {
    if (inline(id,"layout")) return inline(id,"layout");
    const response=await fetch(plateURL(id,"layout.json"));
    if (!response.ok) throw Error("Missing layout for "+id);
    return response.json();
  }
  function image(id,stem,b) {
    const name=stem+(b?"-light":"-ink");
    return new Promise((resolve,reject)=>{
      const img=new Image();
      img.onload=()=>resolve(img);
      img.onerror=()=>reject(Error("Missing impression "+fileKey(id,name)));
      img.src=inline(id,name)||plateURL(id,name+".jpg");
    });
  }
  async function impressions(id,onlyRoom,onlyState) {
    const layout=await manifest(id);
    const assets={id,ch:Number(id[0]),layout,bg:[],deck:[],back:[]};
    const faces=["deck"];
    if (!layout.verso || onlyRoom!==1) faces.push("bg");
    if (layout.verso && onlyRoom!==0) faces.push("back");
    // Turning a live page is synchronous. Journal requests only decode the
    // requested paper and one set of opaque faces when another level is active.
    const jobs=[];
    for (const face of faces) for (const b of [0,1]) {
      if (onlyState!=null && onlyState!==b) continue;
      jobs.push(image(id,face,b).then(img=>{assets[face][b]=img;}));
    }
    await Promise.all(jobs);
    return assets;
  }
  function prepare(level) {
    if(!available(level))return Promise.resolve(null);
    if(current?.level===level) {pending=null;return Promise.resolve(current);}
    if(pending?.level===level)return pending.promise;
    const request={level};pending=request;
    request.promise=impressions(artId(level)).then(assets=>{
      if(pending!==request)return null;
      if(assets.layout.width!==Optics.getWorldWidth(level))throw Error("Paper width changed for "+level.key);
      current={level,assets,room:-1};pending=null;
      root.dispatchEvent(new Event("oaplate"));
      return current;
    }).catch(err=>{
      if(pending===request)pending=null;
      console.warn(err.message);
      return null;
    });
    return request.promise;
  }

  function printNoise(seed) {
    let n = seed | 0;
    return () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296);
  }

  function border(c, x, y, w, h, colour, width = 1) {
    if (w <= 0 || h <= 0) return;
    c.lineWidth = width;
    c.strokeStyle = colour;
    c.strokeRect(x, y, w, h);
  }

  function otherSheet(c,q,b) {
    // Other-floor edges are printed behind opaque beams and over the silver paper.
    const away=q.room?q.level:q.level.backRoom;
    if(!away)return;
    c.save();
    const z=Math.max(.5,Math.min(2,Math.abs(c.getTransform().a)*1280/c.canvas.width));
    const inset=.75/z;
    c.setLineDash([6.7/z,4.8/z]);
    for(const r of away.solids){
      if(r.disabled)continue;
      const {x,y,w,h}=r;
      c.fillStyle=b?"#467da917":"#45698b0e";c.fillRect(x,y,w,h);
      border(c,x+inset,y+inset,w-inset*2,h-inset*2,"#ffffffe0",2.73/z);
      border(c,x+inset,y+inset,w-inset*2,h-inset*2,b?"#365b76c7":"#445e72a5",1.34/z);
    }
    c.restore();
  }

  function drawDoorway(c, x, y, b, proof, ch) {
    c.save();
    c.translate(x, y);
    function arch(w, fill, stroke, line) {
      c.beginPath();
      c.moveTo(-w, 0);
      c.arc(0, -36, w, Math.PI, tau);
      c.lineTo(w, 0);
      c.closePath();
      if (fill) { c.fillStyle = fill; c.fill(); }
      if (stroke) { c.strokeStyle = stroke; c.lineWidth = line; c.stroke(); }
    }
    arch(18, b ? "#e3c57b" : "#ede6d7", b ? "#4d3a1d" : "#443a30", 1.35);
    arch(15.2, b ? "#2a2219" : "#28221c", b ? "#c8a252" : "#6f6457", 1.5);
    if (ch === 2) {
      arch(16.9,null,b ? "#ffdc80" : "#fff8e9",.86);
      arch(13.4,null,b ? "#855221" : "#6a5a48",.57);
      if (b) bloom(c,0,-24,14,"#e7801d",.62);
    }
    const neutral = proof && !b;
    c.beginPath();
    c.moveTo(0, -37);
    for (const [x1, y1] of [[2.8, -26.8], [10.4, -24], [2.8, -21.2], [0, -11], [-2.8, -21.2], [-10.4, -24], [-2.8, -26.8]]) {
      c.lineTo(x1, y1);
    }
    c.closePath();
    c.fillStyle = neutral ? paper : b ? "#f6d46b" : "#dfa83f";
    c.fill();
    c.strokeStyle = neutral ? paper : "#fff5cf";
    c.lineWidth = 0.7;
    c.stroke();
    rule(c, -19.5, -0.8, 19.5, -0.8, b ? "#4d3a1d" : "#383027", 2.4);
    c.restore();
  }

  function drawFace(c,assets,room,r,b) {
    const {x,y,w,h}=r;
    const {atlas,scale}=assets.layout;
    const face=atlas[(room?"back/":"")+r.id];
    if(!face||face[2]!==w||face[3]!==h)throw Error("Unregistered face in "+assets.id+": "+r.id);
    const [u,v,,,turned]=face;
    c.save();
    // A fractional cache pixel must receive exactly the coverage of a filled
    // rectangle. Drawing a pre-clipped bitmap may round the first row away.
    if (!Number.isInteger(c.getTransform().a)) {
      if(turned){c.translate(x,y+h);c.rotate(-Math.PI/2);}
      else c.translate(x,y);
      c.scale(1/scale,1/scale);
      const paint=c.createPattern(assets.deck[b],"no-repeat");
      paint.setTransform(new DOMMatrix().translate(-u*scale,-v*scale));
      c.fillStyle=paint;
      c.fillRect(0,0,scale*(turned?h:w),scale*(turned?w:h));
      c.restore();return;
    }
    mask(c,x,y,w,h);
    if(turned){
      c.translate(x,y+h);c.rotate(-Math.PI/2);
      c.drawImage(assets.deck[b],scale*u,scale*v,scale*h,scale*w,0,0,h,w);
    }else{
      c.drawImage(assets.deck[b],scale*u,scale*v,scale*w,scale*h,x,y,w,h);
    }
    c.restore();
  }
  function impression(lv,room,a,b,density,proof=false) {
    const w=Optics.getWorldWidth(lv),active=room?lv.backRoom:lv;
    let left=0,top=0,right=w,bottom=H;
    for(const r of active.solids)if(!r.disabled){
      left=Math.min(left,r.x);top=Math.min(top,r.y);
      right=Math.max(right,r.x+r.w);bottom=Math.max(bottom,r.y+r.h);
    }
    // Render crisp solid faces onto an exact-bounds offscreen surface first,
    // then bake a single unified paper-cut relief shadow into the cached layer
    // so live lens dragging incurs zero per-frame shadowBlur cost.
    const rawW=Math.max(1,Math.round((right-left)*density));
    const rawH=Math.max(1,Math.round((bottom-top)*density));
    const sx=rawW/(right-left),sy=rawH/(bottom-top);
    const raw=surface(rawW,rawH);
    const rc=raw.getContext("2d",{alpha:true,willReadFrequently:!Number.isInteger(density)});
    rc.scale(sx,sy);rc.translate(-left,-top);rc.imageSmoothingQuality="high";
    if((lv.goal.room??0)===room)drawDoorway(rc,lv.goal.x,lv.goal.y,b,proof,a.ch);
    for(const r of active.solids)if(!r.disabled)drawFace(rc,a,room,r,b);
    // Crisp architectural solid edges & sunlit walkable top bevel strictly on real solids.
    const outlineCol=b?(a.ch===2?"#221710":a.ch===3?"#192630":"#1c2329"):"#211d19";
    const topLight=b?(a.ch===2?"rgba(255,240,204,.52)":a.ch===3?"rgba(232,247,255,.52)":"rgba(255,250,232,.66)"):"rgba(255,253,246,.58)";
    const underShade=b?"rgba(18,26,34,.20)":"rgba(24,21,18,.20)";
    rc.save();
    for(const r of active.solids){
      if(r.disabled)continue;
      const walkable=!r.nonWalkable&&r.w>=40&&r.h<=52;
      if(walkable){
        rc.fillStyle=topLight;
        rc.fillRect(r.x+1,r.y+1,Math.max(0,r.w-2),2.1);
        rc.fillStyle=underShade;
        rc.fillRect(r.x+1,r.y+r.h-2.3,Math.max(0,r.w-2),1.9);
      }
      if(b&&r.terrain==="platform"&&r.w>=40){
        // Quiet warm brass sheen marks movable vernier slabs inside the lens (Calvino's "Sign in Space").
        rc.fillStyle="rgba(248,208,112,.22)";
        rc.fillRect(r.x+4,r.y+2.8,Math.max(0,r.w-8),1.4);
      }
      rc.strokeStyle=outlineCol;
      rc.lineWidth=1.35;
      rc.strokeRect(r.x+.5,r.y+.5,r.w-1,r.h-1);
      if(walkable){
        rc.beginPath();
        rc.moveTo(r.x,r.y+.6);rc.lineTo(r.x+r.w,r.y+.6);
        rc.lineWidth=1.85;rc.stroke();
      }
    }
    rc.restore();

    const pad=18;
    const padX=Math.round(pad*sx),padY=Math.round(pad*sy);
    const img=surface(rawW+padX*2,rawH+padY*2);
    img.worldRect={x:left-padX/sx,y:top-padY/sy,w:(rawW+padX*2)/sx,h:(rawH+padY*2)/sy};
    const c=img.getContext("2d",{alpha:true});
    c.save();
    c.shadowColor=b
      ?(a.ch===2?"rgba(18,30,22,.36)":a.ch===3?"rgba(18,32,44,.26)":"rgba(32,24,16,.36)")
      :"rgba(36,30,24,.30)";
    c.shadowBlur=13*sx;
    c.shadowOffsetX=3.5*sx;
    c.shadowOffsetY=7*sy;
    c.drawImage(raw,padX,padY);
    c.restore();
    c.drawImage(raw,padX,padY);
    raw.width=raw.height=1;
    return img;
  }
  function get(lv,room=0) {
    if(current?.level!==lv||root.OA_EDITOR_PREVIEW)return null;
    if(current.room!==room){
      const w=Optics.getWorldWidth(lv);
      const d=w<=1400?2:(root.innerWidth<=920||root.navigator.deviceMemory<4)?1:1.5;
      const layers=[0,1].map(b=>impression(lv,room,current.assets,b,d));
      if(current.layers)for(const old of current.layers){old.width=old.height=1;}
      Object.assign(current,{w,room,layers,damp:null});
    }
    return current;
  }
  function backdrop(c,q,b) {
    const a=q.assets,img=q.room&&a.layout.verso?a.back[b]:a.bg[b];
    c.fillStyle=b?["","#f6edd8","#e8eed7","#edf2f2"][a.ch]:"#faf5ea";
    c.fillRect(-500,-500,q.w+1000,H+1000);
    c.drawImage(img,0,0,q.w,H);
    // Gentle atmospheric veil lets distant architecture recede behind solid relief floors.
    const veil=b
      ?["","rgba(249,242,224,.20)","rgba(236,241,228,.20)","rgba(237,243,246,.08)"][a.ch]
      :["","rgba(250,246,237,.22)","rgba(250,246,237,.23)","rgba(247,250,251,.12)"][a.ch];
    if(veil){
      c.save();c.fillStyle=veil;
      c.fillRect(-500,-500,q.w+1000,H+1000);
      c.restore();
    }
  }
  // Quiet sunlit dust motes live only inside the forbidden lens (or after full-page reveal),
  // contrasting living Calvino lightness against the frozen monochrome exterior.
  function airMotes(c,q,t,L,rim=1){
    if(!t||q.proof||rim<=.02)return;
    const ch=q.assets.ch;
    const colA=ch===3?"#f4fbff":ch===2?"#fff1cc":"#fff6db";
    const colB=ch===3?"#f1cf86":ch===2?"#e7be6a":"#f4c96d";
    c.save();
    if(L){
      const span=L.r*.82;
      for(let i=0;i<6;i++){
        const ph=i*2.17+ch*1.31;
        const dx=Math.sin(t*(.22+(i%3)*.07)+ph)*span*(.35+(i%4)*.15);
        const dy=Math.cos(t*(.19+((i+1)%3)*.06)+ph*1.4)*span*(.34+((i+2)%4)*.15);
        const dist=Math.hypot(dx,dy)/Math.max(1,L.r);
        const edgeFade=Math.max(0,1-Math.max(0,dist-.72)/.28);
        const breathe=.45+.55*Math.sin(t*(.65+i*.11)+ph);
        const alpha=(.16+.24*breathe)*edgeFade*rim;
        if(alpha<=.01)continue;
        c.globalAlpha=alpha;
        c.fillStyle=i%2?colA:colB;
        c.beginPath();
        c.arc(L.x+dx,L.y+dy,1.15+(i%3)*.42,0,tau);
        c.fill();
      }
    }else{
      const count=q.w>1600?10:6;
      for(let i=0;i<count;i++){
        const ph=i*1.93+ch*1.7;
        const baseX=((i+.5)/count)*q.w;
        const baseY=120+((i*137)%460);
        const x=baseX+Math.sin(t*(.18+(i%3)*.05)+ph)*48;
        const y=baseY+Math.cos(t*(.15+((i+1)%3)*.04)+ph*1.3)*28;
        const breathe=.4+.6*Math.sin(t*(.55+i*.09)+ph);
        c.globalAlpha=(.12+.20*breathe)*rim;
        c.fillStyle=i%2?colA:colB;
        c.beginPath();c.arc(x,y,1.1+(i%3)*.4,0,tau);c.fill();
      }
    }
    c.restore();
  }
  function foreground(c,q,b,t){
    const img=q.layers[b],{x,y,w,h}=img.worldRect;
    c.drawImage(img,x,y,w,h);
    if(q.assets.layout.machines)mechanisms(c,q,b,b&&!q.proof?t:0);
    if(b && t && !q.proof){
      if(q.assets.id==="1-1")catchFirstLight(c,q,t);
      if(q.assets.id==="2-3")nap(c,q,t);
    }
  }
  function layer(c,q,b,t=0,guides=true){
    backdrop(c,q,b);
    if(b && t && !q.proof)airMotes(c,q,t,null,1);
    if(guides)otherSheet(c,q,b);
    foreground(c,q,b,t);
  }
  // Paper coordinates stay fixed while the physical faces use the lens transform.
  function inGlassBackdrop(c,q,t,L,rim=1){
    backdrop(c,q,1);
    if(q.assets.id==="1-1"){
      c.save();c.globalAlpha*=rim;
      const v=c.createLinearGradient(0,310,0,458);
      for(const [s,k] of [[0,0],[.24,.18],[.44,.76],[.48,.91],[.63,.9],[.82,.23],[1,0]])v.addColorStop(s,"rgba(246,235,207,"+k+")");
      c.fillStyle=v;c.fillRect(0,310,q.w,148);
      c.restore();
    }
    airMotes(c,q,t,L,rim);
  }
  function inGlass(c,q,t) {
    otherSheet(c,q,1);
    foreground(c,q,1,t);
  }

  // Matte brass gear faces are stamped once. A pair of tangent pitch circles
  // shares the same module and opposite tangential velocities.
  function wheel(a,b,n){
    const cache=a.wheels||(a.wheels=new Map()),key=b+"-"+n;
    if(cache.has(key))return cache.get(key);
    const r=1.25*n,rootR=r-2.13,tip=r+1.81,half=Math.ceil(tip+3),k=tau/n;
    const tile=surface(half*6,half*6),c=tile.getContext("2d");
    c.scale(3,3);c.translate(half,half);
    const edge=b?"#422c22":"#382f28",brass=b?"#c7944c":"#c6ba9f",
      light=b?"#f0cc7d":"#f6efdc",shade=b?"#87532b":"#766b5b",
      boss=b?"#475b5c":"#6f665c";
    const tooth=[[rootR,-.49],[rootR,-.34],[r,-.24],[tip,-.141],
      [tip,.141],[r,.24],[rootR,.34],[rootR,.49]];
    function ring(dy,col){
      c.beginPath();
      for(let j=0;j<n;j++)for(const [radius,offset] of tooth){
        const phi=(j+offset)*k;
        c.lineTo(radius*Math.cos(phi),dy+radius*Math.sin(phi));
      }
      c.closePath();c.moveTo(rootR*.746,dy);
      c.arc(0,dy,rootR*.746,0,tau,true);
      c.fillStyle=col;c.fill("evenodd");c.lineJoin="round";
      c.lineWidth=.91;c.strokeStyle=edge;c.stroke();
    }
    ring(1.33,shade);ring(0,brass);
    const rim=rootR*.75,spokes=n>=28?6:5,tw=Math.max(1.15,r*.064);
    c.save();
    for(let j=0;j<spokes;j++){
      c.beginPath();c.moveTo(0,-tw*1.44);c.lineTo(rim-2,-tw);
      c.lineTo(rim+1,-tw*1.67);c.lineTo(rim+1,tw*1.64);c.lineTo(rim-2,tw);
      c.lineTo(0,tw*1.45);c.closePath();c.fillStyle=brass;c.fill();c.stroke();
      rule(c,r*.24,-tw*.81,rim,-tw*.73,light,.78);
      rule(c,r*.27,tw*.56,rim-1,tw*.54,shade,.78);
      c.rotate(tau/spokes);
    }
    c.restore();
    disc(c,0,0,rim+1.2,null,edge,.78);
    disc(c,0,0,rim+1.98,null,light,.56);
    disc(c,0,0,rootR-.69,null,light,.86);
    const rnd=printNoise(n*13);
    for(let j=0;j<n;j++){
      const h=k*(j+.06);
      const at=(rad,shift)=>[rad*Math.cos(h+shift),rad*Math.sin(h+shift)];
      if(n>=19&&j%4===0)disc(c,...at((rim+rootR)*.5,0),.85,edge);
      if(j%3!==0)rule(c,...at(rootR-.26,k*.12),...at(tip-.21,k*.025),shade,.63);
      for(let i=0;i<3;i++){
        const a=rnd()*k-.5*k;
        rule(c,...at(rootR-.5,a),...at(rootR-rnd()*r*.108-.2,a+.018),shade,.32);
      }
    }
    const R=Math.max(3.4,r*.245);
    disc(c,0,0,R,brass,edge,1.06);disc(c,0,0,R*.75,boss,light,.77);
    disc(c,0,0,R*.42,brass,edge,.75);rule(c,-R*.29,.63,R*.31,-.63,edge,.8);
    const v={tile,half};cache.set(key,v);return v;
  }
  function mechanisms(c,q,b,time){
    const solids=(q.room?q.level.backRoom:q.level).solids;
    for(const m of q.assets.layout.machines){
      if((m.room||0)!==q.room)continue;
      const part=solids.find(s=>s.id===m.piece&&!s.disabled);
      if(!part)continue;
      c.save();c.translate(part.x+m.x,part.y+m.y);
      mask(c,1,1,m.w-2,m.h-2);
      if(m.train){
        c.translate(m.cx,m.cy);c.scale(m.scale||1,m.scale||1);
        const gears=[{x:0,y:0,n:m.train[0],angle:.16+time*m.speed}];
        for(const [index,n,degrees]of m.train.slice(1)){
          const p=gears[index],dir=degrees*Math.PI/180,span=1.25*(p.n+n);
          gears.push({n,x:p.x+span*Math.cos(dir),y:p.y+span*Math.sin(dir),
             angle:dir+Math.PI+(p.n*(dir-p.angle)-Math.PI)/n});
        }
        for(const g of gears){
          const {tile,half}=wheel(q.assets,b,g.n);
          c.save();c.translate(g.x,g.y);c.rotate(g.angle);
          c.drawImage(tile,-half,-half,half*2,half*2);c.restore();
        }
      }else if(m.gauge){
        const {w,h}=m;
        const y=h*(.55+.064*Math.sin(time*.86));
        const r=Math.min(w*.16,h*.04);
        disc(c,w*.5,y,r,b?"#b36939":"#776755",b?"#493729":"#3e382b",.87);
        rule(c,w*.5-r*.71,y-r*.3,w*.5+r*.6,y-r*.3,b?"#f3ce83":"#fdf6dd",.82);
        if(b&&time>0)for(let k=0;k<3;k++){
          const u=(time*.13+k*.31)%1;
          c.globalAlpha=.69*Math.sin(u*Math.PI);
          disc(c,w*(.52+Math.cos(13*u+k)*.093),h*(.81-.41*u),.75+k*.32,null,"#d4e9dc",.7);
        }
      }
      c.restore();
    }
  }

  // Reflected daylight is confined to the single piece of optical glass.
  function catchFirstLight(c,q,t){
    const gate=q.level.solids.find(r=>r.id==="gate"&&!r.disabled);
    if(!gate || q.proof || t===0)return;
    c.save();c.translate(gate.x,gate.y);
    c.translate(68,92);c.scale(.916,.835);c.translate(-68,-92);
    c.beginPath();c.moveTo(61,42);c.lineTo(84,91);c.lineTo(40,91);c.closePath();c.clip();
    const phase=.5-.5*Math.cos(t*.78);
    c.globalAlpha*=.22*Math.sin(Math.PI*phase);
    const x=39+phase*34;
    c.fillStyle="#ffedb3";c.beginPath();c.moveTo(x,94);c.lineTo(x+8,94);
    c.lineTo(x+29,45);c.lineTo(x+18,45);c.closePath();c.fill();c.restore()
  }
  // Light moves across the old silk nap, leaving the position of the impression fixed.
  function nap(c,q,t){
    if(!t||q.proof)return;
    const w=q.level.solids.find(v=>v.id==="doorRightWall"&&!v.disabled);
    if(!w)return;
    c.save();c.translate(w.x,w.y);mask(c,20,19,188,56);
    const x=86+18*Math.sin(t*.57);
    c.fillStyle="rgba(237,197,119,.049)";
    c.beginPath();c.moveTo(x+25,18);c.lineTo(x+49,18);c.lineTo(x+21,76);c.lineTo(x-5,76);c.fill();
    c.strokeStyle="rgba(246,201,122,"+(.095+.084*Math.sin(t*1.3))+")";c.lineWidth=1.2;
    c.beginPath();c.arc(113,43,20.1,3.31,5.56);c.stroke();c.restore()
  }
  function exposure(q,L){
    const mobile=root.innerWidth<960;
    const w=q.w<=1400?(mobile?320:480):(mobile?384:640),h=Math.round(w*H/q.w);
    const [beam,cx,cy,radius]=q.assets.layout.accent;
    const map=surface(w,h),m=map.getContext("2d");
    const im=m.createImageData(w,h),arrival=new Float32Array(w*h);
    const paper=surface(q.w,H),layerCtx=paper.getContext("2d");
    const rnd=printNoise(812421);
    const noise=new Float32Array(128*128);
    for(let i=0;i<noise.length;i++)noise[i]=rnd()-.5;
    function swell(s,t){
      const x=Math.floor(s),y=Math.floor(t),u=smooth(s-x),v=smooth(t-y),k=(y&127)*128,j=((y+1)&127)*128;
      const a=x&127,b=(x+1)&127;
      return (noise[k+a]*(1-u)+noise[k+b]*u)*(1-v)+(noise[j+a]*(1-u)+noise[j+b]*u)*v;
    }
    const max=Math.max(Math.hypot(Math.max(q.w-L.x,L.x),Math.max(H-L.y,L.y))-L.r,1);
    for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++){
      const a=(x+.5)*q.w/w,b=(y+.5)*H/h;
      const r=Math.hypot(a-L.x,b-L.y)-L.r;
      // The first colour follows the main course and one curve of the architecture.
      const lift=q.assets.id==='1-1'
        ?71*Math.exp(-(((b-371)/48)**2))+52*Math.exp(-(((Math.hypot(a-241,(b-743)*1.39)-404)/72)**2))
        :86*Math.exp(-(((b-beam)/58)**2))+73*Math.exp(-(((Math.hypot(a-cx,b-cy)-radius)/63)**2));
      const d=90*swell(a/103,b/88)+34*swell(a/29,b/19)+13*swell(a/8,b/7)+5*noise[i&16383];
      const rate=r/max+smooth(r/115)*(d-lift)/max;
      arrival[i]=r<=0?-.14:Math.min(.93,Math.max(0,rate*.95));
    }
    return {map,m,im,arrival,paper,layerCtx,x:L.x,y:L.y,r:L.r};
  }
  function reveal(c,q,L,time,u){
    if(u>=1){
      q.damp=null;
      layer(c,q,1,time,false);
      return;
    }
    let a=q.damp;
    if(!a||a.x!==L.x||a.y!==L.y||a.r!==L.r)a=q.damp=exposure(q,L);
    const {map,m,im,arrival,paper,layerCtx:d}=a;
    const progress=smooth((u-.072)/.916)*1.11;
    for(let i=0;i<arrival.length;i++){
      const k=(progress-arrival[i])/.134;
      im.data[i*4+3]=k<=0?0:k>=1?255:Math.round(255*k*k*(3-2*k));
    }
    m.putImageData(im,0,0);
    d.save();
    layer(d,q,1,time,false);
    d.globalCompositeOperation='destination-in';d.drawImage(map,0,0,q.w,H);d.restore();
    c.drawImage(paper,0,0,q.w,H);
  }

  function glass(c,L,p,dragging){
    c.save();
    const {x,y,r}=L;
    const a=Math.atan2(p.y-20-y,p.x-x);
    const near=Math.abs(Math.hypot(p.x-x,p.y-20-y)-r)<31;
    function arc(rad,color,w){
      c.beginPath();c.arc(x,y,rad,near?a+.17:0,near?a+tau-.17:tau);
      c.strokeStyle=color;c.lineWidth=w;c.stroke();
    }
    // A small break in the bezel keeps the apprentice visible.
    const frame = "#AC8040";
    arc(r + 0.6, "#3b2e19", 6.2);
    arc(r + 0.6, frame, 4.1);
    arc(r - 1.4, dragging ? "#fff6d1" : "rgba(255, 248, 224, 0.82)", 0.9);
    c.beginPath();
    c.arc(x, y, r - 8.5, 3.65, 4.35);
    c.strokeStyle = "rgba(90,64,23,.43)";
    c.lineWidth = 2.0;
    c.lineCap = "round";
    c.stroke();
    c.restore();
  }
  function handle(c,x,y,hx,hy) {
    c.save();c.translate(x,y);c.rotate(Math.atan2(hy-y,hx-x));
    const d=Math.hypot(hy-y,hx-x);
    // Brushed brass stem, with a turned walnut grip in the study.
    const brass = ["#4c3919", "#c9a85d", "#f0dca0", "#9e7b38", "#3d2d14"];
    bevel(c, 0, -2.5, d, 5.0, brass);
    bevel(c, 2, -4.0, 4.5, 8.0, brass);
    if (current?.assets.ch === 2 && d > 23) {
      bevel(c,8,-3.4,d-14,6.8,["#33190d","#58260f","#8d4523","#763519","#492110","#31150b"]);
      bevel(c,7,-4,3.1,8,brass);
      bevel(c,d-11,-4,3,8,brass);
    }
    bead(c, d, 0, 8.2, brass);
    c.restore();
  }
  function apprentice(c,lean,dy,face,fall,walk,t,vx=0,vy=0) {
    c.save();
    c.translate(lean*.8,dy);c.scale(face<0?-1:1,1);
    // A dark cloak, a single eye, a narrow trailing ribbon. The foot points
    // and their coupling cues remain the original renderer's responsibility.
    // A narrow outline cut back to the paper keeps the coat legible over ink.
    c.strokeStyle="#fff8e4dd";c.lineWidth=3.8;c.lineJoin="round";
    c.beginPath();c.moveTo(-4,-33);c.lineTo(-7.6,-14);c.lineTo(7.6,-14);c.lineTo(4,-33);c.stroke();
    const d=fall?9:7.4;
    c.strokeStyle="#151311";c.lineWidth=1.5;
    c.fillStyle=grad(c,-7,0,7,0,["#100e0d","#322b29","#171617","#45403a"]);
    c.beginPath();c.moveTo(-4.2,-31.5);c.lineTo(4.5,-31.5);
    c.lineTo(d,-14);c.quadraticCurveTo(1,-12,-d,-14);c.closePath();c.fill();c.stroke();
    rule(c,3.2,-28,4.9,-16,"#ecd8a457",.8);
    const flow=fall?-11:Math.sin(t*3)*1.7+4-3*walk-4*Math.abs(vx)-5*vy;
    const tail=face*vx*7;
    c.beginPath(); c.moveTo(4,-32);
    c.bezierCurveTo(-9,-29,-15-tail*.55,-32+flow*2,-33-tail,-30+flow);
    c.lineTo(-28-tail,-28+flow);c.lineTo(-32-tail,-25+flow);
    c.bezierCurveTo(-16,-26+flow*1.6,-9,-25,4,-28); c.closePath();
    c.fillStyle=grad(c,-30,-28,0,-28,["#ce7520","#ffb820","#ec8716","#e4a023"]);
    c.fill(); c.strokeStyle="#92430c";c.lineWidth=.72;c.stroke();
    rule(c,-5,-29,5,-29,"#ed9921",2.6);
    const g=c.createRadialGradient(-2,-40,1,0,-37.8,6.9);
    g.addColorStop(0,"#fff");g.addColorStop(.74,"#fffbeb");g.addColorStop(1,"#c5b292");
    disc(c,0,-37.7,6.65,g,"#15120e",1.55);
    disc(c,3.25,-37.8,1.55,"#15110f");c.restore();
  }
  // The journal and image exports share the full-resolution art pipeline.
  async function printTo(canvas,level,room=0,b=1) {
    if(!available(level))return false;
    const a=current?.level===level?current.assets:await impressions(artId(level),room,+b);
    const w=Optics.getWorldWidth(level);
    const img=impression(level,room,a,b,Math.min(2,canvas.width/w),true);
    const c=canvas.getContext("2d");
    const q={assets:a,w,level,room,layers:[],proof:true};q.layers[b]=img;
    c.save();c.scale(canvas.width/w,canvas.height/H);layer(c,q,b,4.2,false);c.restore();
    img.width=1;img.height=1;
    return true;
  }
  root.OA.Plates={prepare,available,get,layer,inGlassBackdrop,inGlass,reveal,glass,handle,apprentice,printTo,smooth};
})(window);
