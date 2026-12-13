import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {validateSyncSignalPayload,createRealtimeSignalSubscriber} from "../app/sync-realtime-signal.mjs";

function makeFakeClient({throwOnRemove=false}={}){
 const channels=[];
 const removed=[];
 return {
  channels,
  removed,
  channel(name){
   let handler=null;
   let statusCb=null;
   const ch={
    name,
    subscriptions:[],
    on(type,filter,cb){
     ch.subscriptions.push({type,filter});
     handler=cb;
     return ch;
    },
    subscribe(cb){
     statusCb=cb;
     return ch;
    },
    emitPayload(payload){handler?.(payload);},
    emitStatus(status){statusCb?.(status);},
   };
   channels.push(ch);
   return ch;
  },
  async removeChannel(ch){
   removed.push(ch);
   if(throwOnRemove){throw new Error("socket closed");}
  },
 };
}

test("CLOUD-03 (Fase 1 · PR 2): validateSyncSignalPayload valida señales opacas y rechaza entradas inválidas",()=>{
 const archiveId=randomUUID(),memoryId=randomUUID(),operationId=randomUUID();
 assert.deepEqual(
  validateSyncSignalPayload({new:{archive_id:archiveId,memory_id:memoryId,operation_id:operationId,revision:"3",updated_at:"2026-12-10T18:00:00Z"}},archiveId),
  {archiveId,memoryId,operationId,revision:3,updatedAt:"2026-12-10T18:00:00Z"},
 );
 assert.deepEqual(
  validateSyncSignalPayload({new:{archive_id:archiveId,memory_id:memoryId,operation_id:operationId,revision:1}},archiveId),
  {archiveId,memoryId,operationId,revision:1,updatedAt:null},
 );
 for(const bad of [
  null,
  {},
  {new:null},
  {new:[]},
  {new:{archive_id:randomUUID(),memory_id:memoryId,operation_id:operationId,revision:1}},
  {new:{archive_id:archiveId,memory_id:"bad",operation_id:operationId,revision:1}},
  {new:{archive_id:archiveId,memory_id:memoryId,operation_id:"bad",revision:1}},
  {new:{archive_id:archiveId,memory_id:memoryId,operation_id:operationId,revision:0}},
  {new:{archive_id:archiveId,memory_id:memoryId,operation_id:operationId,revision:1.5}},
 ]){
  assert.equal(validateSyncSignalPayload(bad,archiveId),null);
 }
 assert.equal(validateSyncSignalPayload({new:{archive_id:archiveId,memory_id:memoryId,operation_id:operationId,revision:1}},"not-a-uuid"),null);
});

test("CLOUD-03 (Fase 1 · PR 2): createRealtimeSignalSubscriber coalescing, ciclo de estados y autorización",async()=>{
 const archiveId=randomUUID(),m1=randomUUID(),m2=randomUUID();
 const op1=randomUUID(),op2=randomUUID(),op3=randomUUID(),op4=randomUUID();
 const client=makeFakeClient();
 const statuses=[],batches=[];
 let authorized=true;
 const sub=createRealtimeSignalSubscriber({
  client,
  archiveId,
  coalesceMs:25,
  isAuthorized:()=>authorized,
  onStatusChange:s=>statuses.push(s),
  onSignal:batch=>batches.push(batch),
 });
 assert.equal(sub.status(),"idle");
 sub.start();
 sub.start(); // idempotente
 assert.equal(client.channels.length,1);
 const ch=client.channels[0];
 assert.equal(ch.name,`archivito-signals:${archiveId}`);
 assert.deepEqual(ch.subscriptions[0],{
  type:"postgres_changes",
  filter:{event:"*",schema:"public",table:"archive_sync_signals",filter:`archive_id=eq.${archiveId}`},
 });

 ch.emitStatus("SUBSCRIBED");
 ch.emitStatus("SUBSCRIBED"); // sin transición duplicada
 ch.emitStatus("UNKNOWN_STATE");
 ch.emitStatus("CHANNEL_ERROR");
 ch.emitStatus("TIMED_OUT");
 ch.emitStatus("SUBSCRIBED");
 assert.deepEqual(statuses,["subscribing","subscribed","degraded","subscribed"]);

 // Ráfaga coalescida: m1 rev 1 -> rev 3 -> rev 2 (mantiene rev 3) + m2 rev 1 + payload malformado/otro archivo ignorados.
 ch.emitPayload({new:{archive_id:archiveId,memory_id:m1,operation_id:op1,revision:1}});
 ch.emitPayload({new:{archive_id:archiveId,memory_id:m1,operation_id:op3,revision:3}});
 ch.emitPayload({new:{archive_id:archiveId,memory_id:m1,operation_id:op2,revision:2}});
 ch.emitPayload({new:{archive_id:archiveId,memory_id:m2,operation_id:op4,revision:1}});
 ch.emitPayload({new:{archive_id:randomUUID(),memory_id:m1,operation_id:op1,revision:9}});
 ch.emitPayload({new:null});
 await new Promise(r=>setTimeout(r,60));
 assert.equal(batches.length,1);
 assert.deepEqual(batches[0],[
  {archiveId,memoryId:m1,operationId:op3,revision:3,updatedAt:null},
  {archiveId,memoryId:m2,operationId:op4,revision:1,updatedAt:null},
 ]);

 // Revocación antes del flush descarta señales pendientes; revocación previa ignora eventos entrantes.
 ch.emitPayload({new:{archive_id:archiveId,memory_id:m1,operation_id:op3,revision:4}});
 authorized=false;
 ch.emitPayload({new:{archive_id:archiveId,memory_id:m2,operation_id:op4,revision:2}});
 await new Promise(r=>setTimeout(r,60));
 assert.equal(batches.length,1);

 // Stop cancela timer pendiente, limpia canal e ignora eventos tardíos del canal viejo.
 authorized=true;
 ch.emitPayload({new:{archive_id:archiveId,memory_id:m1,operation_id:op3,revision:5}});
 await sub.stop();
 assert.equal(sub.status(),"stopped");
 assert.equal(client.removed.length,1);
 ch.emitStatus("SUBSCRIBED");
 ch.emitPayload({new:{archive_id:archiveId,memory_id:m1,operation_id:op3,revision:6}});
 assert.equal(sub.status(),"stopped");
 assert.equal(batches.length,1);
});

