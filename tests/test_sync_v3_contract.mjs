import {test} from "node:test";
import assert from "node:assert/strict";
import {webcrypto,randomUUID} from "node:crypto";
if(!globalThis.crypto?.subtle)Object.defineProperty(globalThis,"crypto",{value:webcrypto,configurable:true});
import {createRequire} from "node:module";
import {generateRecoveryCode,unlockRecoveryCode} from "../app/shared-crypto.mjs";
import {encodeV3Record,decodeV3Record,isValidDeletedAt,isValidPurgedAt,isValidAuthorRole,isValidAuthorUserId,isValidComment,isValidCommentsList,pickRecordMetadata,validateRecordMetadata} from "../app/sync-v3-contract.mjs";
const require=createRequire(import.meta.url);
const ArchiveV3=require("../app/archive-v3.js");
const blob=(n,type="image/png")=>new Blob([new Uint8Array([n,n+1])],{type});
const context=()=>({archiveId:randomUUID(),memoryId:randomUUID(),operationId:randomUUID(),revision:1});
const crop={algorithm:"homography-js-v1",points:[{x:1,y:2},{x:3,y:4},{x:5,y:6},{x:7,y:8}],input:{width:100,height:200},output:{width:80,height:160}};
const record=()=>({id:"legacy-local-id",schemaVersion:3,kind:"letter",title:"Carta de prueba",date:"2026-11-25",from:"A",to:"B",note:"Texto privado",tags:["recuerdo"],favorite:true,createdAt:"2026-11-01T00:00:00Z",updatedAt:"2026-11-25T00:00:00Z",pages:[
 {id:"p-0",caption:"Hoja uno",front:blob(1),back:blob(3,"image/gif"),frontDerived:blob(5),backDerived:blob(7),frontCrop:crop,backCrop:crop,thumb:blob(99)},
 {id:"p-1",caption:"Hoja dos",front:blob(9,"image/webp"),back:null,frontDerived:null,backDerived:null,frontCrop:null,backCrop:null}]});
