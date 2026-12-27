import assert from 'node:assert/strict'
import {readFileSync, readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
const read = path => readFileSync(new URL('../'+path, import.meta.url),'utf8')
const dir = 'docs/design/'
const frames = JSON.parse(read(dir+'frames.json'))
assert.equal(frames.length,11)
assert.equal(new Set(frames.map(f=>f.source)).size,11)
assert.deepEqual(frames.map(f=>f.file.slice(7)).sort(),readdirSync(new URL('../docs/design/frames/',import.meta.url)).sort())
for(const f of frames) {
  const svg=read(dir+f.file)
  assert.equal(createHash('sha256').update(svg).digest('hex'),f.sha256,f.file)
  assert.ok(svg.includes('viewBox="0 0 '+f.width+' '+f.height+'"'),f.file)
  assert.ok(read(dir+'index.html').includes(f.file))
}
const coverage=read(dir+'README.md')
const routes=read('SUBTOTAL.md').split('## Routes\n')[1].split('**Navigation')[0].split('\n').filter(line=>/^\| [A-Z]/.test(line)&& !line.startsWith('| ID')).map(line=>line.split('|')[2].trim())
assert.equal(routes.length,9)
for(const route of routes) assert.ok(coverage.includes('| '+route+' |'),route)
for(const width of [375,455,851,1280]) assert.ok(coverage.includes('| '+width+' ×'))
console.log('PASS 11 SVGs, 9 route cases, 4 comparison widths')
for(const [key,today,count] of [['demo','2026-12-27',6],['single','2026-12-28',1]]) {
  const data=JSON.parse(read('tests/fixtures/'+key+'.json'))
  assert.equal(data.today,today)
  assert.equal(data.plans.length,count)
  const first=key==='demo'?6:11
  const history=Array(12-first).fill(0)
  let annual=0,elapsed=0,remaining=0,next30=0
  for(const p of data.plans) {
    const rate=date=>p.prices.filter(x=>x.start<=date).at(-1).minor
    if(!p.trial) annual+=rate(today)*(p.cycle==='yearly'?1:12)
    for(let m=first;m<=12;m++){
      const day=Math.min(Number(p.anchor.slice(-2)),new Date(Date.UTC(2026,m+1,0)).getUTCDate())
      const date=new Date(Date.UTC(2026,m,day)).toISOString().slice(0,10)
      if(date<p.anchor || (p.cycle==='yearly' && date!==p.anchor)) continue
      const amount=rate(date)
      if(m<12) history[m-first]+=amount
      if(m===11) { if(date<today)elapsed+=amount; else remaining+=amount }
      const delta=(Date.parse(date)-Date.parse(today))/86400000
      if(delta>=0 && delta<30) next30+=amount
    }
  }
  assert.deepEqual({elapsed,remaining,next30,annual,monthly:Math.round(annual/12),history},data.expectedMinor)
  assert.equal(history.reduce((a,b)=>a+b),key==='demo'?24582:1199)
  console.log('PASS',key,today,'next 30 days $'+(next30/100).toFixed(2))
}

// Exercise the offline gallery's controls without requiring a browser.
import {runInNewContext} from 'node:vm'
const select={selectedIndex:0,options:[],add(o){this.options.push(o)}}
const image={parentNode:{scrollTo(){}},classList:{toggle(){return this.active=!this.active}}}
const controls={select,img:image,button:{},p:{}}
const script=read(dir+'index.html').split('<script>')[1].split('</script>')[0]
runInNewContext(script,{document:{querySelector:key=>controls[key]},Option:class{}})
assert.equal(select.options.length,11)
for(const [i,f] of frames.entries()){
  select.selectedIndex=i
  select.onchange()
  assert.equal(image.src,f.file)
  assert.ok(controls.p.textContent.includes(f.note))
}
controls.button.onclick()
assert.equal(controls.button.textContent,'Fit width')
controls.button.onclick()
assert.equal(controls.button.textContent,'Native width')
console.log('PASS gallery controls (simulated DOM)')
