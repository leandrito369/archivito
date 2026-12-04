import {test,beforeEach,afterEach} from "node:test";
import assert from "node:assert/strict";
import {randomUUID,webcrypto} from "node:crypto";
if(!globalThis.crypto?.subtle){
 Object.defineProperty(globalThis,"crypto",{value:webcrypto,configurable:true});
}
import {generateRecoveryCode,unlockRecoveryCode} from "../app/shared-crypto.mjs";
import {prepareIncremental} from "../app/sync-incremental.mjs";
import {makeIncrementalWire,validateIncrementalWire} from "../app/sync-incremental-wire.mjs";
import {createIncrementalTransport} from "../app/sync-incremental-transport.mjs";
import {openIncrementalLabStore,drainIncrementalLab} from "../app/sync-incremental-local.mjs";
import {INC_LAB_MEMORIES,runIncrementalLab} from "../app/sync-incremental-lab.mjs";

function createMemoryIndexedDB(){
 const databases=new Map();
 return {
  open(name){
   const r={result:null,error:null,onupgradeneeded:null,onsuccess:null,onerror:null,onblocked:null};
   queueMicrotask(()=>{
    const fresh=!databases.has(name);
    const stores=fresh?new Map():databases.get(name);
    if(fresh){databases.set(name,stores);}
    const db={
     createObjectStore(storeName){
      if(!stores.has(storeName)){stores.set(storeName,new Map());}
      return {};
     },
     transaction(names,mode){
      const snapshots=new Map();
      for(const storeName of names){
       const map=stores.get(storeName);
       snapshots.set(storeName,new Map([...map.entries()].map(([k,v])=>[k,structuredClone(v)])));
      }
      let aborted=false;
      let done=false;
      let pending=0;
      const t={
       error:null,
       oncomplete:null,
       onabort:null,
       abort(){
        if(done){return;}
        aborted=true;
        done=true;
        if(mode==="readwrite"){
         for(const [storeName,snap] of snapshots){stores.set(storeName,snap);}
        }
        queueMicrotask(()=>t.onabort?.());
       },
       objectStore(storeName){
        const run=fn=>{
         pending+=1;
         const req={result:undefined,error:null,onsuccess:null,onerror:null};
         queueMicrotask(()=>{
          pending-=1;
          if(aborted){
           req.error=new Error("Aborted");
           req.onerror?.();
           return;
          }
          try{
           req.result=fn(stores.get(storeName));
           req.onsuccess?.();
          }catch(err){
           req.error=err;
           t.error=err;
           req.onerror?.();
           t.abort();
          }
         });
         return req;
        };
        return {
         get:k=>run(m=>structuredClone(m.get(k))),
         getAll:()=>run(m=>[...m.values()].map(v=>structuredClone(v))),
         add:v=>run(m=>{if(m.has(v.id)){throw new Error("ConstraintError");}m.set(v.id,structuredClone(v));return v.id;}),
         put:v=>run(m=>{m.set(v.id,structuredClone(v));return v.id;}),
         delete:k=>run(m=>{m.delete(k);}),
        };
       },
      };
      const tryComplete=()=>{
       if(done){return;}
       if(pending>0){setImmediate(tryComplete);return;}
       done=true;
       t.oncomplete?.();
      };
      setImmediate(tryComplete);
      return t;
     },
     close(){},
    };
    r.result=db;
    if(fresh){r.onupgradeneeded?.();}
    r.onsuccess?.();
   });
   return r;
  },
 };
}

function createFakeDocument(){
 let seq=0;
 return {
  createElement(tag){
   assert.equal(tag,"canvas");
   let label="blank";
   return {
    width:0,
    height:0,
    getContext(){
     return {
      createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
      putImageData(){},
      fillRect(){},
      fillText(text){label=String(text);},
      drawImage(){},
     };
    },
    toBlob(cb,type){
     seq+=1;
     const payload=new TextEncoder().encode(label+":"+seq);
     const out=new Uint8Array(8+payload.length);
     out.set([137,80,78,71,13,10,26,10],0);
     out.set(payload,8);
     cb(new Blob([out],{type:type||"image/png"}));
    },
   };
  },
 };
}

