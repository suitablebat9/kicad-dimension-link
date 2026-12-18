import {cpSync,existsSync,mkdirSync,chmodSync} from 'node:fs';import {homedir} from 'node:os';import {resolve,join} from 'node:path';
if(process.platform!=='darwin')throw Error('This installer currently supports macOS. See README for other platforms.');
const src=resolve(import.meta.dir,'../dist/dimension-link');if(!existsSync(join(src,'dimension-link')))throw Error('Run bun run build first.');
const parent=join(homedir(),'Documents/KiCad/10.0/plugins'),dest=join(parent,'org.dimensionlink.kicad');
if(existsSync(dest))throw Error('A plugin already exists at '+dest+'. Move it aside before installing to avoid overwriting an existing installation.');
mkdirSync(parent,{recursive:true});cpSync(src,dest,{recursive:true,errorOnExist:true,force:false});chmodSync(join(dest,'dimension-link'),0o755);
console.log('Installed '+dest+'\nEnable Preferences → Plugins → Enable KiCad API, then restart the PCB Editor.');
