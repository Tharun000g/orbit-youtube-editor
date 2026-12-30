import {readdirSync,copyFileSync,mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
for(const dir of ['src','server','tests']){
 mkdirSync(dir,{recursive:true})
 for(const f of readdirSync('.'))if(f.startsWith(dir+'-'))copyFileSync(f,dir+'/'+f.slice(dir.length+1))
}
execFileSync('tar',['-xzf','media.tar.gz'])