const savedGlobals={};
beforeEach(()=>{
 savedGlobals.indexedDB=globalThis.indexedDB;
 savedGlobals.document=globalThis.document;
 savedGlobals.createImageBitmap=globalThis.createImageBitmap;
 globalThis.indexedDB=createMemoryIndexedDB();
 globalThis.document=createFakeDocument();
 globalThis.createImageBitmap=async()=>({width:120,height:120,close(){}});
});
afterEach(()=>{
 globalThis.indexedDB=savedGlobals.indexedDB;
 globalThis.document=savedGlobals.document;
 globalThis.createImageBitmap=savedGlobals.createImageBitmap;
});

function reorderKeys(x){
 if(Array.isArray(x)){return x.map(reorderKeys);}
 if(x&&typeof x==="object"){
  return Object.fromEntries(Object.keys(x).toSorted((a,b)=>b.localeCompare(a)).map(k=>[k,reorderKeys(x[k])]));
 }
 return x;
}

async function makeFixture(){
 const key=await unlockRecoveryCode(await generateRecoveryCode());
 const archiveId=randomUUID();
 const m=randomUUID();
 const scope={userId:randomUUID(),archiveId,keyId:key.keyId};
 const c={archiveId,memoryId:m,operationId:randomUUID(),revision:1};
 const record={
  id:m,schemaVersion:3,kind:"letter",title:"Sintética",date:"2026-12-04",from:"A",to:"B",
  note:"Fixture",tags:[],favorite:false,createdAt:"2026-12-04",updatedAt:"2026-12-04",
  pages:[{id:"p1",caption:"",front:new Blob([new Uint8Array(96).fill(7)],{type:"image/png"}),back:null,frontDerived:null,backDerived:null,frontCrop:null,backCrop:null}],
 };
 const delta=await prepareIncremental(key,c,record);
 const wirePkg=await makeIncrementalWire(delta);
 return {key,scope,m,c,record,delta,wirePkg};
}

test("QA-01.5A local store: prepare, claim, renew, finish (synced/conflict/error), acceptRead canonical and cache",async()=>{
 const f=await makeFixture();
 await assert.rejects(openIncrementalLabStore({userId:"bad"}));
 const store=await openIncrementalLabStore(f.scope);
 try{
  await store.prepare(f.m,f.wirePkg.wire,f.wirePkg.chunk);
  // Duplicate pending job for same memory rejected
  await assert.rejects(store.prepare(f.m,f.wirePkg.wire,f.wirePkg.chunk));
  const j=await store.claim(f.m);
  assert.ok(j&&j.state==="uploading");
  assert.equal(await store.claim(f.m),null);
  assert.equal(await store.renew(f.m,j.token),true);
  assert.equal(await store.renew(f.m,randomUUID()),false);
  // Conflict with invalid actualOperationId rejected, valid conflict recorded
  await assert.rejects(store.finish(f.m,j.token,{state:"conflict",operationId:f.c.operationId,actualRevision:1,actualOperationId:"bad"}));
  assert.equal(await store.finish(f.m,j.token,{state:"conflict",operationId:f.c.operationId,actualRevision:0,actualOperationId:null}),true);
  assert.equal(await store.claim(f.m),null);
 }finally{
  store.close();
 }

 // Fresh memory: acceptRead canonical equality + rollback rejection + cache hit/miss
 const f2=await makeFixture();
 const store2=await openIncrementalLabStore(f2.scope);
 try{
  assert.equal(await store2.acceptRead(f2.m,f2.wirePkg.wire),true);
  assert.equal(await store2.acceptRead(f2.m,reorderKeys(f2.wirePkg.wire)),true);
  const tampered=structuredClone(f2.wirePkg.wire);
  tampered.header.operationId=randomUUID();
  await assert.rejects(store2.acceptRead(f2.m,tampered));
  const ref=f2.delta.header.refs[0];
  const bytes=f2.delta.newAssets[0].ciphertext;
  let reads=0;
  const cold=await store2.cached(f2.m,ref,async()=>{reads+=1;return bytes;});
  const warm=await store2.cached(f2.m,ref,async()=>{reads+=1;return bytes;});
  assert.equal(cold.hit,false);
  assert.equal(warm.hit,true);
  assert.equal(reads,1);
 }finally{
  store2.close();
 }
});

