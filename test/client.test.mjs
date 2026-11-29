import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

function fixture({ writable = true, accepted = true, reject = false, backendAvailable=true, acceleration='cuda' } = {}) {
  let plugin
  let dictionaries
  const entries = []
  const writes = []
  const state = { status: 'ready', writable, value: { backend:'llama.cpp',acceleration, disableCudaGraphs: false, openConsole: true } }
  const form = {
    getSnapshot: () => state,
    subscribe: () => () => {},
    async set(field, value) {
      writes.push([field, value])
      if (reject) throw new Error('offline')
      if (accepted) state.value[field] = value
      return accepted
    },
  }
  // Pure component rendering; these tests do not start DSH or a model.
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useSyncExternalStore: (_subscribe, get) => get(),
    useState: (initial) => [initial, () => {}],
  }
  vm.runInNewContext(readFileSync(new URL('../src/client.js', import.meta.url), 'utf8'), {
    window: { __ModuleLoader__: { load: (entry) => { plugin = entry.factory((name) => {
      assert.equal(name, 'react')
      return React
    }) } } },
  })
  const ctx = {
    parallel: async (_name, request) => backendAvailable && request.add({id:'llama.cpp',capabilities:{cudaGraphs:true,tokenCount:true,imagePricing:true,pngCompatibility:true}}),
    on:()=>()=>{},
    effect: (factory) => factory(),
    locale: { register: (_ns, copy) => { dictionaries = copy; return () => {} } },
    configForms: {
      get: (entry) => { assert.equal(entry, 'local-model-manager'); return form },
      whileServed: (_entries, register) => register(),
    },
    slots: {
      inject: (_name, factory) => factory(),
      register: (options, Component) => { entries.push({ options, Component }); return () => {} },
    },
  }
  plugin.apply(ctx)
  const render = () => entries[0].Component({ ...entries[0].options.inject(), t: (key) => dictionaries.en[key], view: 'page' })
  const controls = () => render().children.filter(child => child?.type === 'label').flatMap(child => child.children).filter(child => ['input','textarea','select'].includes(child?.type))
  const allInputs = () => { const order=['outputTokenReserve','outputTokenCeiling'];return controls().filter(x=>x.type==='input').sort((a,b)=>{const aa=String(a.props.key||'').split(':')[0],bb=String(b.props.key||'').split(':')[0];return (order.indexOf(aa)<0?10:order.indexOf(aa))-(order.indexOf(bb)<0?10:order.indexOf(bb))}) }
  const inputs = () => {const labels=['Enable CUDA graphs','Open diagnostic window','Release images after description','Dynamic output token limit','Summarise without reasoning','Compaction output: 10% of context','Send WebP images as PNG'];return labels.map(label=>render().children.find(child=>child?.type==='label'&&child.children[1]===label)?.children[0])}
  return { entries, inputs, allInputs, controls, writes, state, render, control:field=>render().children.find(x=>x?.type==='label'&&x.props.key===field)?.children.find(x=>['input','textarea','select'].includes(x?.type)) }
}

test('launch controls are registered on bundle and row configuration pages', async () => {
  const f = fixture(); await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(f.entries.map(entry => [entry.options.name, entry.options.key]), [
    ['plugins.bundle.config', '@martin/dsh-local-model-manager'],
    ['plugins.row.config', '@martin/dsh-local-model-manager#local-model-manager'],
  ])
  assert.equal(f.inputs()[0].props.checked, true)
  assert.equal(f.inputs()[1].props.checked, true)
})

test('positive graphs toggle saves the inverse existing config without restarting a model', async () => {
  const f = fixture(); await new Promise(resolve=>setImmediate(resolve))
  await f.inputs()[0].props.onChange({ target: { checked: false } })
  assert.deepEqual(f.writes, [['disableCudaGraphs', true]])
  assert.equal(f.inputs()[0].props.checked, false)
  await f.inputs()[0].props.onChange({ target: { checked: true } })
  assert.deepEqual(f.writes[1], ['disableCudaGraphs', false])
})

test('console toggle saves independently of graph and voice settings', async () => {
  const f = fixture(); await new Promise(resolve=>setImmediate(resolve))
  await f.inputs()[1].props.onChange({ target: { checked: false } })
  assert.deepEqual(f.writes, [['openConsole', false]])
  assert.equal(f.state.value.disableCudaGraphs, false)
})

test('image release defaults off and saves independently of model launch settings', async () => {
  const f = fixture(); await new Promise(resolve=>setImmediate(resolve))
  assert.equal(f.inputs()[2].props.checked, false)
  await f.inputs()[2].props.onChange({ target: { checked: true } })
  assert.deepEqual(f.writes, [['offloadDescribedImages', true]])
  assert.equal(f.inputs()[2].props.checked, true)
  assert.equal(f.state.value.disableCudaGraphs, false)
  assert.equal(f.state.value.openConsole, true)
})