const tools={validateImage:async b=>assert.ok(b instanceof Blob),makeThumb:async b=>new Blob([await b.arrayBuffer()],{type:"image/jpeg"})};
const key=async()=>unlockRecoveryCode(await generateRecoveryCode());
test("v3 two pages, all originals/derivatives, metadata, crop and local identity roundtrip",async()=>{
 const k=await key(),c=context(),r=record(),p=await encodeV3Record(k,c,r),out=await decodeV3Record(k,c,p,tools);
 assert.equal(p.assets.length,5);assert.equal(out.id,r.id);assert.equal(out.updatedAt,r.updatedAt);assert.equal(out.createdAt,r.createdAt);
 assert.equal(out.favorite,true);assert.deepEqual(out.tags,r.tags);assert.equal(out.note,r.note);
 for(let i=0;i<r.pages.length;i++){
  const a=r.pages[i],b=out.pages[i];assert.equal(a.id,b.id);assert.equal(a.caption,b.caption);assert.deepEqual(a.frontCrop,b.frontCrop);assert.deepEqual(a.backCrop,b.backCrop);
  for(const side of ["front","back","frontDerived","backDerived"]){
   if(!a[side])assert.equal(b[side],null);else {assert.equal(a[side].type,b[side].type);assert.deepEqual(await a[side].arrayBuffer(),await b[side].arrayBuffer());}
  }
 }
 assert.equal(out.front,out.pages[0].front);assert.equal(out.thumb,out.pages[0].thumb);assert.equal(r.pages[0].thumb.size,2);
 assert.equal(p.format,"archivito-sync-record-v3");assert.ok(!JSON.stringify(p).includes(r.note));assert.ok(!JSON.stringify(p).includes(r.id));
});
test("all 25 pages and 100 assets supported within local byte budget",async()=>{
 const k=await key(),c=context(),r=record();r.pages=Array.from({length:25},(_,i)=>({...r.pages[0],id:"page-"+i}));
 const p=await encodeV3Record(k,c,r);assert.equal(p.assets.length,100);assert.equal((await decodeV3Record(k,c,p,tools)).pages.length,25);
});
test("wrong key or context, missing, duplicated or tampered ciphertext rejected",async()=>{
 const k=await key(),c=context(),p=await encodeV3Record(k,c,record());
 await assert.rejects(decodeV3Record(await key(),c,p,tools));
 await assert.rejects(decodeV3Record(k,{...c,operationId:randomUUID()},p,tools));
 await assert.rejects(decodeV3Record(k,c,{...p,assets:p.assets.slice(1)},tools));
 await assert.rejects(decodeV3Record(k,c,{...p,assets:[...p.assets,p.assets[0]]},tools));
 const bad=structuredClone(p);bad.assets[0].ciphertext[0]^=1;
 let thumbnails=0;await assert.rejects(decodeV3Record(k,c,bad,{...tools,makeThumb:async()=>{thumbnails++;return blob(1);}}));assert.equal(thumbnails,0);
});
test("reject malformed source without truncating original",async()=>{
 const k=await key(),c=context(),r=record();r.title="x".repeat(121);
 await assert.rejects(encodeV3Record(k,c,r));assert.equal(r.title.length,121);
 r.title="ok";r.pages[0].back=null;await assert.rejects(encodeV3Record(k,c,r));
 r.pages[0].back=blob(3);r.pages[1].id=r.pages[0].id;await assert.rejects(encodeV3Record(k,c,r));
});
test("per-image and aggregate size limits fail before encryption",async()=>{
 const k=await key(),c=context(),r=record();
 r.pages[0].front=new Blob([new Uint8Array(35*1024*1024+1)],{type:"image/png"});await assert.rejects(encodeV3Record(k,c,r));
 const big=new Blob([new Uint8Array(33*1024*1024)],{type:"image/png"});
 r.pages[0].front=big;r.pages[0].back=big;r.pages[0].frontDerived=big;r.pages[0].backDerived=big;await assert.rejects(encodeV3Record(k,c,r));
});
test("image validation failure aborts materialization",async()=>{
 const k=await key(),c=context(),p=await encodeV3Record(k,c,record());
 await assert.rejects(decodeV3Record(k,c,p,{...tools,validateImage:async()=>{throw Error("invalid image");}}));
});
test("QA-01.5A: caracterización de rechazos en encode/decode sin mutar original",async()=>{
 const k=await key(),c=context(),r=record();
 const p=await encodeV3Record(k,c,r);
 // Herramientas faltantes o miniatura inválida rechazan en cerrado.
 await assert.rejects(decodeV3Record(k,c,p,{}));
 await assert.rejects(decodeV3Record(k,c,p,{...tools,makeThumb:async()=>new Blob([],{type:"image/jpeg"})}));
 await assert.rejects(decodeV3Record(k,c,p,{...tools,makeThumb:async()=>new Blob([new Uint8Array([1])],{type:"text/plain"})}));
 // Crop sin derivado, schemaVersion distinto o tipo MIME no permitido rechazan antes de cifrar.
 const badSchema=record();badSchema.schemaVersion=2;await assert.rejects(encodeV3Record(k,c,badSchema));
 const badCrop=record();badCrop.pages[0].frontDerived=null;await assert.rejects(encodeV3Record(k,c,badCrop));
 const badMime=record();badMime.pages[0].front=blob(1,"image/bmp");await assert.rejects(encodeV3Record(k,c,badMime));
});
test("CLOUD-03 (Fase 1 · PR 2): deletedAt cifrado (activo, papelera, restaurado y rechazos fail-closed)",async()=>{
 assert.equal(isValidDeletedAt(null),true);
 assert.equal(isValidDeletedAt("2026-12-10T18:00:00.000Z"),true);
 for(const bad of ["","2026","not-a-date",123,"2026-12-10T18:00:00.000000000000000000000Z",{}]){
  assert.equal(isValidDeletedAt(bad),false);
 }
 const k=await key(),c=context();
 // Registro legacy sin deletedAt se decodifica con deletedAt: null.
 const legacyOut=await decodeV3Record(k,c,await encodeV3Record(k,c,record()),tools);
 assert.equal(legacyOut.deletedAt,null);

 // Registro en papelera cifra deletedAt dentro del manifiesto sin exponerlo en claro.
 const trashed={...record(),deletedAt:"2026-12-10T18:05:00.000Z"};
 const pkg=await encodeV3Record(k,c,trashed);
 assert.ok(!JSON.stringify(pkg).includes("2026-12-10T18:05:00.000Z"));
 const trashedOut=await decodeV3Record(k,c,pkg,tools);
 assert.equal(trashedOut.deletedAt,"2026-12-10T18:05:00.000Z");

 // Restaurado explícito (deletedAt: null) y rechazo fail-closed de valores inválidos.
 const restoredOut=await decodeV3Record(k,c,await encodeV3Record(k,c,{...record(),deletedAt:null}),tools);
 assert.equal(restoredOut.deletedAt,null);
 await assert.rejects(encodeV3Record(k,c,{...record(),deletedAt:"fecha-invalida"}));
 await assert.rejects(encodeV3Record(k,c,{...record(),deletedAt:""}));
});
test("CLOUD-05: lápida purgedAt opcional cifrada, ausente en recuerdos normales y validada fail-closed",async()=>{
 assert.equal(isValidPurgedAt("2026-12-12T20:00:00.000Z"),true);
 for(const bad of [null,"","fecha",42]){assert.equal(isValidPurgedAt(bad),false);}
 assert.equal(Object.hasOwn(pickRecordMetadata(record()),"purgedAt"),false);
 assert.equal(Object.hasOwn(pickRecordMetadata({...record(),purgedAt:null}),"purgedAt"),false);
 const meta=pickRecordMetadata({...record(),deletedAt:"2026-12-12T19:00:00.000Z",purgedAt:"2026-12-12T20:00:00.000Z"});
 assert.equal(meta.purgedAt,"2026-12-12T20:00:00.000Z");
 assert.equal(validateRecordMetadata({...meta}).deletedAt,"2026-12-12T19:00:00.000Z");
 assert.throws(()=>validateRecordMetadata({...meta,purgedAt:"invalida"}));
 assert.throws(()=>validateRecordMetadata({...meta,purgedAt:null}));
 const k=await key(),c=context();
 const pkg=await encodeV3Record(k,c,{...record(),deletedAt:"2026-12-12T19:00:00.000Z",purgedAt:"2026-12-12T20:00:00.000Z"});
 assert.ok(!JSON.stringify(pkg).includes("2026-12-12T20:00:00.000Z"));
 assert.equal((await decodeV3Record(k,c,pkg,tools)).purgedAt,"2026-12-12T20:00:00.000Z");
});
test("CLOUD-07 (PR 2): autoría cifrada opcional authorRole/authorUserId y preservación en archive-v3",async()=>{
 const uid=randomUUID();
 assert.equal(isValidAuthorRole("owner"),true);
 assert.equal(isValidAuthorRole("editor"),true);
 for(const bad of ["admin","",null,undefined,42]){assert.equal(isValidAuthorRole(bad),false);}
 assert.equal(isValidAuthorUserId(uid),true);
 for(const bad of ["no-uuid","",null,undefined]){assert.equal(isValidAuthorUserId(bad),false);}

 // Registro previo sin autoría conserva contrato sin claves extra y decodifica con null.
 assert.equal(Object.hasOwn(pickRecordMetadata(record()),"authorRole"),false);
 assert.equal(Object.hasOwn(pickRecordMetadata(record()),"authorUserId"),false);
 const k=await key(),c=context();
 const legacyDecoded=await decodeV3Record(k,c,await encodeV3Record(k,c,record()),tools);
 assert.equal(legacyDecoded.authorRole,null);
 assert.equal(legacyDecoded.authorUserId,null);

 // Registro con autoría cifra authorRole/authorUserId dentro del manifiesto sin exponerlos en claro.
 const authored={...record(),authorRole:"editor",authorUserId:uid};
 const pkg=await encodeV3Record(k,c,authored);
 assert.ok(!JSON.stringify(pkg).includes(uid));
 const decoded=await decodeV3Record(k,c,pkg,tools);
 assert.equal(decoded.authorRole,"editor");
 assert.equal(decoded.authorUserId,uid);

 // Valores inválidos rechazados fail-closed.
 assert.throws(()=>validateRecordMetadata({...pickRecordMetadata(authored),authorRole:"guest"}));
 assert.throws(()=>validateRecordMetadata({...pickRecordMetadata(authored),authorUserId:"bad-uid"}));

 // ArchiveV3 preserva authorRole/authorUserId en normalize, encode y decode v3.
 const norm=ArchiveV3.normalize(authored);
 assert.equal(norm.authorRole,"editor");
 assert.equal(norm.authorUserId,uid);
 const encoded=await ArchiveV3.encode(authored,async()=>"data:image/png;base64,iVBORw0KGgo=");
 assert.equal(encoded.authorRole,"editor");
 assert.equal(encoded.authorUserId,uid);
 const restored=await ArchiveV3.decode(
  encoded,
  ArchiveV3.FORMAT,
  ()=>blob(1),
  ()=>{},
  async b=>b,
 );
 assert.equal(restored.authorRole,"editor");
 assert.equal(restored.authorUserId,uid);
 const legacyV2=await ArchiveV3.decode(
  {...encoded,authorRole:"owner",authorUserId:uid},
  "nuestro-archivo-v2",
  ()=>blob(1),
  ()=>{},
  async b=>b,
 );
 assert.equal(legacyV2.authorRole,null);
 assert.equal(legacyV2.authorUserId,null);
});
test("CLOUD-07 (PR 3): comentarios cifrados opcionales, validación fail-closed y preservación en archive-v3",async()=>{
 const uid=randomUUID();
 const c1={id:randomUUID(),authorRole:"owner",authorUserId:uid,text:"Primer comentario sintético",createdAt:"2026-12-14T10:00:00.000Z"};
 const c2={id:randomUUID(),authorRole:"editor",text:"Respuesta editada",createdAt:"2026-12-14T10:05:00.000Z",updatedAt:"2026-12-14T10:06:00.000Z"};
 const c3={id:randomUUID(),authorRole:"local",text:"",createdAt:"2026-12-14T10:07:00.000Z",updatedAt:"2026-12-14T10:08:00.000Z",deletedAt:"2026-12-14T10:08:00.000Z"};

 assert.equal(isValidComment(c1),true);
 assert.equal(isValidComment(c2),true);
 assert.equal(isValidComment(c3),true);
 for(const bad of [
  null,
  [],
  {...c1,extra:"no-permitido"},
  {...c1,id:"no-uuid"},
  {...c1,authorRole:"guest"},
  {...c1,authorUserId:"bad-uid"},
  {...c1,createdAt:"invalida"},
  {...c1,updatedAt:"invalida"},
  {...c1,deletedAt:"invalida"},
  {...c1,text:"   "},
  {...c1,text:"x".repeat(601)},
 ]){assert.equal(isValidComment(bad),false);}
 assert.equal(isValidCommentsList([c1,c2,c3]),true);
 assert.equal(isValidCommentsList([c1,c1]),false);
 assert.equal(isValidCommentsList("no-array"),false);

 // Sin comentarios: no agrega clave extra y decodifica a [].
 assert.equal(Object.hasOwn(pickRecordMetadata(record()),"comments"),false);
 assert.equal(Object.hasOwn(pickRecordMetadata({...record(),comments:[]}),"comments"),false);
 assert.throws(()=>pickRecordMetadata({...record(),comments:"invalido"}));

 const k=await key(),c=context();
 const commented={...record(),comments:[c1,c2,c3]};
 const pkg=await encodeV3Record(k,c,commented);
 assert.ok(!JSON.stringify(pkg).includes("Primer comentario sintético"));
 const decoded=await decodeV3Record(k,c,pkg,tools);
 assert.deepEqual(decoded.comments,[c1,c2,c3]);

 // ArchiveV3 preserva comentarios válidos en normalize/encode/decode v3 y limpia en v2.
 const norm=ArchiveV3.normalize({...commented,comments:[c1,c2,c3,{id:"malo"}]});
 assert.deepEqual(norm.comments,[c1,c2,c3]);
 const encoded=await ArchiveV3.encode(commented,async()=>"data:image/png;base64,iVBORw0KGgo=");
 assert.deepEqual(encoded.comments,[c1,c2,c3]);
 const restored=await ArchiveV3.decode(encoded,ArchiveV3.FORMAT,()=>blob(1),()=>{},async b=>b);
 assert.deepEqual(restored.comments,[c1,c2,c3]);
 const legacyV2=await ArchiveV3.decode(encoded,"nuestro-archivo-v2",()=>blob(1),()=>{},async b=>b);
 assert.deepEqual(legacyV2.comments,[]);
});
