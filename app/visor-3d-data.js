/* Archivito 0.3B.1: solo lecturas IndexedDB; fallback 2D si falla WebGL. */
(function(){
"use strict";
const $=s=>document.querySelector(s);
const params=new URLSearchParams(location.search);
const id=params.get("recuerdo"),desired=Number(params.get("hoja")||0);
const force2d=params.get("modo")==="2d";
let item=null,pages=[],index=0,side="front",derived=true,flat=true,viewer=null,threeModule=null;
let urls=[],sequence=0,closed=false;
function report(message,error=false){$("#status").textContent=message;$("#status").classList.toggle("error",error);}
function clearUrls(){urls.forEach(u=>URL.revokeObjectURL(u));urls=[];}
function chosen(p,face){
 if(derived&&p[face+"Derived"] instanceof Blob){return p[face+"Derived"];}
 return p[face] instanceof Blob?p[face]:null;
}
 function readShape(){
  return {
    curve:Number($("#curve")?.value??28)/100,
    foldMode:$("#fold-mode")?.value||"none",
    foldDepth:Number($("#fold-depth")?.value??55)/100,
    thickness:Number($("#thickness")?.value??25)/1000
  };
 }
 function syncShapeReadouts(){
  const s=readShape();
  if($("#curve-value"))$("#curve-value").textContent=Math.round(s.curve*100)+" %";
  if($("#fold-depth-value"))$("#fold-depth-value").textContent=Math.round(s.foldDepth*100)+" %";
  if($("#thickness-value"))$("#thickness-value").textContent=globalThis.ArchivitoPaperMath?.thicknessLabel?.(s.thickness)||"Normal";
  if($("#fold-depth"))$("#fold-depth").disabled=flat||s.foldMode==="none";
 }
 function update(){
  if(!item)return;
  const p=pages[index];
  $("#return-link").href="./index.html?recuerdo="+encodeURIComponent(id)+"&hoja="+index;
  $("#page-position").textContent="Hoja "+(index+1)+" / "+pages.length;
  $("#prev").disabled=index===0;$("#next").disabled=index===pages.length-1;
  $("#front").classList.toggle("active",side==="front");
  $("#back").classList.toggle("active",side==="back");
  $("#sources").disabled=!pages.some(p=>p.frontDerived||p.backDerived);
  $("#sources").textContent=derived?"Ver fotos originales":"Ver digitalizaciones";
  $("#toggle-2d").textContent=flat?"Activar visor 3D":"Cambiar a vista 2D";
  ["#reset","#zoom-in","#zoom-out","#curve","#fold-mode","#thickness"].forEach(s=>{if($(s))$(s).disabled=flat;});
  syncShapeReadouts();
  $("#webgl-stage").hidden=flat;$("#flat-view").hidden=!flat;
  $("#hint").textContent=flat?"Vista de lectura 2D · deslizá horizontalmente o usá las flechas para cambiar de hoja":
    "1 dedo gira · 2 dedos acercan y desplazan · doble toque hace zoom de lectura";
  clearUrls();
  if(flat){
    const blob=chosen(p,side),img=$("#flat-image");
    img.hidden=!blob;$("#noimage").style.display=blob?"none":"block";
    if(blob){const url=URL.createObjectURL(blob);urls.push(url);img.src=url;}
    else img.removeAttribute("src");
  }
 }
 async function photoSize(blob){
  if(!blob)return {width:3,height:4};
  if(typeof ArchivitoImageMobile==="object"&&typeof ArchivitoImageMobile.orientedSize==="function"){
    const s=await ArchivitoImageMobile.orientedSize(blob);
    return {width:s.width,height:s.height};
  }
  const b=await createImageBitmap(blob);
  try{return {width:b.width,height:b.height};}finally{b.close();}
 }
 function fallback(reason){
  ++sequence;
  viewer?.dispose();viewer=null;flat=true;
  update();report(reason+" Vista 2D disponible.",true);
 }
 async function redraw(){
  if(flat||!viewer)return;
  const revision=++sequence,p=pages[index],front=chosen(p,"front"),back=chosen(p,"back");
  try{
    const size=await photoSize(front);
    if(revision!==sequence||closed)return;
    await viewer.setPage({...size,front,back,...readShape()});
    if(revision!==sequence||closed)return;
    viewer.showSide(side);
    report("Visor Three.js local activo. Las fotos originales no se modificaron.");
  }catch(e){fallback("No se pudo cargar el papel: "+e.message);}
 }
async function enable3D(){
 if(!flat||!item||closed)return;
 if(force2d){report("Modo 2D forzado. Abrí esta página sin modo=2d para usar WebGL.");return;}
 if(viewer){flat=false;update();await redraw();return;}
 try{
   report("Iniciando Three.js desde node_modules...");
   threeModule??=await import("./visor-three.js");
   if(closed)return;
   viewer=threeModule.createThreeViewer($("#webgl-stage"),{onFailure:error=>fallback(error.message)});
   flat=false;update();await redraw();
 }catch(e){fallback("Three.js/WebGL no disponible ("+e.message+"). Instalá la dependencia con npm install y recargá.");}
}
function refresh(){if(!flat&&viewer){update();void redraw();}else update();}
async function loadRecord(){
 if(!id||id.length>200)throw new Error("Abrí este visor desde una carta de la biblioteca.");
 $("#return-link").href="./index.html?recuerdo="+encodeURIComponent(id)+"&hoja="+(Number.isInteger(desired)&&desired>=0?desired:0);
 const db=await new Promise((resolve,reject)=>{
   const q=indexedDB.open("nuestro-archivo-cartas-v1",1);
   q.onupgradeneeded=()=>{if(!q.result.objectStoreNames.contains("letters"))q.result.createObjectStore("letters",{keyPath:"id"});};
   q.onerror=()=>reject(q.error);q.onsuccess=()=>resolve(q.result);
 });
 let raw;
 try{raw=await new Promise((resolve,reject)=>{
   const req=db.transaction("letters","readonly").objectStore("letters").get(id);
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });}finally{db.close();}
 if(!raw)throw new Error("Carta no encontrada en este navegador y origen.");
 item=ArchivitoArchiveV3.normalize(raw);pages=item.pages;
 if(!pages.length)throw new Error("Esta carta no tiene hojas.");
 index=Number.isInteger(desired)?Math.min(pages.length-1,Math.max(0,desired)):0;
 $("#title").textContent=item.title;
 const trashPrefix=item.deletedAt?"En papelera · ":"";
 $("#detail").textContent=trashPrefix+"Archivo local · "+pages.length+" hojas · pliegues y grosor aproximados, no escaneo 3D exacto";
 update();report("Carta cargada. Podés verla en modo 2D sin dependencias.");
 if(!force2d)await enable3D();
}
function navigatePage(delta){
 const next=index+delta;
 if(next<0||next>=pages.length)return;
 index=next;side="front";refresh();
}
$("#front").onclick=()=>{side="front";viewer?.showSide(side);update();};
$("#back").onclick=()=>{side="back";viewer?.showSide(side);update();};
$("#prev").onclick=()=>navigatePage(-1);
$("#next").onclick=()=>navigatePage(1);
$("#sources").onclick=()=>{derived=!derived;refresh();};
$("#toggle-2d").onclick=()=>{if(flat)void enable3D();else{flat=true;update();report("Vista de lectura 2D activa.");}};
$("#zoom-in").onclick=()=>viewer?.zoom(.85);
$("#zoom-out").onclick=()=>viewer?.zoom(1.16);
$("#reset").onclick=()=>viewer?.reset();
$("#curve").oninput=e=>{syncShapeReadouts();viewer?.setCurvature(Number(e.target.value)/100);};
if($("#fold-mode"))$("#fold-mode").onchange=()=>{const s=readShape();syncShapeReadouts();viewer?.setFold?.(s.foldMode,s.foldDepth);};
if($("#fold-depth"))$("#fold-depth").oninput=()=>{const s=readShape();syncShapeReadouts();viewer?.setFold?.(s.foldMode,s.foldDepth);};
if($("#thickness"))$("#thickness").oninput=()=>{const s=readShape();syncShapeReadouts();viewer?.setThickness?.(s.thickness);};
const flatEl=$("#flat-view");
if(flatEl&&typeof flatEl.addEventListener==="function"){
 let touchStart=null;
 flatEl.addEventListener("touchstart",e=>{
   touchStart=flat&&e.touches?.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY,t:Date.now()}:null;
 },{passive:true});
 flatEl.addEventListener("touchend",e=>{
   if(!flat||!touchStart||!e.changedTouches?.length){touchStart=null;return;}
   const t=e.changedTouches[0];
   const dir=globalThis.ArchivitoPaperMath?.detectHorizontalSwipe?.(t.clientX-touchStart.x,t.clientY-touchStart.y,Date.now()-touchStart.t)||0;
   touchStart=null;
   if(dir!==0)navigatePage(-dir);
 },{passive:true});
}
document.addEventListener("keydown",e=>{
 if(!item||/input|textarea|select/i.test(e.target?.tagName||""))return;
 if(e.key==="ArrowLeft")navigatePage(-1);
 else if(e.key==="ArrowRight")navigatePage(1);
 else if(e.key==="f"||e.key==="F"){side=side==="front"?"back":"front";viewer?.showSide(side);update();}
 else if(!flat&&(e.key==="+"||e.key==="="))viewer?.zoom(.85);
 else if(!flat&&e.key==="-")viewer?.zoom(1.16);
 else if(!flat&&e.key==="0")viewer?.reset();
});
window.addEventListener("pagehide",()=>{closed=true;++sequence;viewer?.dispose();clearUrls();},{once:true});
loadRecord().catch(e=>report("No se pudo abrir el visor: "+e.message,true));
})();