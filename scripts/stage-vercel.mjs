import {mkdirSync,cpSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const resolve=(relative)=>fileURLToPath(new URL(relative,import.meta.url));
mkdirSync(resolve('../public'),{recursive:true});
cpSync(resolve('../apps/web/dist'),resolve('../public'),{recursive:true});
