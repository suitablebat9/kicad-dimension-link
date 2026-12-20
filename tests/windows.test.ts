import {test,expect} from "bun:test";
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {runtimeRoot} from "../src/platform";
import {installWindows} from "../scripts/install-windows";

test("Windows runtime uses LocalAppData rather than Documents or macOS paths",()=>{
  expect(runtimeRoot("win32","C:\\Users\\Test","D:\\Local Data")).toBe("D:\\Local Data\\Dimension Link\\runtime");
  expect(runtimeRoot("win32","C:\\Users\\Test","")).toBe("C:\\Users\\Test\\AppData\\Local\\Dimension Link\\runtime");
});
function fixture(run:(source:string,runtime:string,documents:string)=>void){
  const root=mkdtempSync(join(tmpdir(),"dimension-link-install-"));
  try {
    const source=join(root,"package"),runtime=join(root,"local/runtime"),documents=join(root,"OneDrive/Documents");
    for(const [path,content] of Object.entries({"dimension-link.exe":"worker","lib/nng.dll":"dll","plugin.json":JSON.stringify({identifier:"org.dimensionlink.kicad"}),"proto/board/board_commands.proto":"schema","legacy/dimension_link/__init__.py":"class DimensionLink(pcbnew.ActionPlugin)","icons/horizontal-dark-24.png":"icon"})) {
      const dest=join(source,path);mkdirSync(join(dest,".."),{recursive:true});writeFileSync(dest,content);
    }
    run(source,runtime,documents);
  } finally{rmSync(root,{recursive:true,force:true});}
}
test("Windows install copies the adapter without privileged symlinks, and updates retain backups",()=>fixture((source,runtime,docs)=>{
  const first=installWindows(source,runtime,docs);
  expect(first.backups).toHaveLength(0);expect(readFileSync(join(first.adapter,"__init__.py"),"utf8")).toContain("ActionPlugin");
  expect(readFileSync(join(runtime,"dimension-link.exe"),"utf8")).toBe("worker");
  expect(()=>installWindows(source,runtime,docs)).toThrow("Already installed");
  writeFileSync(join(source,"dimension-link.exe"),"new worker");
  const second=installWindows(source,runtime,docs,true);expect(second.backups).toHaveLength(2);
  expect(second.backups[1]).toContain("plugin-backups");expect(second.backups[1]).not.toContain("scripting/plugins");
  expect(readFileSync(join(second.backups[0],"dimension-link.exe"),"utf8")).toBe("worker");
  expect(readFileSync(join(runtime,"dimension-link.exe"),"utf8")).toBe("new worker");
}));
test("Windows install refuses foreign folders before replacing any runtime files",()=>fixture((source,runtime,docs)=>{
  const first=installWindows(source,runtime,docs);
  writeFileSync(join(first.adapter,"__init__.py"),"foreign plugin");
  expect(()=>installWindows(source,runtime,docs,true)).toThrow("foreign");
  expect(readFileSync(join(runtime,"dimension-link.exe"),"utf8")).toBe("worker");
  expect(readFileSync(join(first.adapter,"__init__.py"),"utf8")).toBe("foreign plugin");
}));
test("Windows package cannot install without its transport DLL",()=>fixture((source,runtime,docs)=>{
  rmSync(join(source,"lib/nng.dll"));expect(()=>installWindows(source,runtime,docs)).toThrow("nng.dll");expect(existsSync(runtime)).toBe(false);
}));