test("QA-01.5A drainIncrementalLab: aborted, synced, conflict, invalid receipt, and lost lease stale",async()=>{
 const f=await makeFixture();
 const store=await openIncrementalLabStore(f.scope);
 try{
  const preAborted=new AbortController();
  preAborted.abort();
  assert.deepEqual(
   await drainIncrementalLab({store,memoryId:f.m,remote:{publish:async()=>{throw new Error("no");}},authorize:async()=>f.scope,signal:preAborted.signal}),
   {state:"idle"},
  );
  // No pending job -> idle
  assert.deepEqual(
   await drainIncrementalLab({store,memoryId:f.m,remote:{publish:async()=>{throw new Error("no");}},authorize:async()=>f.scope}),
   {state:"idle"},
  );

  await store.prepare(f.m,f.wirePkg.wire,f.wirePkg.chunk);
  // Invalid remote receipt shape -> error (job retained)
  const bad=await drainIncrementalLab({
   store,memoryId:f.m,authorize:async()=>f.scope,
   remote:{publish:async()=>({state:"unknown"})},
  });
  assert.equal(bad.state,"error");
  assert.equal((await store.status(f.m)).pending.state,"error");

  // Lost lease during publish -> stale
  const realRenew=store.renew.bind(store);
  let renewCalls=0;
  const flakyStore={...store,renew:async(m,tok)=>{renewCalls+=1;return renewCalls<=2?realRenew(m,tok):false;}};
  const stale=await drainIncrementalLab({
   store:flakyStore,memoryId:f.m,authorize:async()=>f.scope,
   remote:{publish:async(w,read,{assertLease})=>{await read(w.uploads[0].chunks[0].path);await assertLease();return {state:"synced",operationId:f.c.operationId,revision:1,replayed:false};}},
  });
  assert.equal(stale.state,"stale");

  // Force lease expiry so job can be reclaimed and synced
  const realNow=Date.now;
  Date.now=()=>realNow()+60000;
  let synced;
  try{
   synced=await drainIncrementalLab({
    store,memoryId:f.m,authorize:async()=>f.scope,
    remote:{publish:async(w,read)=>{
     const b=w.uploads[0].chunks[0];
     assert.equal((await read(b.path)).length,b.size);
     return {state:"synced",operationId:f.c.operationId,revision:1,replayed:false};
    }},
   });
  }finally{
   Date.now=realNow;
  }
  assert.equal(synced.state,"synced");
  assert.equal((await store.status(f.m)).pending,null);

  // Conflict outcome on rev 2 with valid actualRevision/actualOperationId
  const rev2Op=randomUUID();
  const d2=await prepareIncremental(f.key,{...f.c,operationId:rev2Op,revision:2},{...f.record,title:"Rev 2"},{expected:{...f.c,keyId:f.key.keyId},header:f.delta.header});
  const w2=await makeIncrementalWire(d2,f.delta.header,{revision:1,operationId:f.c.operationId});
  await store.prepare(f.m,w2.wire,w2.chunk);
  const conflict=await drainIncrementalLab({
   store,memoryId:f.m,authorize:async()=>f.scope,
   remote:{publish:async()=>({state:"conflict",operationId:rev2Op,actualRevision:1,actualOperationId:f.c.operationId})},
  });
  assert.equal(conflict.state,"conflict");
  assert.equal((await store.status(f.m)).pending.state,"conflict");
 }finally{
  store.close();
 }
});

