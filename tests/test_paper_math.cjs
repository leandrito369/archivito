"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const p=require("../app/paper-math.js");
test("las dimensiones del papel respetan proporciones con límites",()=>{
 assert.ok(Math.abs(p.dimensions(300,400).width-1.8)<1e-9);
 assert.equal(p.dimensions(400,300).height,2.4);
 assert.equal(p.dimensions(500,500).ratio,1);
 assert.throws(()=>p.dimensions(0,300));
});
test("curvatura cero genera papel plano; bordes se elevan al aumentarla",()=>{
 const w=1.8,h=2.4;
 for(const x of [-w/2,0,w/2])assert.equal(p.shape(x,0,w,h,0),0);
 assert.equal(p.shape(0,0,w,h,.5),0);
 assert.ok(p.shape(w/2,0,w,h,.5)>.07);
 assert.ok(p.shape(-w/2,0,w,h,.5)>.07);
 assert.ok(Math.abs(p.shape(w/2,0,w,h,.5)-p.shape(-w/2,0,w,h,.5))<1e-8);
});
test("frente y dorso tienen mallas independientes y grosor constante",()=>{
 const w=1.9,h=2.4,curve=.5;
 const front=p.surfaceGeometry(w,h,curve,"front",4,4);
 const back=p.surfaceGeometry(w,h,curve,"back",4,4);
 assert.equal(front.length,75);assert.equal(back.length,75);
 for(let row=0;row<=4;row++)for(let col=0;col<=4;col++){
  const i=(row*5+col)*3,x=front[i],y=front[i+1];
  const opposite=(row*5+(4-col))*3;
  const backWorldZ=-back[opposite+2];
  assert.ok(Math.abs(front[i+2]-backWorldZ-p.THICKNESS)<1e-6,
   "grosor perdido "+x+","+y);
 }
});
test("los cantos enlazan todas las aristas y tienen índices válidos",()=>{
 const edge=p.edgeGeometry(1.8,2.4,.4,10);
 assert.equal(edge.positions.length,4*(10+1)*2*3);
 assert.equal(edge.indices.length,4*10*6);
 assert.ok([...edge.indices].every(i=>i<edge.positions.length/3));
});
test("rechaza malla con resolución o cara inválidas",()=>{
 assert.throws(()=>p.surfaceGeometry(2,3,0,"invalid"));
 assert.throws(()=>p.surfaceGeometry(2,3,0,"front",1,16));
 assert.throws(()=>p.shape(0,0,0,2,0));
});
test("0.3B.2: perfiles de pliegue aproximado y normalización de parámetros",()=>{
 assert.equal(p.normalizeFoldMode("trifold-h"),"trifold-h");
 assert.equal(p.normalizeFoldMode("desconocido"),"none");
 assert.equal(p.normalizeFoldDepth(1.5),1);
 assert.equal(p.normalizeFoldDepth("nope"),0);
 assert.equal(p.normalizeThickness(0.001),p.MIN_THICKNESS);
 assert.equal(p.normalizeThickness(0.9),p.MAX_THICKNESS);
 assert.equal(p.normalizeThickness("bad"),p.THICKNESS);
 assert.equal(p.thicknessLabel(0.012),"Fino");
 assert.equal(p.thicknessLabel(0.025),"Normal");
 assert.equal(p.thicknessLabel(0.06),"Cartulina");

 const w=1.8,h=2.4;
 // Sin pliegue o profundidad cero coincide exactamente con el perfil clásico.
 assert.equal(p.shape(0.4,0.8,w,h,0.3,{foldMode:"none",foldDepth:1}),p.shape(0.4,0.8,w,h,0.3));
 assert.equal(p.shape(0.4,0.8,w,h,0.3,{foldMode:"half-h",foldDepth:0}),p.shape(0.4,0.8,w,h,0.3));

 // Pliegue horizontal en 2: valle al centro y extremos superior/inferior simétricos elevados.
 const halfCenter=p.shape(0,0,w,h,0,{foldMode:"half-h",foldDepth:0.8});
 const halfTop=p.shape(0,h/2,w,h,0,{foldMode:"half-h",foldDepth:0.8});
 const halfBot=p.shape(0,-h/2,w,h,0,{foldMode:"half-h",foldDepth:0.8});
 assert.equal(halfCenter,0);
 assert.ok(halfTop>0.2);
 assert.ok(Math.abs(halfTop-halfBot)<1e-8);

 // Tríptico de sobre: centro plano y tercios superior/inferior levantados simétricamente.
 const triCenter=p.shape(0,0,w,h,0,{foldMode:"trifold-h",foldDepth:0.8});
 const triTop=p.shape(0,h/2,w,h,0,{foldMode:"trifold-h",foldDepth:0.8});
 const triBot=p.shape(0,-h/2,w,h,0,{foldMode:"trifold-h",foldDepth:0.8});
 assert.ok(triTop>triCenter+0.15);
 assert.ok(Math.abs(triTop-triBot)<1e-8);

 // Pliegue vertical y en cuartos.
 const vertSide=p.shape(w/2,0,w,h,0,{foldMode:"half-v",foldDepth:0.7});
 assert.ok(vertSide>0.18);
 const quarterCorner=p.shape(w/2,h/2,w,h,0,{foldMode:"quarter",foldDepth:0.7});
 assert.ok(quarterCorner>0.25);
});
test("0.3B.2: grosor regulable mantiene espesor exacto con pliegues y cantos sellados",()=>{
 const w=1.8,h=2.4,opts={foldMode:"trifold-h",foldDepth:0.75,thickness:0.06};
 const front=p.surfaceGeometry(w,h,0.35,"front",6,6,opts);
 const back=p.surfaceGeometry(w,h,0.35,"back",6,6,opts);
 for(let row=0;row<=6;row++)for(let col=0;col<=6;col++){
  const i=(row*7+col)*3;
  const opp=(row*7+(6-col))*3;
  const backWorldZ=-back[opp+2];
  assert.ok(Math.abs(front[i+2]-backWorldZ-0.06)<1e-6);
 }
 const edge=p.edgeGeometry(w,h,0.35,12,opts);
 assert.equal(edge.positions.length,4*(12+1)*2*3);
 // Primer par de vértices del canto superior coincide en z±thickness/2.
 assert.ok(Math.abs(edge.positions[2]-edge.positions[5]-0.06)<1e-6);
});
test("0.3B.2: utilidades táctiles (pan acotado, doble toque y swipe horizontal)",()=>{
 const clamped=p.clampPanTarget({x:5,y:-5},{width:2,height:2.4});
 assert.ok(clamped.x<=1.05 && clamped.x>0.9);
 assert.ok(clamped.y>=-1.3 && clamped.y<-1.1);
 assert.equal(clamped.z,0);

 // Doble toque acerca desde vista completa y vuelve al encuadre completo si ya está cerca.
 const zoomedIn=p.nextDoubleTapDistance(4.2,4.2,1.1);
 assert.ok(zoomedIn<3 && zoomedIn>=1.1);
 const zoomedOut=p.nextDoubleTapDistance(zoomedIn,4.2,1.1);
 assert.equal(zoomedOut,4.2);

 // Swipe horizontal en 2D.
 assert.equal(p.detectHorizontalSwipe(-90,10,220),-1);
 assert.equal(p.detectHorizontalSwipe(95,-12,240),1);
 assert.equal(p.detectHorizontalSwipe(30,5,150),0);
 assert.equal(p.detectHorizontalSwipe(100,90,200),0);
 assert.equal(p.detectHorizontalSwipe(-100,0,900),0);

 // Doble toque táctil.
 const tap1=p.detectDoubleTap({time:0,x:0,y:0},1000,120,200);
 assert.equal(tap1.triggered,false);
 const tapFar=p.detectDoubleTap(tap1.nextTap,1120,200,200);
 assert.equal(tapFar.triggered,false);
 const tap2=p.detectDoubleTap(tap1.nextTap,1180,125,204);
 assert.equal(tap2.triggered,true);
 assert.equal(tap2.nextTap.time,0);
});