test('read-only connections disable both controls and cannot write', async () => {
  const f = fixture({ writable: false })
  for (const input of f.inputs()) {
    assert.equal(input.props.disabled, true)
    await input.props.onChange({ target: { checked: false } })
  }
  assert.deepEqual(f.writes, [])
})

test('dynamic output toggles live and numeric fields save or restore accepted values', async () => {
  const f = fixture(); await new Promise(resolve=>setImmediate(resolve))
  assert.equal(f.inputs()[3].props.checked, false)
  await f.inputs()[3].props.onChange({ target: { checked: true } })
  const numbers = f.allInputs().filter(input => input.props.type === 'number')
  const reserve = { value: '4096' }
  await numbers.find(x=>String(x.props.key).startsWith('outputTokenReserve:')).props.onBlur({ currentTarget: reserve })
  assert.deepEqual(f.writes, [['dynamicOutputTokens', true], ['outputTokenReserve', 4096]])
  reserve.value = '-1'
  await numbers.find(x=>String(x.props.key).startsWith('outputTokenReserve:')).props.onBlur({ currentTarget: reserve })
  assert.equal(reserve.value, '4096')
  assert.equal(f.writes.length, 2)
  const refused = fixture({ accepted: false })
  const ceiling = { value: '32000' }
  await refused.allInputs().find(x=>String(x.props.key).startsWith('outputTokenCeiling:')).props.onBlur({ currentTarget: ceiling })
  assert.equal(ceiling.value, '65536')
})

test('refused and failed writes continue showing accepted graph settings', async () => {
  for (const options of [{ accepted: false }, { reject: true }]) {
    const f = fixture(options); await new Promise(resolve=>setImmediate(resolve))
    await f.inputs()[0].props.onChange({ target: { checked: false } })
    assert.equal(f.inputs()[0].props.checked, true)
  }
})

test('non-thinking compaction is an independent live opt-in', async () => {
  const f = fixture(); await new Promise(resolve=>setImmediate(resolve))
  assert.equal(f.inputs()[4].props.checked, false)
  await f.inputs()[4].props.onChange({ target: { checked: true } })
  assert.deepEqual(f.writes, [['compactWithoutThinking', true]])
})

test('10% compaction budget defaults off and saves independently of reasoning', async () => {
  const f = fixture(); await new Promise(resolve=>setImmediate(resolve))
  assert.equal(f.inputs()[5].props.checked, false)
  await f.inputs()[5].props.onChange({ target: { checked: true } })
  assert.deepEqual(f.writes, [['compactionTenPercent', true]])
  assert.notEqual(f.state.value.compactWithoutThinking, true)
})

test('PNG compatibility defaults off and saves without changing compaction or output settings', async () => {
  const f = fixture(); await new Promise(resolve=>setImmediate(resolve))
  assert.equal(f.inputs()[6].props.checked, false)
  await f.inputs()[6].props.onChange({ target: { checked: true } })
  assert.deepEqual(f.writes, [['pngImageCompatibility', true]])
})


test('launch paths and JSON arguments are visible and editable; invalid JSON never writes',async()=>{
  const f=fixture();await new Promise(r=>setImmediate(r))
  assert.ok(f.control('startScript'));assert.ok(f.control('stopScript'));assert.ok(f.control('modelProfiles'))
  await f.control('startScript').props.onBlur({currentTarget:{value:'C:/models/start.ps1'}})
  await f.control('startArgs').props.onBlur({currentTarget:{value:'["-m","{modelPath}"]'}})
  const before=f.writes.length;await f.control('startArgs').props.onBlur({currentTarget:{value:'not JSON'}})
  assert.equal(f.writes.length,before);assert.deepEqual(f.writes[0],['startScript','C:/models/start.ps1'])
})

test('CUDA controls are disabled for missing backends and non-CUDA acceleration',async()=>{
  for(const options of [{backendAvailable:false},{acceleration:'cpu'}]){
    const f=fixture(options);await new Promise(r=>setImmediate(r));assert.equal(f.inputs()[0].props.disabled,true)
    await f.inputs()[0].props.onChange({target:{checked:false}});assert.deepEqual(f.writes,[])
  }
})

test('automatic descriptions and native image pricing have independent controls',async()=>{
  const f=fixture();await new Promise(r=>setImmediate(r))
  assert.equal(f.control('automaticImageDescriptions').props.checked,false)
  await f.control('imageAwareRetention').props.onChange({target:{checked:true}})
  assert.equal(f.state.value.offloadDescribedImages,undefined)
  assert.equal(f.state.value.automaticImageDescriptions,undefined)
})
