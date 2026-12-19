import { existsSync, readFileSync, writeFileSync, renameSync, lstatSync } from "node:fs";
import { IPC, pack, unpack, moveFootprint } from "./ipc";
import { boardPath, fingerprint as snapshotFingerprint, type Snapshot } from "./service";
import { solve, type Point, type Constraint } from "./solver";

export type Anchor = { owner?: string; feature?: string; fixed?: [number, number] };
export type Link = { id: string; a: Anchor; b: Anchor; kind?: "distance"|"horizontal"|"vertical"|"perpendicular"; c?: Anchor; d?: Anchor };
const anchors=(l:Link):Anchor[]=>l.kind==="perpendicular"?[l.a,l.b,l.c!,l.d!]:[l.a,l.b];
const linkKind=(l:Link)=>l.kind||"distance";
function relationError(s:Snapshot,l:Link,d:any) {
 const [a,b,c,e]=anchors(l).map(p=>resolveAnchor(s,p));
 if(linkKind(l)==="horizontal")return Math.abs(b[1]-a[1]);
 if(linkKind(l)==="vertical")return Math.abs(b[0]-a[0]);
 if(linkKind(l)==="perpendicular"){
  const u=[b[0]-a[0],b[1]-a[1]],v=[e[0]-c[0],e[1]-c[1]],n=Math.hypot(...u),m=Math.hypot(...v);
  if(n<0.000001||m<0.000001)throw Error("Perpendicular lines must have nonzero length.");
  return Math.abs(u[0]*v[0]+u[1]*v[1])/Math.max(n,m);
 }
 return Math.abs(Math.hypot(b[0]-a[0],b[1]-a[1])-distanceValue(d));
}
export type State = { board: Snapshot; dims: any[] };
const xy = (p: any): [number, number] => [(p?.xNm || 0) / 1e6, (p?.yNm || 0) / 1e6];
const vector = (p: number[]) => ({ xNm: Math.round(p[0] * 1e6), yNm: Math.round(p[1] * 1e6) });
// KiCad Undo regenerates the BoardText UUID nested inside footprint Fields.
// FieldId/name identify these fields; their content and all anchor UUIDs remain guarded.
function fingerprint(s:Snapshot) {
  const raw=s.raw.map((r:any)=>{
    const data=structuredClone(r.data);
    const normalize=(field:any)=>{if(field?.text)delete field.text.id;};
    for(const parent of [data,data.definition])if(parent)for(const key of ["referenceField","valueField","datasheetField","descriptionField"])normalize(parent[key]);
    for(const item of data.definition?.items||[])if(item.type_url.endsWith(".Field")) {
      const field=unpack(item);normalize(field);Object.assign(item,pack("kiapi.board.types.Field",field));
    }
    return {...r,data,any:pack(r.any.type_url.split("/").pop(),data)};
  });
  return snapshotFingerprint({...s,raw});
}
export const stateKey = (s: State) => JSON.stringify([fingerprint(s.board), s.dims.slice().sort((a,b)=>a.id.value.localeCompare(b.id.value))]);
export function distanceValue(d: any): number {
  const text = d.overrideTextEnabled ? d.overrideText : "";
  if (!/^\s*(?:\d+(?:\.\d*)?|\.\d+)\s*(?:mm)?\s*$/i.test(text)) throw Error("Enter a positive distance in millimetres in Value; keep Override value checked.");
  const n = Number(text.trim().replace(/mm$/i, "").trim());
  if (!Number.isFinite(n) || n <= 0 || n > 2000) throw Error("Distance must be greater than zero and at most 2000 mm.");
  return n;
}
export function resolveAnchor(s: Snapshot, a: Anchor): [number, number] {
  if (!a.owner) {
    if (!a.fixed || !a.fixed.every(Number.isFinite)) throw Error("Invalid fixed anchor.");
    return a.fixed;
  }
  const fp = s.raw.find((r: any) => r.data.id.value === a.owner)?.data;
  if (!fp) throw Error("A constrained footprint is missing.");
  if (!a.feature) return xy(fp.position);
  const item = (fp.definition?.items || []).map(unpack).find((p: any) => p.id?.value === a.feature);
  if (!item) throw Error("A constrained pad is missing.");
  return xy(item.position);
}
export function captureAnchor(s: Snapshot, point: [number, number], allowFixed: boolean): Anchor {
  let best: Anchor | undefined, error = 0.05;
  for (const fp of s.raw) {
    const candidates = [{ a: { owner: fp.data.id.value } as Anchor, p: xy(fp.data.position) },
      ...(fp.data.definition?.items || []).filter((p: any) => p.type_url.endsWith(".Pad")).map((p: any) => {
        const pad = unpack(p); return { a: { owner: fp.data.id.value, feature: pad.id.value }, p: xy(pad.position) };
      })];
    for (const c of candidates) {
      const delta = Math.hypot(point[0]-c.p[0], point[1]-c.p[1]);
      if (delta < error) { error = delta; best = c.a; }
    }
  }
  if (best) return best;
  if (allowFixed) return { fixed: point };
  throw Error("The second point must snap to a footprint origin or pad centre.");
}
export function linkedMoveItems(s:State,links:Link[],selected:string[]) {
  const owners=new Set(selected),active=links.filter(l=>s.dims.some(d=>d.id.value===l.id));
  let added=true;
  while(added){added=false;for(const l of active)if(anchors(l).some(a=>a.owner&&owners.has(a.owner)))for(const a of anchors(l))if(a.owner&&!owners.has(a.owner)){owners.add(a.owner);added=true;}}
  const linked=active.filter(l=>anchors(l).some(a=>a.owner&&owners.has(a.owner)));
  for(const l of linked)for(const a of anchors(l)){
    resolveAnchor(s.board,a);
    if(!a.owner)throw Error("This connected set has a fixed anchor and cannot move as a group.");
  }
  for(const id of owners){const p=s.board.points.find(p=>p.id===id);if(!p)throw Error("Select footprints to move their connected set.");if(p.locked)throw Error("This connected set contains a locked footprint and cannot move as a group.");}
  return [...owners,...linked.map(l=>l.id)];
}
export function planDirect(s: State, links: Link[], movedOwners: string[] = []) {
  const points: Point[] = s.board.points.map(p => ({...p})), constraints: Constraint[] = [];
  for(const id of movedOwners) {
    const p=points.find(p=>p.id===id);
    if(!p)throw Error("A moved footprint is missing.");
    constraints.push({id:"move:"+id,kind:"fixed",items:[id],x:p.x,y:p.y});
  }
  const active = links.filter(l => s.dims.some(d => d.id.value === l.id));
  const nodes=new Map<string,string>();
  const anchorNode = (a: Anchor, id: string) => {
    const p = resolveAnchor(s.board, a);
    if (a.owner && !a.feature) return a.owner;
    const key=JSON.stringify([a.owner||null,a.feature||null,a.fixed||null]);
    if(nodes.has(key))return nodes.get(key)!;
    nodes.set(key,id);
    points.push({ id, ref: "anchor", x:p[0], y:p[1], locked: !a.owner });
    if (a.owner) {
      const owner = s.board.points.find(p => p.id === a.owner)!;
      constraints.push({ id:id+"x", kind:"dx", items:[a.owner,id], value:p[0]-owner.x }, { id:id+"y", kind:"dy", items:[a.owner,id], value:p[1]-owner.y });
    }
    return id;
  };
  for (const link of active) {
    if (link.a.owner && link.a.owner === link.b.owner) throw Error("Both points belong to the same rigid footprint.");
    const d = s.dims.find(d => d.id.value === link.id);
    if (!d.aligned) throw Error("Driving dimension type changed; no geometry was moved.");
    const a = anchorNode(link.a,link.id+"a"), b = anchorNode(link.b,link.id+"b");
    const kind=linkKind(link);
    if(kind==="perpendicular") {
      if(!link.c||!link.d)throw Error("Perpendicular constraint is missing line anchors.");
      const c=anchorNode(link.c,link.id+"c"),e=anchorNode(link.d,link.id+"d");
      const ids=[a,b,c,e],unique=[...new Set(ids)];
      let items=ids;
      if(unique.length===3){const vertex=ids.find((v,i)=>ids.indexOf(v)!==i)!;items=[vertex,...unique.filter(v=>v!==vertex)];}
      constraints.push({id:link.id,kind,items});
    } else constraints.push({ id:link.id, kind, items:[a,b], ...(kind==="distance"?{value:distanceValue(d)}:{}) });
  }
  const solved = solve(points, constraints), targets = new Map(solved.points.map(p => [p.id,p]));
  const items = solved.moves.filter(m => s.board.points.some(p => p.id === m.id)).map(m => moveFootprint(s.board.raw.find((r:any)=>r.data.id.value===m.id)!.any, Math.round((m.to[0]-m.from[0])*1e6), Math.round((m.to[1]-m.from[1])*1e6)));
  const endpoint = (a: Anchor) => {
    const p = resolveAnchor(s.board,a);
    if (!a.owner) return p;
    const before = s.board.points.find(p=>p.id===a.owner)!, after = targets.get(a.owner)!;
    return [p[0]+after.x-before.x,p[1]+after.y-before.y];
  };
  for (const l of active) {
    const d = structuredClone(s.dims.find(d=>d.id.value===l.id));
    d.aligned.start = vector(endpoint(l.a)); d.aligned.end = vector(endpoint(l.b));
    items.push(pack("kiapi.board.types.Dimension", d));
  }
  return items;
}

