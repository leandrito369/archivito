// CLOUD-03.4A: offline codec for the v3 library. Never accepted by the fixture backend.
// Pure conversion; no IndexedDB, network, or mutation of the source record.
import {seal,open,sealMetadata,openMetadata,sha256Hex} from "./shared-crypto.mjs";
const FORMAT="archivito-sync-record-v3", MANIFEST="archivito-sync-record-manifest-v3";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX=/^[0-9a-f]{64}$/;
const MAX_ASSET=35*1024*1024, MAX_TOTAL=128*1024*1024, MAX_META=256*1024;
const fields=["id","kind","title","date","from","to","note","tags","favorite","createdAt","updatedAt"];
const fieldsWithDeletedAt=[...fields,"deletedAt"];
const sides=["front","back","frontDerived","backDerived"];
const PAGE_KEYS=["id","caption","frontCrop","backCrop",...sides];
const OPTIONAL_PAGE_KEYS=["frontTranscript","backTranscript"];
const DESCRIPTOR_KEYS=["id","mime","size","sha256"];
const types=new Set(["image/jpeg","image/png","image/webp","image/gif"]);
const kinds=new Set(["letter","postcard","envelope","photo","other"]);
const authorRoles=new Set(["owner","editor"]);
const commentRoles=new Set(["owner","editor","local"]);
const physicalConditions=new Set(["excellent","good","worn","fragile"]);
const datePrecisions=new Set(["exact","month","year","approx"]);
const MAX_COMMENTS=100, MAX_COMMENT_TEXT=600, MAX_TRANSCRIPT_LEN=12000;
const MAX_COLLECTIONS=10, MAX_COLLECTION_LEN=60, MAX_PLACE_LEN=120, MAX_DATE_APPROX_LEN=60, MAX_ENVELOPE_ORDER=99;
const OPTIONAL_META_KEYS=[
 "purgedAt","authorRole","authorUserId","comments",
 "collections","place","condition","datePrecision","dateApprox","envelopeId","envelopeOrder"
];
const COMMENT_REQUIRED=["id","authorRole","text","createdAt"];
const COMMENT_ALLOWED=new Set([...COMMENT_REQUIRED,"authorUserId","updatedAt","deletedAt"]);
const encoder=new TextEncoder();
const fail=()=>{throw new Error("Recuerdo v3 no compatible con el contrato cifrado; no se modificó el original.");};
const uuid=x=>typeof x==="string"&&UUID.test(x);
const str=(x,n)=>typeof x==="string"&&x.length<=n;
const nonEmptyStr=(x,n)=>str(x,n)&&x.trim().length>=1;
const exact=(x,k)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
const ctx=(c,objectId,kind)=>({archiveId:c.archiveId,objectId,kind,revision:c.revision});
function context(c){
 if(!c||!uuid(c.archiveId)||!uuid(c.memoryId)||!uuid(c.operationId)||!Number.isSafeInteger(c.revision)||c.revision<1)fail();
 return {archiveId:c.archiveId,memoryId:c.memoryId,operationId:c.operationId,revision:c.revision};
}
export function isValidIsoTimestamp(value){
 return typeof value==="string"&&value.length>=10&&value.length<=40&&Number.isFinite(Date.parse(value));
}
export function isValidDeletedAt(value){
 return value===null||isValidIsoTimestamp(value);
}
// CLOUD-05: lápida de borrado definitivo. Solo se serializa cuando existe (los recuerdos
// sin borrado conservan exactamente el mismo contrato que antes).
export function isValidPurgedAt(value){
 return isValidIsoTimestamp(value);
}
export function isValidAuthorRole(value){
 return authorRoles.has(value);
}
export function isValidAuthorUserId(value){
 return uuid(value);
}
export function isValidCollectionsList(list){
 if(!Array.isArray(list)||list.length<1||list.length>MAX_COLLECTIONS){return false;}
 const seen=new Set();
 for(const item of list){
  if(!nonEmptyStr(item,MAX_COLLECTION_LEN)){return false;}
  const key=item.trim().toLocaleLowerCase("es");
  if(seen.has(key)){return false;}
  seen.add(key);
 }
 return true;
}
export function isValidCondition(value){
 return physicalConditions.has(value);
}
export function isValidDatePrecision(value){
 return datePrecisions.has(value);
}
export function isValidEnvelopeId(value,record){
 return nonEmptyStr(value,200)&&record?.kind!=="envelope"&&value!==record?.id;
}
export function isValidEnvelopeOrder(value,hasEnvelopeId){
 return Boolean(hasEnvelopeId)&&Number.isSafeInteger(value)&&value>=1&&value<=MAX_ENVELOPE_ORDER;
}
export function isValidTranscript(value){
 return typeof value==="string"&&value.length<=MAX_TRANSCRIPT_LEN&&value.trim().length>=1;
}
function hasOnlyAllowedCommentKeys(comment){
 if(!comment||typeof comment!=="object"||Array.isArray(comment)){return false;}
 const keys=Object.keys(comment);
 return COMMENT_REQUIRED.every(k=>Object.hasOwn(comment,k))&&keys.every(k=>COMMENT_ALLOWED.has(k));
}
export function isValidComment(comment){
 if(!hasOnlyAllowedCommentKeys(comment)){return false;}
 if(!uuid(comment.id)||!commentRoles.has(comment.authorRole)||!isValidIsoTimestamp(comment.createdAt)){return false;}
 if(comment.authorUserId!=null&&!uuid(comment.authorUserId)){return false;}
 if(comment.updatedAt!=null&&!isValidIsoTimestamp(comment.updatedAt)){return false;}
 if(comment.deletedAt!=null&&!isValidIsoTimestamp(comment.deletedAt)){return false;}
 if(typeof comment.text!=="string"||comment.text.length>MAX_COMMENT_TEXT){return false;}
 return comment.deletedAt!=null?true:comment.text.trim().length>=1;
}
export function isValidCommentsList(comments){
 if(!Array.isArray(comments)||comments.length>MAX_COMMENTS){return false;}
 const seen=new Set();
 for(const item of comments){
  if(!isValidComment(item)||seen.has(item.id)){return false;}
  seen.add(item.id);
 }
 return true;
}
function pickCommentEntry(comment){
 if(!comment||typeof comment!=="object"||Array.isArray(comment)){return comment;}
 const entry={id:comment.id,authorRole:comment.authorRole,text:comment.text,createdAt:comment.createdAt};
 if(comment.authorUserId!=null){entry.authorUserId=comment.authorUserId;}
 if(comment.updatedAt!=null){entry.updatedAt=comment.updatedAt;}
 if(comment.deletedAt!=null){entry.deletedAt=comment.deletedAt;}
 return entry;
}
function applyOptionalComments(base,comments){
 if(comments==null){return;}
 if(!Array.isArray(comments)){base.comments=comments;return;}
 if(comments.length>0){base.comments=comments.map(pickCommentEntry);}
}
function applyOptionalOrganization(base,r){
 if(r.collections!=null){
  if(!Array.isArray(r.collections)||r.collections.length>0){base.collections=r.collections;}
 }
 if(r.place!=null&&r.place!==""){base.place=r.place;}
 if(r.condition!=null&&r.condition!==""){base.condition=r.condition;}
 if(r.datePrecision!=null&&r.datePrecision!==""&&r.datePrecision!=="exact"){base.datePrecision=r.datePrecision;}
 if(r.dateApprox!=null&&r.dateApprox!==""){base.dateApprox=r.dateApprox;}
 if(r.envelopeId!=null&&r.envelopeId!==""){base.envelopeId=r.envelopeId;}
 if(r.envelopeOrder!=null){base.envelopeOrder=r.envelopeOrder;}
}
export function pickRecordMetadata(r){
 const base=Object.fromEntries(fields.map(k=>[k,r?.[k]]));
 if(r!==null&&typeof r==="object"){
  if(r.deletedAt!==undefined){base.deletedAt=r.deletedAt;}
  for(const key of ["purgedAt","authorRole","authorUserId"]){
   if(r[key]!=null){base[key]=r[key];}
  }
  applyOptionalComments(base,r.comments);
  applyOptionalOrganization(base,r);
 }
 return validateRecordMetadata(base);
}
function allowedMetadataKeys(m){
 const isObject=Boolean(m)&&typeof m==="object"&&!Array.isArray(m);
 const keys=isObject&&Object.hasOwn(m,"deletedAt")?[...fieldsWithDeletedAt]:[...fields];
 if(isObject){
  for(const optionalKey of OPTIONAL_META_KEYS){
   if(Object.hasOwn(m,optionalKey)){keys.push(optionalKey);}
  }
 }
 return keys;
}
function hasInvalidOrganizationMetadata(m,keySet){
 if(keySet.has("collections")&&!isValidCollectionsList(m.collections)){return true;}
 if(keySet.has("place")&&!nonEmptyStr(m.place,MAX_PLACE_LEN)){return true;}
 if(keySet.has("condition")&&!isValidCondition(m.condition)){return true;}
 if(keySet.has("datePrecision")&&!isValidDatePrecision(m.datePrecision)){return true;}
 if(keySet.has("dateApprox")&&!nonEmptyStr(m.dateApprox,MAX_DATE_APPROX_LEN)){return true;}
 if(keySet.has("envelopeId")&&!isValidEnvelopeId(m.envelopeId,m)){return true;}
 return keySet.has("envelopeOrder")&&!isValidEnvelopeOrder(m.envelopeOrder,keySet.has("envelopeId"));
}
function hasInvalidOptionalMetadata(m,allowedKeys){
 const keySet=new Set(allowedKeys);
 if(keySet.has("deletedAt")&&!isValidDeletedAt(m.deletedAt)){return true;}
 if(keySet.has("purgedAt")&&!isValidPurgedAt(m.purgedAt)){return true;}
 if(keySet.has("authorRole")&&!isValidAuthorRole(m.authorRole)){return true;}
 if(keySet.has("authorUserId")&&!isValidAuthorUserId(m.authorUserId)){return true;}
 if(keySet.has("comments")&&!isValidCommentsList(m.comments)){return true;}
 return hasInvalidOrganizationMetadata(m,keySet);
}
export function validateRecordMetadata(m){
 const allowedKeys=allowedMetadataKeys(m);
 if(hasInvalidOptionalMetadata(m,allowedKeys)||!exact(m,allowedKeys)||!str(m.id,200)||!m.id||!kinds.has(m.kind)||!str(m.title,120)||!m.title||
 !str(m.date,10)||!str(m.from,100)||!str(m.to,100)||!str(m.note,4000)||
 !Array.isArray(m.tags)||m.tags.length>15||!m.tags.every(x=>str(x,60))||
 typeof m.favorite!=="boolean"||!str(m.createdAt,80)||!m.createdAt||!str(m.updatedAt,80)||!m.updatedAt)fail();
 return m;
}
// Crop is a bounded JSON value; preserve geometry and algorithm metadata without coercion.
// Reject non-JSON data, dangerous keys, excessive depth and non-finite numbers.
export function validateRecordCrop(value,depth=0){
 if(depth>8)fail();
 if(value===null||typeof value==="boolean"||str(value,2048)||typeof value==="number"&&Number.isFinite(value))return value;
 if(Array.isArray(value)&&value.length<=64)return value.map(x=>validateRecordCrop(x,depth+1));
 if(value&&Object.getPrototypeOf(value)===Object.prototype&&Object.keys(value).length<=64){
  const entries=Object.entries(value).map(([k,v])=>{
   if(!str(k,80)||["__proto__","constructor","prototype"].includes(k)){fail();}
   return [k,validateRecordCrop(v,depth+1)];
  });
  return Object.fromEntries(entries);
 }
 fail();
}
function envelope(e,c,kind,id,keyId,max){
 if(!exact(e,["version","archiveId","objectId","kind","revision","keyId","nonce","ciphertext"])||
 e.version!==1||e.archiveId!==c.archiveId||e.objectId!==id||e.kind!==kind||e.revision!==c.revision||e.keyId!==keyId||
 !(e.nonce instanceof Uint8Array)||e.nonce.length!==12||!(e.ciphertext instanceof Uint8Array)||e.ciphertext.length<16||e.ciphertext.length>max+16)fail();
}
export function validateV3Package(p){
 if(!exact(p,["format","archiveId","memoryId","operationId","revision","keyId","metadata","assets"])||p.format!==FORMAT||typeof p.keyId!=="string"||!HEX.test(p.keyId))fail();
 const c=context(p);
 envelope(p.metadata,c,"metadata",c.memoryId,p.keyId,MAX_META);
 if(!Array.isArray(p.assets)||p.assets.length<1||p.assets.length>100)fail();
 const ids=new Set([c.memoryId]);let total=0;
 for(const e of p.assets){
  if(!e||!uuid(e.objectId)||ids.has(e.objectId)||e.ciphertext?.length<17)fail();
  ids.add(e.objectId);envelope(e,c,"asset",e.objectId,p.keyId,MAX_ASSET);
  total+=e.ciphertext.length-16;if(total>MAX_TOTAL)fail();
 }
 return p;
}
function allowedPageKeys(page){
 const keys=[...PAGE_KEYS];
 if(page&&typeof page==="object"&&!Array.isArray(page)){
  for(const key of OPTIONAL_PAGE_KEYS){
   if(Object.hasOwn(page,key)){keys.push(key);}
  }
 }
 return keys;
}
function applyEncodePageTranscripts(source,target){
 for(const key of OPTIONAL_PAGE_KEYS){
  const raw=source[key];
  if(raw===undefined||raw===null||raw===""){continue;}
  if(!isValidTranscript(raw)){fail();}
  target[key]=raw;
 }
}
function validateEncodePage(p,pageIds){
 const invalid=!p||!str(p.id,120)||!p.id||pageIds.has(p.id)||!str(p.caption??"",200)||!p.front;
 if(invalid)fail();
 pageIds.add(p.id);
 const badRelation=(p.frontCrop!=null&&!p.frontDerived)||(p.backCrop!=null&&!p.backDerived)||(p.backDerived&&!p.back);
 if(badRelation)fail();
 const encoded={
  id:p.id,caption:p.caption??"",
  frontCrop:validateRecordCrop(p.frontCrop??null),backCrop:validateRecordCrop(p.backCrop??null),
  front:null,back:null,frontDerived:null,backDerived:null
 };
 applyEncodePageTranscripts(p,encoded);
 return encoded;
}
function collectPageSides(p,page,state){
 for(const side of sides){
  const b=p[side];
  if(b==null)continue;
  if(!(b instanceof Blob)||!types.has(b.type)||b.size<1||b.size>MAX_ASSET)fail();
  state.total+=b.size;
  if(state.total>MAX_TOTAL)fail();
  const id=crypto.randomUUID();
  if(state.ids.has(id))fail();
  state.ids.add(id);
  const descriptor={id,mime:b.type,size:b.size};
  page[side]=descriptor;
  state.pending.push({b,descriptor});
 }
}
async function sealPendingAsset(key,c,b,d){
 const bytes=new Uint8Array(await b.arrayBuffer());
 const [sha256,sealed]=await Promise.all([sha256Hex(bytes),seal(key,ctx(c,d.id,"asset"),bytes)]);
 d.sha256=sha256;
 return sealed;
}
export async function encodeV3Record(key,c,record){
 c=context(c);
 // Snapshot before awaits; Blobs are immutable and structuredClone preserves their bytes.
 const r=structuredClone(record);
 if(r?.schemaVersion!==3||!Array.isArray(r.pages)||r.pages.length<1||r.pages.length>25)fail();
 const m=pickRecordMetadata(r);
 const pageIds=new Set(),pages=[],assets=[];
 // Preflight every page and all byte limits before encryption.
 const state={ids:new Set([c.memoryId]),pending:[],total:0};
 for(const p of r.pages){
  const page=validateEncodePage(p,pageIds);
  collectPageSides(p,page,state);
  pages.push(page);
 }
 for(const {b,descriptor:d} of state.pending){
  assets.push(await sealPendingAsset(key,c,b,d));
 }
 const manifest={format:MANIFEST,operationId:c.operationId,record:m,pages};
 if(encoder.encode(JSON.stringify(manifest)).length>MAX_META)fail();
 const metadata=await sealMetadata(key,ctx(c,c.memoryId,"metadata"),manifest);
 return validateV3Package({format:FORMAT,...c,keyId:key.keyId,metadata,assets});
}
function validateDecodeManifest(m,c){
 const invalid=!exact(m,["format","operationId","record","pages"])||
  m.format!==MANIFEST||m.operationId!==c.operationId||
  !Array.isArray(m.pages)||m.pages.length<1||m.pages.length>25;
 if(invalid)fail();
}
function hasInvalidPageTranscripts(page){
 for(const key of OPTIONAL_PAGE_KEYS){
  if(Object.hasOwn(page,key)&&!isValidTranscript(page[key])){return true;}
 }
 return false;
}
function validateDecodedPage(page,pageIds){
 const invalid=!exact(page,allowedPageKeys(page))||hasInvalidPageTranscripts(page)||
  !str(page.id,120)||!page.id||pageIds.has(page.id)||
  !str(page.caption,200)||!page.front||
  (page.frontCrop!==null&&!page.frontDerived)||
  (page.backCrop!==null&&!page.backDerived)||
  (page.backDerived&&!page.back);
 if(invalid)fail();
 pageIds.add(page.id);
 return {
  id:page.id,caption:page.caption,
  frontCrop:validateRecordCrop(page.frontCrop),
  backCrop:validateRecordCrop(page.backCrop),
  frontTranscript:page.frontTranscript??"",
  backTranscript:page.backTranscript??""
 };
}
function validateAssetDescriptor(d,used,byId){
 const invalid=!exact(d,DESCRIPTOR_KEYS)||!uuid(d.id)||used.has(d.id)||
  !types.has(d.mime)||!Number.isSafeInteger(d.size)||d.size<1||d.size>MAX_ASSET||
  typeof d.sha256!=="string"||!HEX.test(d.sha256)||!byId.has(d.id);
 if(invalid)fail();
}
async function openAssetSide(key,c,d,used,byId){
 if(d===null)return null;
 validateAssetDescriptor(d,used,byId);
 used.add(d.id);
 const bytes=await open(key,ctx(c,d.id,"asset"),byId.get(d.id));
 if(bytes.length!==d.size||await sha256Hex(bytes)!==d.sha256)fail();
 return new Blob([bytes],{type:d.mime});
}
function assertValidThumb(thumb){
 if(!(thumb instanceof Blob)||thumb.size<1||!types.has(thumb.type))fail();
}
export async function decodeV3Record(key,expected,p,{makeThumb,validateImage}={}){
 // Snapshot prevents mutations between asynchronous integrity checks.
 p=structuredClone(p);validateV3Package(p);
 const c=context(expected);
 if(Object.keys(c).some(k=>c[k]!==p[k])||p.keyId!==key.keyId||typeof makeThumb!=="function"||typeof validateImage!=="function")fail();
 const m=await openMetadata(key,ctx(c,c.memoryId,"metadata"),p.metadata);
 validateDecodeManifest(m,c);
 const record=validateRecordMetadata(m.record),byId=new Map(p.assets.map(e=>[e.objectId,e])),used=new Set(),pageIds=new Set(),pages=[];
 for(const page of m.pages){
  const decoded=validateDecodedPage(page,pageIds);
  for(const side of sides){
   decoded[side]=await openAssetSide(key,c,page[side],used,byId);
  }
  pages.push(decoded);
 }
 if(used.size!==p.assets.length)fail();
 // All bytes authenticated before invoking local image validators and thumbnail generator.
 const allBlobs=pages.flatMap(page=>sides.map(side=>page[side]).filter(Boolean));
 for(const blob of allBlobs)await validateImage(blob);
 for(const page of pages){page.thumb=await makeThumb(page.frontDerived||page.front);assertValidThumb(page.thumb);}
 return {
  ...record,
  deletedAt:record.deletedAt??null,
  authorRole:record.authorRole??null,
  authorUserId:record.authorUserId??null,
  comments:record.comments??[],
  collections:record.collections??[],
  place:record.place??"",
  condition:record.condition??null,
  datePrecision:record.datePrecision??"exact",
  dateApprox:record.dateApprox??"",
  envelopeId:record.envelopeId??null,
  envelopeOrder:record.envelopeOrder??null,
  schemaVersion:3,
  pages,
  front:pages[0].front,
  back:pages[0].back,
  thumb:pages[0].thumb
 };
}
