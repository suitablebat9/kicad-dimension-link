import { test, expect } from "bun:test";
import { mkdtempSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { captureAnchor, DirectEngine, planDirect, distanceValue, stateKey, linkedMoveItems, type State, type Link } from "../src/direct";
import { pack, unpack, moveFootprint } from "../src/ipc";

const links:Link[]=[{id:"dimension",a:{owner:"A"},b:{owner:"B"}}];
function fixture(path="/tmp/board"):State {
  const points=[{id:"A",ref:"H1",x:80,y:80,locked:false},{id:"B",ref:"H2",x:120,y:80,locked:false}];
  const raw=points.map(p=>{
    const data={id:{value:p.id},position:{xNm:p.x*1e6,yNm:p.y*1e6},locked:1,definition:{items:[]}};
    return {data,any:pack("kiapi.board.types.FootprintInstance",data)};
  });
  return {board:{document:{type:3,boardFilename:"fixture.kicad_pcb",project:{path}},header:{document:{}},points,raw},dims:[{id:{value:"dimension"},layer:43,overrideTextEnabled:true,overrideText:"40",aligned:{start:{xNm:80e6,yNm:80e6},end:{xNm:120e6,yNm:80e6},height:{valueNm:5e6}}}]};
}
test("direct Value changes move the dependent footprint and native endpoint without mutating input",()=>{
  const s=fixture();s.dims[0].overrideText="45";const before=structuredClone(s);
  const items=planDirect(s,links).map(unpack);
  const fp=items.find(x=>x.id.value==="B")!,dim=items.find(x=>x.id.value==="dimension")!;
  expect(fp.position.xNm).toBe(125e6);expect(Math.abs(fp.position.yNm-80e6)).toBeLessThanOrEqual(2);
  expect(dim.aligned.end.xNm).toBe(125e6);expect(items.some(x=>x.id.value==="A")).toBe(false);expect(s).toEqual(before);
});
test("pad offsets remain rigid and missing pads or same-owner anchors are refused",()=>{
  const s=fixture();
  for(const [i,offset]of [[0,2],[1,-2]])s.board.raw[i].data.definition.items.push(pack("kiapi.board.types.Pad",{id:{value:"pad"+i},position:{xNm:(s.board.points[i].x+offset)*1e6,yNm:80e6}}) as never);
  const l:Link[]=[{id:"dimension",a:{owner:"A",feature:"pad0"},b:{owner:"B",feature:"pad1"}}];
  s.dims[0].overrideText="46";
  const moved=planDirect(s,l).map(unpack).find(p=>p.id.value==="B")!;expect(moved.position.xNm).toBe(130e6);
  expect(()=>planDirect(s,[{...l[0],b:{owner:"A",feature:"pad0"}}])).toThrow("rigid");
  expect(()=>planDirect(s,[{...l[0],b:{owner:"B",feature:"missing"}}])).toThrow("missing");
  expect(captureAnchor(s.board,[82,80],false)).toEqual({owner:"A",feature:"pad0"});
  expect(()=>captureAnchor(s.board,[100,100],false)).toThrow("second point");
});
test("invalid values and locked conflicts produce no plan or mutation",()=>{
  const s=fixture();const before=structuredClone(s);
  for(const text of ["", "NaN","0","-1","2001","1+2","45 inches"])expect(()=>distanceValue({...s.dims[0],overrideText:text})).toThrow();
  expect(distanceValue({...s.dims[0],overrideText:"45 mm"})).toBe(45);
  s.board.points.forEach(p=>p.locked=true);s.dims[0].overrideText="45";const locked=structuredClone(s);
  expect(()=>planDirect(s,links)).toThrow("conflict");expect(s).toEqual(locked);expect(before.dims[0].overrideText).toBe("40");
});

class Mock {
  state:State;baseline:State; calls:{name:string,data:any}[]=[];pending:any[]=[];create=false;race=false;reject=false;rejectCreate=false;selectedDimensions:string[]=[];
  constructor(s:State){this.state=structuredClone(s);this.baseline=structuredClone(s);}
  snapshot(){return structuredClone(this.state.board);}
  selection(){return ["B"];}
  call(name:string,data:any={}) {
    this.calls.push({name,data});
    if(name==="ClearSelection"||name==="AddToSelection")return{status:1};
    if(name==="GetItems")return{status:1,items:this.state.dims.map(d=>pack("kiapi.board.types.Dimension",d))};
    if(name==="GetSelection")return{status:1,items:this.state.dims.filter(d=>this.selectedDimensions.includes(d.id.value)).map(d=>pack("kiapi.board.types.Dimension",d))};
    if(name==="RunAction"){
      if(data.action==="common.Interactive.undo") {
        this.state=structuredClone(this.baseline);
        if(this.race) {
          this.state.board.points[0].x=77;this.state.board.raw[0].data.position.xNm=77e6;
          this.state.board.raw[0].any=pack("kiapi.board.types.FootprintInstance",this.state.board.raw[0].data);
        }
      }
      if(data.action==="common.Interactive.redo") {this.state=structuredClone(this.baseline);this.state.dims[0].overrideText="45";}
      return{status:1};
    }
    if(name==="BeginCommit")return{id:{value:"commit"}};
    if(name==="UpdateItems"||name==="CreateItems"){
      this.pending.push(...data.items);this.create=name==="CreateItems";
      return{status:1,[this.create?"createdItems":"updatedItems"]:data.items.map(()=>({status:{code:this.reject||(this.create&&this.rejectCreate)?2:1}}))};
    }
    if(name==="EndCommit"){
      if(data.action===1)for(const item of this.pending){
        const d=unpack(item);
        if(item.type_url.endsWith(".Dimension")){
          const i=this.state.dims.findIndex(p=>p.id.value===d.id.value);if(i<0)this.state.dims.push(d);else this.state.dims[i]=d;
        }else{
          const i=this.state.board.raw.findIndex((p:any)=>p.data.id.value===d.id.value);this.state.board.raw[i]={any:item,data:d};
          Object.assign(this.state.board.points[i],{x:d.position.xNm/1e6,y:d.position.yNm/1e6});
        }
      }
      this.pending=[];return{};
    }
    throw Error(name);
  }
}

test("a new creation branch retires undone references instead of consuming the active constraint limit",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"dimension-link-branch-"));
  try {
    writeFileSync(join(dir,"fixture.kicad_pcb"),"fixture");
    const mock=new Mock(fixture(dir)), engine=new DirectEngine(mock as any), before=engine.read();
    engine.adopt(before);
    engine.links=[...links,...Array.from({length:35},(_,i)=>({id:"undone"+i,a:{owner:"A"},b:{owner:"B"}}))];
    engine.armed={state:before,ids:new Set(["dimension"])};
    mock.state.dims.push({id:{value:"picker"},layer:0,radial:{center:{xNm:80e6,yNm:80e6},radiusPoint:{xNm:120e6,yNm:80e6}}});
    await engine.tick();
    expect(engine.links.length).toBe(2);
    expect(engine.links.some(l=>l.id.startsWith("undone"))).toBe(false);
    expect(mock.state.dims.length).toBe(2);
    expect(mock.state.dims.every(d=>d.aligned&&!d.radial)).toBe(true);
    expect(mock.calls.filter(c=>c.name==="RunAction"&&c.data.action==="common.Interactive.undo").length).toBe(1);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
async function withEngine(run:(engine:DirectEngine,mock:Mock,dir:string)=>Promise<void>){
  const dir=mkdtempSync(join(tmpdir(),"dimension-link-direct-test-"));writeFileSync(join(dir,"fixture.kicad_pcb"),"fixture");
  const mock=new Mock(fixture(dir)),engine=new DirectEngine(mock as any);
  engine.adopt(engine.read());engine.links=structuredClone(links);
  try{await run(engine,mock,dir);}finally{rmSync(dir,{recursive:true});}
}
test("native edit is merged only after verified undo; undo/redo states are never reapplied",async()=>withEngine(async(engine,mock)=>{
  mock.state.dims[0].overrideText="45";await engine.tick();
  expect(mock.state.board.points[1].x).toBe(125);expect(mock.calls.filter(c=>c.name==="BeginCommit")).toHaveLength(1);
  const after=structuredClone(mock.state);const count=mock.calls.length;
  mock.state=structuredClone(mock.baseline);await engine.tick();
  mock.state=after;await engine.tick();
  expect(mock.calls.slice(count).some(c=>c.name==="BeginCommit"||c.name==="RunAction")).toBe(false);
}));
test("an intervening undo state is redone and never overwritten",async()=>withEngine(async(engine,mock)=>{
  mock.race=true;mock.state.dims[0].overrideText="45";await expect(engine.tick()).rejects.toThrow("intervened");
  expect(mock.calls.filter(c=>c.name==="BeginCommit")).toHaveLength(0);
  expect(mock.calls.filter(c=>c.name==="RunAction").map(c=>c.data.action)).toEqual(["common.Interactive.undo","common.Interactive.redo"]);
}));
test("failed update drops the transaction; persistence reloads stable references",async()=>withEngine(async(engine,mock)=>{
  engine.save();const another=new DirectEngine(mock as any);another.adopt(another.read());expect(another.links).toEqual(links);
  mock.reject=true;mock.state.dims[0].overrideText="45";await expect(engine.tick()).rejects.toThrow("rejected");
  expect(mock.state.board.points[1].x).toBe(120);expect(mock.calls.some(c=>c.name==="EndCommit"&&c.data.action===2)).toBe(true);
}));

function relocate(mock:Mock,id:string,x:number,y:number) {
  const i=mock.state.board.raw.findIndex((r:any)=>r.data.id.value===id),p=mock.state.board.points[i];
  const any=moveFootprint(mock.state.board.raw[i].any,Math.round((x-p.x)*1e6),Math.round((y-p.y)*1e6));
  mock.state.board.raw[i]={any,data:unpack(any)};Object.assign(p,{x,y});
}
test("a placed linked footprint drives its neighbor and endpoints in one native Undo",async()=>withEngine(async(engine,mock)=>{
  relocate(mock,"B",125,80);await engine.tick();
  expect(mock.state.board.points[1].x).toBe(125);expect(mock.state.board.points[0].x).toBe(85);
  expect(mock.state.dims[0].aligned.start.xNm).toBe(85e6);expect(mock.state.dims[0].aligned.end.xNm).toBe(125e6);expect(mock.state.dims[0].overrideText).toBe("40");
  expect(mock.calls.filter(c=>c.name==="RunAction"&&c.data.action==="common.Interactive.undo")).toHaveLength(1);
  expect(mock.calls.filter(c=>c.name==="BeginCommit")).toHaveLength(1);
  const after=structuredClone(mock.state),count=mock.calls.length;
  mock.state=structuredClone(mock.baseline);await engine.tick();mock.state=after;await engine.tick();
  expect(mock.calls.slice(count).some(c=>c.name==="BeginCommit"||c.name==="RunAction")).toBe(false);
}));
test("3D models retain their original payload including unknown fields during translation",()=>{
  const f=fixture().board.raw[1].data;
  const model=pack("kiapi.board.types.Footprint3DModel",{filename:"model.step",scale:{xNm:1,yNm:2,zNm:3},rotation:{xNm:4,yNm:5,zNm:6},offset:{xNm:7,yNm:8,zNm:9},visible:true,opacity:0.75});
  model.value=Buffer.concat([model.value,Buffer.from([0xa0,0x06,0x07])]);
  f.definition.items.push(model as never);const raw=pack("kiapi.board.types.FootprintInstance",f),moved=unpack(moveFootprint(raw,5e6,-3e6));
  expect(moved.position).toEqual({xNm:125e6,yNm:77e6});expect(moved.definition.items[0].type_url).toBe(model.type_url);
  expect(Buffer.from(moved.definition.items[0].value)).toEqual(Buffer.from(model.value));expect(unpack(raw).position.xNm).toBe(120e6);
});
test("conflicting move against a locked anchor rolls back without a partial transaction",async()=>withEngine(async(engine,mock)=>{
  mock.state.board.points[0].locked=true;mock.state.board.raw[0].data.locked=2;mock.state.board.raw[0].any=pack("kiapi.board.types.FootprintInstance",mock.state.board.raw[0].data);
  mock.baseline=structuredClone(mock.state);engine.adopt(engine.read());relocate(mock,"B",125,80);
  await expect(engine.tick()).rejects.toThrow("conflict");expect(mock.state.board.points[1].x).toBe(120);expect(mock.state.dims[0].aligned.end.xNm).toBe(120e6);expect(mock.calls.some(c=>c.name==="BeginCommit")).toBe(false);
}));
test("chains follow the moved end while unrelated footprints stay put",()=>{
  const s=fixture();for(const [id,x]of [["C",165],["unrelated",200]] as const){const data=structuredClone(s.board.raw[1].data);data.id.value=id;data.position.xNm=x*1e6;s.board.raw.push({data,any:pack("kiapi.board.types.FootprintInstance",data)});s.board.points.push({id,ref:id,x,y:80,locked:false});}
  s.dims.push({...structuredClone(s.dims[0]),id:{value:"second"}});
  const result=planDirect(s,[...links,{id:"second",a:{owner:"B"},b:{owner:"C"}}],["C"]).map(unpack);
  expect(result.find(x=>x.id.value==="A")!.position.xNm).toBe(85e6);expect(result.find(x=>x.id.value==="B")!.position.xNm).toBe(125e6);expect(result.some(x=>x.id.value==="unrelated")).toBe(false);expect(result.find(x=>x.id.value==="second")!.aligned.end.xNm).toBe(165e6);
});
test("moved pad anchors retain rigid offsets and attached dimension endpoints",()=>{
  const s=fixture();for(let i=0;i<2;i++){const f=s.board.raw[i].data;f.definition.items.push(pack("kiapi.board.types.Pad",{id:{value:"pad"+i},position:{xNm:(s.board.points[i].x+2)*1e6,yNm:80e6}}) as never);s.board.raw[i].any=pack("kiapi.board.types.FootprintInstance",f);}
  const moved=moveFootprint(s.board.raw[1].any,5e6,0);s.board.raw[1]={data:unpack(moved),any:moved};s.board.points[1].x=125;
  const result=planDirect(s,[{id:"dimension",a:{owner:"A",feature:"pad0"},b:{owner:"B",feature:"pad1"}}],["B"]).map(unpack),a=result.find(x=>x.id.value==="A")!,d=result.find(x=>x.id.value==="dimension")!;
  expect(a.position.xNm).toBe(85e6);expect(unpack(a.definition.items[0]).position.xNm).toBe(87e6);expect(d.aligned.start.xNm).toBe(87e6);expect(d.aligned.end.xNm).toBe(127e6);
});
test("Undo comparison tolerates regenerated field text IDs while guarding contents and anchor IDs",()=>{
  const s=fixture();const f:any=s.board.raw[0].data;f.referenceField={id:{id:0},name:"Reference",text:{id:{value:"old"},text:{text:"H1",position:{xNm:80e6,yNm:80e6}}}};s.board.raw[0].any=pack("kiapi.board.types.FootprintInstance",f);
  const key=stateKey(s),changed=structuredClone(s);changed.board.raw[0].data.referenceField.text.id.value="new";changed.board.raw[0].any=pack("kiapi.board.types.FootprintInstance",changed.board.raw[0].data);expect(stateKey(changed)).toBe(key);
  changed.board.raw[0].data.referenceField.text.text.text="Different";changed.board.raw[0].any=pack("kiapi.board.types.FootprintInstance",changed.board.raw[0].data);expect(stateKey(changed)).not.toBe(key);
  const anchor=structuredClone(s);anchor.board.raw[0].data.id.value="different";anchor.board.raw[0].any=pack("kiapi.board.types.FootprintInstance",anchor.board.raw[0].data);expect(stateKey(anchor)).not.toBe(key);
});
test("live linked movement selects a whole component and dimensions without unrelated items",()=>{
 const s=fixture();for(const [id,x]of [["C",160],["unrelated",200]] as const){const data=structuredClone(s.board.raw[1].data);data.id.value=id;data.position.xNm=x*1e6;s.board.raw.push({data,any:pack("kiapi.board.types.FootprintInstance",data)});s.board.points.push({id,ref:id,x,y:80,locked:false});}
 s.dims.push({...structuredClone(s.dims[0]),id:{value:"second"}});const ls=[...links,{id:"second",a:{owner:"B"},b:{owner:"C"}}];
 expect(new Set(linkedMoveItems(s,ls,["C"]))).toEqual(new Set(["A","B","C","dimension","second"]));
 s.board.points[0].locked=true;expect(()=>linkedMoveItems(s,ls,["C"])).toThrow("locked");
 expect(()=>linkedMoveItems(fixture(),[{id:"dimension",a:{fixed:[80,80]},b:{owner:"B"}}],["B"])).toThrow("fixed anchor");
});
test("already coherent native group movement retains its original Undo transaction",async()=>withEngine(async(engine,mock)=>{
 relocate(mock,"A",85,80);relocate(mock,"B",125,80);mock.state.dims[0].aligned.start.xNm=85e6;mock.state.dims[0].aligned.end.xNm=125e6;
 await engine.tick();expect(mock.calls.some(c=>c.name==="BeginCommit"||c.name==="RunAction")).toBe(false);
 expect(engine.previous!.board.points[0].x).toBe(85);
}));
test("M expands the linked selection before ordinary native Move without an API commit",async()=>withEngine(async(engine,mock)=>{
 engine.startLinkedMove();
 const select=mock.calls.find(c=>c.name==="AddToSelection")!;
 expect(new Set(select.data.items.map((i:any)=>i.value))).toEqual(new Set(["A","B","dimension"]));
 expect(mock.calls.filter(c=>c.name==="RunAction").map(c=>c.data.action)).toEqual(["pcbnew.InteractiveMove.move"]);
 expect(mock.calls.some(c=>c.name==="BeginCommit"||c.name==="UpdateItems")).toBe(false);
 mock.calls=[];mock.state.board.points[0].locked=true;
 expect(()=>engine.startLinkedMove()).toThrow("locked");
 expect(mock.calls.some(c=>c.name==="ClearSelection"||c.name==="AddToSelection"||c.name==="RunAction")).toBe(false);
}));
test("starting a live move cannot consume an unsolved native Value edit as its baseline",async()=>withEngine(async(engine,mock)=>{
 mock.state.dims[0].overrideText="45";
 expect(()=>engine.startLinkedMove()).toThrow("solved distance");
 expect(engine.previous!.dims[0].overrideText).toBe("40");
 expect(mock.calls.some(c=>c.name==="ClearSelection"||c.name==="AddToSelection"||c.name==="RunAction")).toBe(false);
 await engine.tick();expect(mock.state.board.points[1].x).toBe(125);
}));
test("live preview polling cannot adopt a torn snapshot or attempt Undo before native Move finishes",async()=>withEngine(async(engine,mock)=>{
 engine.startLinkedMove();mock.calls=[];
 relocate(mock,"B",130,90);
 await engine.tick();expect(mock.calls).toEqual([]);expect(engine.previous!.board.points[1].x).toBe(120);
 mock.state=structuredClone(mock.baseline);engine.finishLinkedMove();expect(engine.linkedMoveActive).toBe(false);
 engine.startLinkedMove();relocate(mock,"A",90,90);relocate(mock,"B",130,90);
 mock.state.dims[0].aligned.start={xNm:90e6,yNm:90e6};mock.state.dims[0].aligned.end={xNm:130e6,yNm:90e6};
 engine.finishLinkedMove();expect(engine.previous!.board.points[0].x).toBe(90);
 expect(mock.calls.some(c=>c.name==="BeginCommit"||c.data.action==="common.Interactive.undo")).toBe(false);
}));
test("native Undo between footprint and dimension reads retries without applying a torn state",async()=>withEngine(async(engine,mock)=>{
 const original=mock.snapshot.bind(mock);let reads=0;
 mock.snapshot=()=>{if(++reads===2)relocate(mock,"B",125,80);return original();};
 await expect(engine.tick()).rejects.toThrow("busy: board changed during snapshot");
 expect(mock.calls.some(c=>c.name==="BeginCommit"||c.name==="RunAction")).toBe(false);
}));

function secondLine(mock:Mock,engine:DirectEngine) {
 for(const [id,x,y] of [["C",140,110],["D",160,130]] as const){
  const data=structuredClone(mock.state.board.raw[0].data);data.id.value=id;data.position={xNm:x*1e6,yNm:y*1e6};
  mock.state.board.raw.push({data,any:pack("kiapi.board.types.FootprintInstance",data)});
  mock.state.board.points.push({id,ref:id,x,y,locked:false});
 }
 const d=structuredClone(mock.state.dims[0]);d.id.value="second";d.overrideText=String(Math.hypot(20,20));d.aligned.start={xNm:140e6,yNm:110e6};d.aligned.end={xNm:160e6,yNm:130e6};mock.state.dims.push(d);
 engine.links=[...structuredClone(links),{id:"second",a:{owner:"C"},b:{owner:"D"}}];
 mock.baseline=structuredClone(mock.state);engine.adopt(engine.read());mock.selectedDimensions=["dimension","second"];
}
test("H/V planning updates attached endpoints and readback detects axis violations",async()=>withEngine(async(engine,mock)=>{
 for(const kind of ["horizontal","vertical"] as const){
  mock.state=structuredClone(mock.baseline);relocate(mock,"B",120,100);mock.state.dims[0].overrideText=kind==="horizontal"?"H":"V";
  engine.links=[{...links[0],kind}];
  engine.transaction(engine.read(),planDirect(mock.state,engine.links));engine.verify(engine.read());
  const [a,b]=mock.state.board.points;
  expect(kind==="horizontal"?b.y-a.y:b.x-a.x).toBe(0);
  expect(mock.state.dims[0].aligned.end).toEqual({xNm:b.x*1e6,yNm:b.y*1e6});
  relocate(mock,"B",b.x+1,b.y+1);expect(()=>engine.verify(engine.read())).toThrow("constraint");
 }
}));
test("distance and H/V relations solve together through direct planning",async()=>withEngine(async(engine,mock)=>{
 for(const kind of ["horizontal","vertical"] as const){
  mock.state=structuredClone(mock.baseline);
  const dim=structuredClone(mock.state.dims[0]);dim.id.value="axis";dim.overrideText=kind==="horizontal"?"H":"V";mock.state.dims.push(dim);
  mock.state.dims[0].overrideText="45";engine.links=[...structuredClone(links),{...links[0],id:"axis",kind}];
  engine.transaction(engine.read(),planDirect(mock.state,engine.links));engine.verify(engine.read());
  const [a,b]=mock.state.board.points;expect(Math.hypot(b.x-a.x,b.y-a.y)).toBeCloseTo(45,5);
  expect(kind==="horizontal"?b.y-a.y:b.x-a.x).toBe(0);
 }
}));
test("H/V mouse picks create a relation and solved geometry in the same commit",async()=>{
 for(const kind of ["horizontal","vertical"] as const) await withEngine(async(engine,mock)=>{
  relocate(mock,"B",120,100);mock.state.dims[0].overrideText=String(Math.hypot(40,20));mock.state.dims[0].aligned.end={xNm:120e6,yNm:100e6};
  mock.baseline=structuredClone(mock.state);const before=engine.read();engine.adopt(before);
  engine.armed={state:before,ids:new Set(["dimension"]),kind};
  mock.state.dims.push({id:{value:"picker"},layer:0,radial:{center:{xNm:80e6,yNm:80e6},radiusPoint:{xNm:120e6,yNm:100e6}}});
  await engine.tick();engine.verify(engine.read());
  expect(engine.links.at(-1)?.kind).toBe(kind);expect(mock.state.dims.at(-1)?.overrideText).toBe(kind==="horizontal"?"H":"V");
  expect(mock.state.dims.some(d=>d.radial)).toBe(false);
  expect(mock.calls.filter(c=>c.name==="BeginCommit")).toHaveLength(1);
  expect(mock.calls.filter(c=>["UpdateItems","CreateItems","EndCommit"].includes(c.name)).map(c=>c.name)).toEqual(["UpdateItems","CreateItems","EndCommit"]);
  expect(mock.calls.some(c=>c.data.action==="pcbnew.InteractiveEdit.properties")).toBe(false);
 });
});
test("invalid picks restore temporary geometry before anchor validation",async()=>{
 for(const kind of ["distance","horizontal","vertical"] as const) await withEngine(async(engine,mock)=>{
  const before=engine.read();engine.adopt(before);const links=structuredClone(engine.links);
  engine.armed={state:before,ids:new Set(["dimension"]),kind};
  mock.state.dims.push({id:{value:"picker"},layer:0,radial:{center:{xNm:80e6,yNm:80e6},radiusPoint:{xNm:80e6,yNm:80e6}}});
  await expect(engine.tick()).rejects.toThrow();
  expect(mock.state).toEqual(mock.baseline);expect(engine.links).toEqual(links);
  expect(mock.calls.some(c=>c.name==="BeginCommit")).toBe(false);
 });
});
test("conflicting locked H/V picks restore the native pick without metadata or a commit",async()=>{
 for(const kind of ["horizontal","vertical"] as const) await withEngine(async(engine,mock)=>{
  relocate(mock,"B",120,100);mock.state.dims[0].overrideText=String(Math.hypot(40,20));mock.state.dims[0].aligned.end={xNm:120e6,yNm:100e6};
  for(const p of mock.state.board.points)p.locked=true;
  for(const raw of mock.state.board.raw){raw.data.locked=2;raw.any=pack("kiapi.board.types.FootprintInstance",raw.data);}
  mock.baseline=structuredClone(mock.state);const before=engine.read();engine.adopt(before);const originalLinks=structuredClone(engine.links);
  engine.armed={state:before,ids:new Set(["dimension"]),kind};
  mock.state.dims.push({id:{value:"picker"},layer:0,radial:{center:{xNm:80e6,yNm:80e6},radiusPoint:{xNm:120e6,yNm:100e6}}});
  await expect(engine.tick()).rejects.toThrow("conflict");
  expect(mock.state).toEqual(mock.baseline);expect(mock.state.dims.some(d=>d.radial)).toBe(false);
  expect(engine.links).toEqual(originalLinks);expect(engine.armed).toBeUndefined();expect(existsSync(engine.sidecar())).toBe(false);
  expect(mock.calls.some(c=>c.name==="BeginCommit")).toBe(false);
  expect(mock.calls.filter(c=>c.name==="RunAction").map(c=>c.data.action)).toEqual(["common.Interactive.cancel","common.Interactive.undo"]);
 });
});
test("perpendicular creation updates geometry and creates its marker in one commit",async()=>withEngine(async(engine,mock)=>{
 secondLine(mock,engine);engine.createPerpendicular();engine.verify(engine.read());
 expect(mock.calls.filter(c=>c.name==="BeginCommit")).toHaveLength(1);
 expect(mock.calls.filter(c=>["UpdateItems","CreateItems","EndCommit"].includes(c.name)).map(c=>c.name)).toEqual(["UpdateItems","CreateItems","EndCommit"]);
 expect(mock.state.dims).toHaveLength(3);expect(engine.links.at(-1)?.kind).toBe("perpendicular");
 expect(new Set(linkedMoveItems(mock.state,engine.links,["D"]))).toEqual(new Set(["A","B","C","D",...mock.state.dims.map(d=>d.id.value)]));
 const restored=new DirectEngine(mock as any);restored.adopt(restored.read());expect(restored.links).toEqual(engine.links);expect(restored.links[0].kind).toBeUndefined();restored.verify(restored.read());
}));
test("rejected perpendicular marker rolls back both batches and does not persist links",async()=>withEngine(async(engine,mock)=>{
 secondLine(mock,engine);const before=structuredClone(mock.state),oldLinks=structuredClone(engine.links);mock.rejectCreate=true;
 expect(()=>engine.createPerpendicular()).toThrow("rejected");expect(mock.state).toEqual(before);expect(engine.links).toEqual(oldLinks);
 expect(mock.calls.filter(c=>c.name==="EndCommit").map(c=>c.data.action)).toEqual([2]);expect(mock.pending).toEqual([]);
}));
test("perpendicular creation refuses selection errors, missing anchors, degeneration and locked conflicts",async()=>withEngine(async(engine,mock)=>{
 secondLine(mock,engine);const baseline=structuredClone(mock.state),originalLinks=structuredClone(engine.links);
 const refusal=(pattern:string)=>{mock.calls=[];expect(()=>engine.createPerpendicular()).toThrow(pattern);expect(mock.calls.some(c=>c.name==="BeginCommit")).toBe(false);};
 mock.selectedDimensions=["dimension"];refusal("exactly two");mock.selectedDimensions=["dimension","second"];
 engine.links[1].kind="horizontal";refusal("two distance");engine.links=structuredClone(originalLinks);
 engine.links[1].b.owner="missing";refusal("missing");engine.links=structuredClone(originalLinks);
 relocate(mock,"D",140,110);refusal("nonzero");mock.state=structuredClone(baseline);
 mock.state.board.points.forEach(p=>p.locked=true);refusal("conflict");
}));
test("editing a pad-anchored distance retains its perpendicular relation",async()=>withEngine(async(engine,mock)=>{
 secondLine(mock,engine);
 for(const raw of mock.state.board.raw){
  raw.data.definition.items.push(pack("kiapi.board.types.Pad",{id:{value:"pad"+raw.data.id.value},position:raw.data.position}) as never);
  raw.any=pack("kiapi.board.types.FootprintInstance",raw.data);
 }
 for(const l of engine.links)for(const anchor of [l.a,l.b])anchor.feature="pad"+anchor.owner;
 engine.createPerpendicular();mock.baseline=structuredClone(mock.state);
 mock.state.dims[0].overrideText="45";await engine.tick();engine.verify(engine.read());
 const [a,b]=mock.state.board.points;expect(Math.hypot(b.x-a.x,b.y-a.y)).toBeCloseTo(45,5);
}));