test("QA-01.5A runIncrementalLab: full lifecycle create, retry, read, edit, photo, conflict, status and guards",async()=>{
 const key=await unlockRecoveryCode(await generateRecoveryCode());
 const archiveId=randomUUID();
 const owner={archiveId,userId:randomUUID(),keyId:key.keyId,role:"owner"};
 const editor={archiveId,userId:randomUUID(),keyId:key.keyId,role:"editor"};
 const transport=createIncrementalTransport();
 const wires=new Map();
 let dropFirst=true;
 const phases=[];
 const metrics={measure:async(phase,fn)=>{phases.push(phase);return fn();}};

 const remote={
  async publish(w,read){
   const h=validateIncrementalWire(w);
   const newAssets=[];
   for(const u of w.uploads){
    const ref=h.refs.find(r=>r.id===u.id);
    const ciphertext=new Uint8Array(ref.size);
    let offset=0;
    for(const c of u.chunks){
     const b=await read(c.path);
     ciphertext.set(b,offset);
     offset+=b.length;
    }
    newAssets.push({id:u.id,ciphertext});
   }
   const r=await transport.publish({header:h,newAssets},w.base);
   if(r.state==="synced"){wires.set(h.operationId,w);}
   if(dropFirst){dropFirst=false;throw new Error("simulated network drop");}
   return r;
  },
  async manifest(m,op=null){
   const head=transport.latest(archiveId,m);
   const orig=op===null?wires.get(head?.operationId):wires.get(op);
   if(!orig){return null;}
   const wire=reorderKeys(orig);
   const header=validateIncrementalWire(wire);
   return {wire,header,expected:{archiveId,memoryId:m,operationId:header.operationId,revision:header.revision,keyId:key.keyId}};
  },
  readAsset:(exp,ref)=>transport.readAsset(exp,ref),
 };

 const run=(scope,action,extra={})=>runIncrementalLab({scope,key,authorize:async()=>scope,remote,action,size:"small",...extra});
 assert.ok(INC_LAB_MEMORIES.small);
 await assert.rejects(run(owner,"invalid"));
 await assert.rejects(run(editor,"create"));
 assert.deepEqual(await run(owner,"status"),{state:"status",revision:0,pending:null});
 assert.deepEqual(await run(owner,"read"),{state:"empty",revision:0});
 assert.deepEqual(await run(owner,"edit"),{state:"read-first",revision:0});
 assert.deepEqual(await run(owner,"retry"),{state:"idle",revision:0});

 const first=await run(owner,"create",{metrics});
 assert.equal(first.state,"error");
 assert.equal(first.pending,"error");
 assert.equal((await run(owner,"read")).state,"pending-exists");
 assert.equal((await run(owner,"edit")).state,"pending-exists");

 const retried=await run(owner,"retry");
 assert.equal(retried.state,"synced");
 assert.equal(retried.replayed,true);

 // Already remote when another owner-role scope has no local wire
 const secondOwner={...owner,userId:randomUUID()};
 assert.equal((await run(secondOwner,"create")).state,"already-remote");

 const readOwner=await run(owner,"read");
 assert.equal(readOwner.state,"applied");
 const readEditor=await run(editor,"read");
 assert.equal(readEditor.hits,0);
 const warmEditor=await run(editor,"read");
 assert.equal(warmEditor.hits,2);
 assert.equal(warmEditor.downloadBytes,0);

 const edited=await run(editor,"edit",{metrics});
 assert.equal(edited.state,"synced");
 assert.equal(edited.newBytes,0);

 const ownerUpdated=await run(owner,"read");
 assert.equal(ownerUpdated.revision,2);
 const photo=await run(owner,"photo");
 assert.equal(photo.state,"synced");
 assert.equal(photo.newAssets,1);

 const conflict=await run(editor,"edit");
 assert.equal(conflict.state,"conflict");
 assert.equal((await run(editor,"retry")).state,"conflict");
 assert.ok(phases.includes("sample")&&phases.includes("prepare")&&phases.includes("wire")&&phases.includes("apply"));
});
