import { test, expect } from "bun:test";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { captureAnchor, DirectEngine, planDirect, distanceValue, type State, type Link } from "../src/direct";
import { pack, unpack } from "../src/ipc";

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
  state:State;baseline:State; calls:{name:string,data:any}[]=[];pending:any[]=[];create=false;race=false;reject=false;
  constructor(s:State){this.state=structuredClone(s);this.baseline=structuredClone(s);}
  snapshot(){return structuredClone(this.state.board);}
  call(name:string,data:any={}) {
    this.calls.push({name,data});
    if(name==="ClearSelection"||name==="AddToSelection")return{status:1};
    if(name==="GetItems")return{status:1,items:this.state.dims.map(d=>pack("kiapi.board.types.Dimension",d))};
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
      this.pending=data.items;this.create=name==="CreateItems";
      return{status:1,[this.create?"createdItems":"updatedItems"]:data.items.map(()=>({status:{code:this.reject?2:1}}))};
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