test("CLOUD-03 (Fase 1 · PR 2): modo inmediato coalesceMs=0, errores tolerados y validaciones fail-closed",async()=>{
 const archiveId=randomUUID(),m1=randomUUID(),op1=randomUUID();
 assert.throws(()=>createRealtimeSignalSubscriber());
 assert.throws(()=>createRealtimeSignalSubscriber({client:{},archiveId,onSignal:()=>{}}));
 assert.throws(()=>createRealtimeSignalSubscriber({client:makeFakeClient(),archiveId:"bad",onSignal:()=>{}}));
 assert.throws(()=>createRealtimeSignalSubscriber({client:makeFakeClient(),archiveId,onSignal:null}));
 assert.throws(()=>createRealtimeSignalSubscriber({client:makeFakeClient(),archiveId,onSignal:()=>{},coalesceMs:-1}));
 assert.throws(()=>createRealtimeSignalSubscriber({client:makeFakeClient(),archiveId,onSignal:()=>{},coalesceMs:10001}));

 const client=makeFakeClient({throwOnRemove:true});
 const sub=createRealtimeSignalSubscriber({
  client,
  archiveId,
  coalesceMs:0,
  onStatusChange:()=>{throw new Error("ui error");},
  onSignal:()=>{throw new Error("handler error");},
 });
 sub.start();
 const ch=client.channels[0];
 ch.emitStatus("SUBSCRIBED");
 assert.equal(sub.status(),"subscribed");
 ch.emitPayload({new:{archive_id:archiveId,memory_id:m1,operation_id:op1,revision:1}});
 assert.equal(sub.status(),"degraded");
 ch.emitStatus("CLOSED");
 assert.equal(sub.status(),"stopped");
 await sub.stop();
 assert.equal(client.removed.length,1);
 // Segundo stop sin canal activo es seguro.
 await sub.stop();
 assert.equal(client.removed.length,1);
});

test("CLOUD-05: createRealtimeSignalSubscriber sincroniza JWT activo en client.realtime.setAuth y tolera errores",async()=>{
 const archiveId=randomUUID();
 const setTokens=[];
 const client={
  ...makeFakeClient(),
  auth:{async getSession(){return {data:{session:{access_token:"jwt-live-token"}},error:null};}},
  realtime:{async setAuth(tok){setTokens.push(tok);}},
 };
 const sub=createRealtimeSignalSubscriber({client,archiveId,onSignal:()=>{}});
 sub.start();
 await new Promise(r=>setTimeout(r,20));
 assert.deepEqual(setTokens,["jwt-live-token"]);
 await sub.stop();

 const failingClient={
  ...makeFakeClient(),
  auth:{async getSession(){throw new Error("no session");}},
  realtime:{async setAuth(){}},
 };
 const subErr=createRealtimeSignalSubscriber({client:failingClient,archiveId,onSignal:()=>{}});
 subErr.start();
 await new Promise(r=>setTimeout(r,20));
 await subErr.stop();
});