export class DirectEngine {
  previous?: State;
  armed?: { state: State; ids: Set<string>; kind?: "distance"|"horizontal"|"vertical" };
  links: Link[] = [];
  path = "";
  known = new Set<string>();
  linkedMoveActive = false;
  constructor(public ipc: IPC, public notice: (message:string)=>void = console.error, public testBoard?: string) {}
  read(): State {
    const board = this.ipc.snapshot();
    const path = boardPath(board);
    if (this.testBoard && path !== this.testBoard) throw Error("Test process refuses a different board.");
    const r = this.ipc.call("GetItems", { header:board.header, types:[15] });
    if (r.status !== 1) throw Error("Cannot read native dimensions.");
    const check=this.ipc.snapshot();
    if(boardPath(check)!==path || fingerprint(check)!==fingerprint(board))throw Error("KiCad busy: board changed during snapshot.");
    return { board, dims:(r.items || []).map(unpack) };
  }
  adopt(s: State) {
    const path = boardPath(s.board);
    if (path !== this.path) {
      this.path = path; this.links = []; this.armed = undefined; this.known.clear();
      const file = this.sidecar();
      if (existsSync(file)) {
        if (lstatSync(file).isSymbolicLink()) throw Error("Constraint sidecar cannot be a symbolic link.");
        const data = JSON.parse(readFileSync(file,"utf8"));
        if (data.version!==2 || data.board!==path || !Array.isArray(data.links) || data.links.length>35) throw Error("Invalid constraint sidecar.");
        this.links=data.links;
      }
    }
    this.previous = s; this.known.add(stateKey(s));
    if(this.known.size>256)this.known.delete(this.known.values().next().value!);
  }
  sidecar() { return this.path+".dimension-link-direct.json"; }
  save() {
    if (existsSync(this.sidecar()) && lstatSync(this.sidecar()).isSymbolicLink()) throw Error("Constraint sidecar cannot be a symbolic link.");
    const temp=this.sidecar()+"."+crypto.randomUUID()+".tmp";
    writeFileSync(temp,JSON.stringify({version:2,board:this.path,links:this.links},null,2),{mode:0o600});
    renameSync(temp,this.sidecar());
  }
  transaction(s: State, items: any[], create=false, message="Dimension Link: edit driving distance", newId?:string) {
    const id=this.ipc.call("BeginCommit",{header:s.board.header}).id;
    if (!id?.value) throw Error("Native undo transaction unavailable.");
    try {
      const batches=newId?[{create:false,items:items.filter(i=>unpack(i).id.value!==newId)},{create:true,items:items.filter(i=>unpack(i).id.value===newId)}]:[{create,items}];
      for(const batch of batches){if(!batch.items.length)continue;const r=this.ipc.call(batch.create?"CreateItems":"UpdateItems",{header:s.board.header,items:batch.items});
      const results=batch.create?r.createdItems:r.updatedItems;
      if(r.status!==1 || results?.length!==batch.items.length || results.some((i:any)=>i.status?.code!==1)) throw Error("KiCad rejected a dimension or footprint update.");}
      this.ipc.call("EndCommit",{id,action:1,header:s.board.header,message:create?"Dimension Link: create driving distance":message});
    } catch(e) { this.ipc.call("EndCommit",{id,action:2,header:s.board.header}); throw e; }
  }
  async undoTo(expected: State) {
    if(this.ipc.call("RunAction",{action:"common.Interactive.undo"}).status!==1) throw Error("Cannot merge the native edit into one undo step.");
    for(let i=0;i<15;i++) {
      await Bun.sleep(20);
      try { if(stateKey(this.read())===stateKey(expected)) return; }
      catch(e) { if(!String(e).includes("busy"))break; }
    }
    this.ipc.call("RunAction",{action:"common.Interactive.redo"});
    throw Error("Another board edit intervened; restored Undo and refused the constraint update.");
  }
  async start(kind:"distance"|"horizontal"|"vertical"="distance") {
    const s=this.read(); this.adopt(s);
    const enabled=this.ipc.call("kiapi.board.commands.GetBoardEnabledLayers",{board:s.board.document});
    if(!enabled.layers.includes(43)) {
      const next=this.ipc.call("kiapi.board.commands.SetBoardEnabledLayers",{board:s.board.document,copperLayerCount:enabled.copperLayerCount,layers:[...enabled.layers,43]});
      if(next.copperLayerCount!==enabled.copperLayerCount || !enabled.layers.every((l:number)=>next.layers.includes(l))) throw Error("Layer readback mismatch; stopped.");
    }
    const visible=this.ipc.call("kiapi.board.commands.GetVisibleLayers",{board:s.board.document}).layers;
    this.ipc.call("kiapi.board.commands.SetVisibleLayers",{board:s.board.document,layers:[...new Set([...visible,43])]});
    this.armed={state:s,ids:new Set(s.dims.map(d=>d.id.value)),kind};
    if(this.ipc.call("RunAction",{action:"pcbnew.InteractiveDrawing.radialDimension"}).status!==1) throw Error("The stock two-point dimension tool is unavailable.");
  }
  createPerpendicular(chosen?:string[]) {
    const s=this.read();if(boardPath(s.board)!==this.path||!this.previous)this.adopt(s);
    const selected=chosen?undefined:this.ipc.call("GetSelection",{header:s.board.header,types:[15]});
    const ids=chosen||(selected?.items||[]).map((item:any)=>unpack(item).id.value);
    if(ids.length!==2||new Set(ids).size!==2)throw Error("Select exactly two driving dimensions, then choose Constrain Perpendicular.");
    const lines=ids.map((id:string)=>this.links.find(l=>l.id===id&&linkKind(l)==="distance"));
    if(lines.some((l:Link|undefined)=>!l))throw Error("Perpendicular requires two distance dimensions created by Dimension Link.");
    if(this.links.filter(l=>s.dims.some(d=>d.id.value===l.id)).length>=35)throw Error("Use at most 35 active constraints.");
    const [first,second]=lines as [Link,Link];
    for(const line of [first,second]){const a=resolveAnchor(s.board,line.a),b=resolveAnchor(s.board,line.b);if(Math.hypot(a[0]-b[0],a[1]-b[1])<0.00001)throw Error("Perpendicular lines must have nonzero length.");}
    this.verify(s);
    const d=structuredClone(s.dims.find(d=>d.id.value===first.id));d.id={value:crypto.randomUUID()};d.overrideTextEnabled=true;d.overrideText="⊥";
    d.aligned.height.valueNm=(d.aligned.height.valueNm||5000000)+3000000;
    const link:Link={id:d.id.value,kind:"perpendicular",a:first.a,b:first.b,c:second.a,d:second.b};
    const links=[...this.links.filter(l=>s.dims.some(d=>d.id.value===l.id)),link];
    const items=planDirect({...s,dims:[...s.dims,d]},links);
    this.transaction(s,items,false,"Dimension Link: perpendicular",d.id.value);
    this.links=links;this.save();this.verify(this.read());
  }
  startLinkedMove() {
    const s=this.read();
    if(boardPath(s.board)!==this.path||!this.previous)this.adopt(s);
    const selected=this.ipc.selection(s.board.header);
    if(!selected.length)throw Error("Select a footprint, then press M to move its connected set.");
    const items=linkedMoveItems(s,this.links,selected);
    this.verify(s);
    this.ipc.call("ClearSelection",{header:s.board.header});
    this.ipc.call("AddToSelection",{header:s.board.header,items:items.map(value=>({value}))});
    // Use the ordinary Move action: its local native commit owns both cancel
    // and placement. InteractiveMoveItems uses a client-owned API commit.
    this.linkedMoveActive=true;
    try {
      if(this.ipc.call("RunAction",{action:"pcbnew.InteractiveMove.move"}).status!==1)throw Error("Native connected Move is unavailable.");
    } catch(e){this.linkedMoveActive=false;throw e;}
  }
  finishLinkedMove() {
    if(!this.linkedMoveActive)return;
    const s=this.read();
    this.verify(s);
    this.linkedMoveActive=false;
  }
  async tick() {
    if(this.linkedMoveActive)return;
    const s=this.read();
    if(boardPath(s.board)!==this.path || !this.previous) { this.adopt(s); return; }
    if(this.armed) {
      const newDims=s.dims.filter(d=>!this.armed!.ids.has(d.id.value));
      if(!newDims.length) return;
      if(newDims.length!==1 || !newDims[0].radial || fingerprint(s.board)!==fingerprint(this.armed.state.board)) throw Error("Board changed while picking; no constraint was created.");
      const old=newDims[0], before=this.armed.state,kind=this.armed.kind||"distance"; this.armed=undefined;
      // Once the pick is identified, restore it before any validation can fail.
      // undoTo verifies the exact baseline and refuses unrelated board edits.
      this.ipc.call("RunAction",{action:"common.Interactive.cancel"});
      this.ipc.call("ClearSelection",{header:s.board.header});
      await this.undoTo(before);
      const a=captureAnchor(s.board,xy(old.radial.center),true), b=captureAnchor(s.board,xy(old.radial.radiusPoint),false);
      if(a.owner && a.owner===b.owner) throw Error("Pick points on different footprints.");
      const value=Math.hypot(...xy(old.radial.center).map((n,i)=>n-xy(old.radial.radiusPoint)[i]) as [number,number]);
      const retained=this.links.filter(l=>before.dims.some(d=>d.id.value===l.id));
      if(value<=0 || value>2000 || retained.length>=35) throw Error("Use distinct points within 2000 mm and at most 35 driving dimensions.");
      const d={...old,id:{value:crypto.randomUUID()},radial:undefined,aligned:{start:old.radial.center,end:old.radial.radiusPoint,height:{valueNm:5000000},extensionHeight:{valueNm:600000}},layer:43,prefix:"",overrideTextEnabled:true,overrideText:kind==="distance"?String(value):kind==="horizontal"?"H":"V",unit:4};
      const link:Link={id:d.id.value,a,b,kind};
      const nextLinks=[...retained,link];
      const planned=kind==="distance"?undefined:planDirect({...before,dims:[...before.dims,d]},nextLinks);
      // Creating a new native undo branch invalidates the old redo branch.
      this.transaction(before,planned||[pack("kiapi.board.types.Dimension",d)],true,"Dimension Link: create constraint",planned?d.id.value:undefined);
      this.links=nextLinks;this.save();
      const after=this.read();
      if(!after.dims.some(q=>q.id.value===d.id.value) || after.dims.some(q=>q.id.value===old.id.value)) throw Error("Created dimension did not match readback.");
      this.adopt(after);
      this.ipc.call("AddToSelection",{header:s.board.header,items:[d.id]});
      if(kind==="distance")this.ipc.call("RunAction",{action:"pcbnew.InteractiveEdit.properties"});
      return;
    }
    const key=stateKey(s);
    if(this.known.has(key)) { this.previous=s; return; }
    const changed=this.links.filter(l=> {
      const a=this.previous!.dims.find(d=>d.id.value===l.id), b=s.dims.find(d=>d.id.value===l.id);
      return a && b && (a.overrideText!==b.overrideText || a.overrideTextEnabled!==b.overrideTextEnabled);
    });
    const before=this.previous!;
    if(!changed.length) {
      const active=this.links.filter(l=>s.dims.some(d=>d.id.value===l.id)),moved=new Set<string>();
      for(const link of active)for(const a of anchors(link)) {
        if(!a.owner)continue;
        const old=resolveAnchor(before.board,a),now=resolveAnchor(s.board,a);
        if(Math.hypot(old[0]-now[0],old[1]-now[1])>0.0000005)moved.add(a.owner);
      }
      if(!moved.size){this.adopt(s);return;}
      // Native multi-item moves already preserve the complete component and
      // its dimension endpoints. Retain their native commit and Undo entry.
      try{this.verify(s);return;}catch{}
      if(JSON.stringify(s.dims)!==JSON.stringify(before.dims) || s.board.raw.length!==before.board.raw.length || s.board.raw.some((r:any)=>!before.board.raw.some((p:any)=>p.data.id.value===r.data.id.value))) {
        this.adopt(s);throw Error("Other items changed with the footprint move; constraints were not applied.");
      }
      let items:any[];
      try {
        items=planDirect(s,this.links,[...moved]);
        const solved=new Set(items.map(i=>unpack(i).id?.value));
        // The original native Move is undone before committing its complete result.
        for(const r of s.board.raw) {
          const old=before.board.raw.find((p:any)=>p.data.id.value===r.data.id.value)!;
          if(!solved.has(r.data.id.value) && !Buffer.from(r.any.value).equals(Buffer.from(old.any.value)))items.push(r.any);
        }
      }catch(e){await this.undoTo(before);this.adopt(this.read());throw e;}
      await this.undoTo(before);
      this.transaction(before,items,false,"Dimension Link: move constrained footprints");
      this.verify(this.read());this.save();return;
    }
    const unchangedDims=s.dims.filter(d=>!changed.some(l=>l.id===d.id.value));
    if(fingerprint(s.board)!==fingerprint(before.board) || JSON.stringify(unchangedDims)!==JSON.stringify(before.dims.filter(d=>!changed.some(l=>l.id===d.id.value)))) {
      this.adopt(s); throw Error("Other geometry changed with the value; no driving movement was applied.");
    }
    let items: any[];
    try { items=planDirect(s,this.links); }
    catch(e) { await this.undoTo(before); this.adopt(this.read()); throw e; }
    await this.undoTo(before);
    this.transaction(before,items);
    this.verify(this.read());this.save();
  }
  verify(after:State) {
    for(const link of this.links) {
      const d=after.dims.find(d=>d.id.value===link.id); if(!d) continue;
      const a=resolveAnchor(after.board,link.a),b=resolveAnchor(after.board,link.b);
      if(relationError(after.board,link,d)>0.000002) throw Error(linkKind(link)==="distance"?"Readback differs from the solved distance; use native Undo.":"Readback differs from the solved constraint; use native Undo.");
      if(!d.aligned || Math.hypot(...xy(d.aligned.start).map((v,i)=>v-a[i]) as [number,number])>0.000002 || Math.hypot(...xy(d.aligned.end).map((v,i)=>v-b[i]) as [number,number])>0.000002)throw Error("Dimension endpoints differ from their footprint anchors; use native Undo.");
    }
    this.adopt(after);
  }
}
