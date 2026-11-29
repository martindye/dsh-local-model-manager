import assert from 'node:assert/strict'
import {readFileSync,existsSync,readdirSync} from 'node:fs'
import {resolve,relative,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'

const root=resolve(fileURLToPath(new URL('..',import.meta.url)))
const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'))
assert.match(pkg.name,/^@martindye\/dsh-[a-z0-9-]+$/)
assert.notEqual(pkg.private,true)
assert.equal(pkg.publishConfig?.access,'public')
assert.equal(pkg.publishConfig?.registry,'https://registry.npmjs.org/')
assert.equal(pkg.license,'MIT')
assert.ok(pkg.author&&pkg.description&&pkg.repository?.url&&pkg.homepage&&pkg.bugs?.url)
assert.equal(pkg.engines.node,'^22.19.0 || >=24.0.0')
for(const group of ['dependencies','optionalDependencies','peerDependencies'])for(const [name,version]of Object.entries(pkg[group]||{})){
  assert.equal(typeof version,'string',name)
  assert.ok(!/^(?:file:|link:|workspace:|https?:|git\+|\.\.?\/)/.test(version),`Non-registry runtime dependency: ${name}`)
}
assert.ok(!pkg.scripts.install&&!pkg.scripts.postinstall,'No package-owned installation hook expected')
function entry(path){
  const full=resolve(root,path);assert.ok(!relative(root,full).startsWith('..'))
  assert.ok(existsSync(full),`Missing entry: ${path}`)
}
entry(pkg.main)
for(const target of Object.values(pkg.exports||{})){
  if(typeof target==='string')entry(target)
  else for(const path of Object.values(target))entry(path)
}
entry(pkg.dsh.bundle.patch)
for(const name of ['README.md','LICENSE','CHANGELOG.md',...pkg.files])entry(name)
assert.ok(pkg.files.includes('src')&&pkg.files.includes('cordis.patch.yml'))
assert.ok(!pkg.files.some(x=>['.git','.npmrc','node_modules','test','backends','logs'].includes(x)))
for(const name of readdirSync(join(root,'src')))if(/\.(?:mjs|js)$/.test(name)){
  const result=spawnSync(process.execPath,['--check',join(root,'src',name)],{encoding:'utf8',windowsHide:true})
  assert.equal(result.status,0,result.stderr)
}
const patch=readFileSync(join(root,pkg.dsh.bundle.patch),'utf8')
assert.ok(patch.includes(pkg.name),'Bundle must reference its public npm identity')
console.log(`PASS npm metadata, runtime entries, syntax, dependency protocols and bundle identity: ${pkg.name}@${pkg.version}`)
