// oxlint-disable effecttsgo/node-builtin-import -- ONNX needs a native file path and the packaged server runs the tokenizer in an inline Node worker.
import * as NodeWorkerThreads from "node:worker_threads";
import * as NodePath from "node:path";
import type { CompanionNote } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

// Keep model loading, tokenization and pooling off the orchestration thread. Only the two pinned assets leave this process as requests.
const workerSource = String.raw`
const {parentPort,workerData}=require('node:worker_threads');
const load=require('node:module').createRequire(workerData.url);
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const revision='2c4055b12046f11709e9df2c122e59ffbdc2f900';
async function asset(name,digest){
 const path=join(workerData.directory,name.split('/').pop());
 const valid=data=>createHash('sha256').update(data).digest('hex')===digest;
 const cached=await fs.readFile(path).catch(()=>null);
 if(cached&&valid(cached))return cached;
 const response=await fetch('https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/resolve/'+revision+'/'+name,{signal:AbortSignal.timeout(180000)});
 if(!response.ok)throw Error('Model download failed');
 const data=new Uint8Array(await response.arrayBuffer());
 if(!valid(data))throw Error('Unexpected model file');
 const temp=path+'.'+randomUUID();
 await fs.writeFile(temp,data);
 await fs.rename(temp,path);
 return data;
}
async function start(){
 await fs.mkdir(workerData.directory,{recursive:true});
 const {Tokenizer}=load('@huggingface/tokenizers');
 const ort=load('onnxruntime-node');
 const tokenizer= new Tokenizer(JSON.parse(new TextDecoder().decode(await asset('tokenizer.json','b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441'))),{});
 const model=await asset('onnx/model_uint8.onnx','1f42405ae914f29d805ecc81b1917d93e4dc06eaa5b326f937500373efe3703f');
 const session=await ort.InferenceSession.create(model,{intraOpNumThreads:1,interOpNumThreads:1});
 async function embed(text){
   const ids=tokenizer.encode(text.slice(0,1000)).ids.slice(0,128);
   const inputs={};
   for(const name of session.inputNames){
     const values=name==='input_ids'?ids:ids.map(()=>name==='attention_mask'?1:0);
     inputs[name]=new ort.Tensor('int64',BigInt64Array.from(values,BigInt),[1,ids.length]);
   }
   const output=await session.run(inputs);
   const hidden=output[session.outputNames[0]];
   const pooled=new Float32Array(hidden.dims.at(-1));
   for(let i=0;i<hidden.data.length;i++) pooled[i%pooled.length]+=hidden.data[i];
   const length=Math.hypot(...pooled)||1;
   return pooled.map(value=>value/length);
 }
 let entries=new Map();
 parentPort.on('message',async ({notes,id,query})=>{
  if(notes){
   const next=new Map();
   for(const {id,text} of notes){
    const old=entries.get(id);
    next.set(id,old?.text===text?old:{text});
   }
   entries=next;
   for(const entry of next.values()){
    if(next!==entries)return;
    if(!entry.vector)entry.vector=await embed(entry.text);
   }
   return;
  }
  const vector=await embed(query);
  const scores=[];
  for(const [key,entry] of entries){
    if(entry.vector)scores.push([key,vector.reduce((sum,n,i)=>sum+n*entry.vector[i],0)]);
  }
  parentPort.postMessage({id,scores});
 });
 parentPort.postMessage({ready:true});
}
start().catch(()=>process.exit(1));
`;

export function semanticIndex(baseDir: string) {
  let worker: NodeWorkerThreads.Worker | undefined;
  let ready = false;
  let retryAt = 0;
  let sequence = 0;
  let last: readonly CompanionNote[] | undefined;
  const requests = new Map<number, (scores: Map<string, number>) => void>();
  function replace(notes: readonly CompanionNote[], now: number) {
    if (!worker && (notes.length === 0 || now < retryAt)) return;
    if (!worker) {
      const current = new NodeWorkerThreads.Worker(workerSource, {
        eval: true,
        workerData: {
          url: import.meta.url,
          directory: NodePath.join(baseDir, "caches", "companion-minilm"),
        },
      });
      worker = current;
      current.unref();
      current.on(
        "message",
        (response: { ready: true } | { id: number; scores: Array<[string, number]> }) => {
          if (worker !== current) return;
          if ("ready" in response) ready = true;
          else requests.get(response.id)?.(new Map(response.scores));
        },
      );
      current.on("error", () => {
        ready = false;
      });
      current.once("exit", () => {
        if (current !== worker) return;
        ready = false;
        worker = undefined;
        last = undefined;
        retryAt = now + 30 * 60_000;
        for (const finish of requests.values()) finish(new Map());
        requests.clear();
      });
    }
    if (last === notes) return;
    last = notes;
    worker.postMessage(
      {
        notes: notes.filter((note) => !note.archived).map(({ id, text }) => ({ id, text })),
      },
      [],
    );
  }
  const search = Effect.fn("Companion.search")(function* (
    notes: readonly CompanionNote[],
    query: string,
    now: number,
  ) {
    yield* Effect.try({
      try: () => replace(notes, now),
      catch: () => "unavailable" as const,
    });
    if (!ready || !worker) return new Map<string, number>();
    const id = ++sequence;
    return yield* Effect.callback<Map<string, number>>((resume) => {
      requests.set(id, (scores) => resume(Effect.succeed(scores)));
      worker?.postMessage({ query, id }, []);
      return Effect.sync(() => {
        requests.delete(id);
      });
    }).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          requests.delete(id);
        }),
      ),
      Effect.timeout("120 millis"),
    );
  });
  return {
    search,
    clear: () => {
      const old = worker;
      worker = undefined;
      last = undefined;
      ready = false;
      void old?.terminate();
    },
  };
}
