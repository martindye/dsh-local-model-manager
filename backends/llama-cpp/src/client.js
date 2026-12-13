window.__ModuleLoader__.load({
  id:'@martindye/dsh-model-backend-llama-cpp',
  factory:require=>{
    const React=require('react'),h=React.createElement,PACKAGE='@martindye/dsh-model-backend-llama-cpp',ENTRY='model-backend-llama-cpp'
    const copy={
      title:'MTP and GPU memory',enableMtp:'Use embedded multi-token prediction (MTP)',
      detail:'Available for compatible models and llama.cpp builds. The context limit is calculated from the extra weights, draft cache, rollback state and compute buffers, keeping the predicted GPU allocation within the original context’s memory budget.',
      applies:'Saved immediately; applies at the next managed model request, which can reload the model. Compaction and output budgeting use the calculated limit. Turning MTP off restores the original configured context.',
      boundary:'Language-model allocation estimates only. The unchanged vision projector, driver memory, graph captures and other GPU users are outside this comparison. Values use decimal MB/GB.',
      estimates:'Running configuration',pending:'No memory estimate is available for the currently running configuration.',
      advanced:'Memory estimator setup',memoryEstimatorCommand:'Version-matched memory estimator executable',memoryLibraryDirectory:'llama.cpp library directory',
      memoryProfile:'Memory profile matching the startup script (JSON)',memoryProfiles:'Per-model memory profile overrides (JSON)',mtpDraftTokens:'Maximum draft tokens',
      setup:'Build the supplied no-allocation estimator against your installed llama.cpp version, then set its executable and matching libraries. The memory profile must match the launcher’s cache types, batch sizes, GPU placement and GGML/TURBO environment controls. Direct executable arguments override matching profile fields.',
      readOnly:'These settings are read-only.',saving:'Saving…',saved:'Saved for the next model request.',failed:'Could not save; accepted settings are shown.',invalid:'Enter a valid value.',
    }
    const styles='.lcpp-options{min-width:0;max-width:960px}.lcpp-setting{display:grid;gap:8px;margin:20px 0}.lcpp-toggle{display:flex;align-items:flex-start;gap:10px}.lcpp-toggle input{flex:none;width:17px;height:17px;margin-top:2px}.lcpp-field{display:grid;gap:7px;margin:16px 0;min-width:0}.lcpp-field input,.lcpp-field textarea{box-sizing:border-box;min-width:0;width:100%;padding:10px;border:1px solid var(--dsw-alias-border-l3,#ccc);border-radius:8px;background:var(--dsw-alias-bg-layer-1,Canvas);color:inherit;font:inherit}.lcpp-field textarea{min-height:160px;resize:vertical;font-family:monospace;font-size:12px}.lcpp-help{font-size:13px;line-height:1.6;color:var(--dsw-alias-label-tertiary,#666);overflow-wrap:anywhere}.lcpp-plan{margin:16px 0;padding:12px 14px;border:1px solid var(--dsw-alias-border-l3,#ccc);border-radius:8px;overflow-wrap:anywhere}.lcpp-options details{margin-top:24px}.lcpp-options summary{cursor:pointer;font-weight:500}.lcpp-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin:12px 0 18px}.lcpp-metrics>div{display:grid;gap:5px;min-width:0;padding:10px;background:var(--dsw-alias-bg-layer-2,#f3f5f8);border-radius:8px}.lcpp-metrics span,.lcpp-metrics small{font-size:12px;line-height:1.5;overflow-wrap:anywhere}.lcpp-metrics strong{font-size:18px}.lcpp-swatch{display:inline-block;width:10px;height:10px;border-radius:2px;flex:none;margin-right:5px}.lcpp-chart{margin:24px 0 8px;min-width:0}.lcpp-chart figcaption{font-size:13px;margin-bottom:16px;overflow-wrap:anywhere}.lcpp-scenario{margin:15px 0}.lcpp-bar-label{display:flex;align-items:baseline;justify-content:space-between;gap:12px;font-size:12px;line-height:1.5;margin-bottom:6px}.lcpp-bar-label span{min-width:0}.lcpp-bar-label strong{flex:none}.lcpp-track{position:relative;display:flex;height:22px;background:var(--dsw-alias-bg-layer-3,#e5e7eb);border-radius:3px;max-width:100%}.lcpp-segment{display:block;flex:none;height:100%}.lcpp-budget-marker{position:absolute;top:-4px;bottom:-4px;width:0;border-left:2px dashed var(--dsw-alias-label-primary,#111);transform:translateX(-1px);pointer-events:none}.lcpp-budget-note{font-size:11px!important}.lcpp-table-wrap{max-width:100%;min-width:0;overflow:auto;margin-top:16px;border:1px solid var(--dsw-alias-border-l3,#ddd);border-radius:6px}.lcpp-table{border-collapse:collapse;width:100%;font-size:12px;white-space:nowrap}.lcpp-table caption{text-align:left;padding:10px;font-weight:600}.lcpp-table th,.lcpp-table td{text-align:right;padding:9px 10px;border-top:1px solid var(--dsw-alias-border-l3,#ddd)}.lcpp-table th:first-child{text-align:left}.lcpp-table th{font-weight:500}.lcpp-plan h4{margin:0;font-size:16px;overflow-wrap:anywhere}@media(max-width:480px){.lcpp-plan{padding:12px!important}.lcpp-bar-label{font-size:11px}.lcpp-metrics{grid-template-columns:minmax(0,1fr)}}'
    const categories=[
      ['weightsBytes','Model weights','#2563eb'],
      ['cacheBytes','Main cache and rollback','#0891b2'],
      ['draftCacheBytes','MTP draft cache','#8b5cf6'],
      ['computeBytes','Main compute buffers','#d97706'],
      ['draftComputeBytes','MTP compute buffers','#e11d48'],
    ]
    const bytes=value=>value>=1000000000?(value/1000000000).toFixed(2)+' GB':(value/1000000).toFixed(1)+' MB'
    const sum=row=>categories.reduce((value,[key])=>value+(row?.[key]??0),0)
    const empty=id=>Object.fromEntries([['id',id],...categories.map(([key])=>[key,0])])
    function MemoryPlan({plan}){
      const scenarios=[['selected',plan.headroom?.mode==='none' ? 'Running configuration, MTP off for GPU headroom' : 'Running configuration, MTP on',plan.contextTokens]]
      const devices=[...new Set(scenarios.flatMap(([key])=>(plan.usage?.[key]??[]).map(row=>row.id)))]
      const charts=devices.map(id=>{
        const rows=scenarios.map(([key,label,tokens])=>({key,label,tokens,usage:plan.usage[key].find(row=>row.id===id)??empty(id)}))
        const scale=Math.max(1,...rows.map(row=>sum(row.usage)))
        return h('figure',{className:'lcpp-chart',key:id},
          h('figcaption',null,h('strong',null,id)),
          ...rows.map(row=>h('div',{className:'lcpp-scenario',key:row.key},
            h('div',{className:'lcpp-bar-label'},h('span',null,row.label+' · '+row.tokens.toLocaleString()+' tokens'),h('strong',null,bytes(sum(row.usage)))),
            h('div',{className:'lcpp-track',role:'img','aria-label':row.label+': '+categories.map(([key,label])=>label+' '+bytes(row.usage[key])).join(', ')},
              ...categories.map(([key,label,colour])=>h('span',{key,className:'lcpp-segment',title:label+': '+bytes(row.usage[key])+' ('+row.usage[key].toLocaleString()+' bytes)',style:{width:(row.usage[key]/scale*100)+'%',backgroundColor:colour}}))))),
          h('div',{className:'lcpp-table-wrap',tabIndex:0,role:'region','aria-label':id+' memory allocation values'},
            h('table',{className:'lcpp-table'},h('caption',null,id+' allocation by usage'),
              h('thead',null,h('tr',null,h('th',null,'Configuration'),...categories.map(([key,label,colour])=>h('th',{key},h('span',{className:'lcpp-swatch',style:{backgroundColor:colour}}),label)),h('th',null,'Total'))),
              h('tbody',null,...rows.map(row=>h('tr',{key:row.key},h('th',{scope:'row'},row.label),...categories.map(([key])=>h('td',{key,title:row.usage[key].toLocaleString()+' bytes'},bytes(row.usage[key]))),h('td',null,bytes(sum(row.usage)))))))))
      })
      return h('article',{className:'lcpp-plan'},
        h('h4',null,plan.modelId||'Default model'),
        h('div',{className:'lcpp-metrics'},
          h('div',null,h('span',null,'Context limit'),h('strong',null,plan.contextTokens.toLocaleString())),
          h('div',null,h('span',null,'Extra MTP tensors'),h('strong',null,bytes(plan.tensorBytes)),h('small',null,(plan.tensorBytes/1048576).toFixed(1)+' MiB · '+plan.tensorBytes.toLocaleString()+' bytes')),
          h('div',null,h('span',null,'Estimated GPU allocation'),h('strong',null,bytes((plan.usage?.selected??[]).reduce((total,row)=>total+sum(row),0))),h('small',null,'Weights, caches, rollback and compute'))),
        plan.headroom && h('p',{className:'lcpp-help'},'Free memory target '+plan.headroom.reserveMiB+' MiB. Estimated after launch '+plan.headroom.projectedMiB+' MiB. '+
          (plan.headroom.live ? 'Last sample '+plan.headroom.live.freeMiB+' MiB free.' : 'Waiting for a live sample.')),
        plan.headroom?.live?.low && h('p',{role:'status'},'Free GPU memory is below target. The running request will continue unchanged.'),
        charts.length?charts:h('p',{className:'lcpp-help'},'This configuration has no GPU allocation; the context is retained.'))
    }
    function Options({form,t}){
      const state=React.useSyncExternalStore(listener=>form.subscribe(listener),()=>form.getSnapshot(),()=>form.getSnapshot())
      const [report,setReport]=React.useState(null),[notice,setNotice]=React.useState(''),[busy,setBusy]=React.useState(false)
      React.useEffect(()=>{
        let live=true;const controller=new AbortController()
        const poll=async()=>{try{const response=await fetch('/api/model-backend-llama-cpp/memory',{credentials:'same-origin',cache:'no-store',signal:controller.signal});if(response.ok&&live)setReport(await response.json())}catch{}}
        void poll();const timer=setInterval(()=>{void poll()},2000)
        return()=>{live=false;clearInterval(timer);controller.abort()}
      },[])
      if(state.status!=='ready')return h('p',null,'Loading llama.cpp settings…')
      const disabled=busy||!state.writable
      const save=async(field,value)=>{if(disabled)return;setBusy(true);setNotice('saving');try{setNotice(await form.set(field,value)?'saved':'failed')}catch{setNotice('failed')}finally{setBusy(false)}}
      const input=(field,json=false)=>h('label',{className:'lcpp-field',key:field},t(field),h(json?'textarea':'input',{
        name:field,type:json?undefined:'text',disabled,key:field+':'+JSON.stringify(state.value[field]),defaultValue:json?JSON.stringify(state.value[field]??{},null,2):state.value[field]??'',
        onBlur:async event=>{const node=event.currentTarget;let value=node.value;if(json){try{value=JSON.parse(value);if(!value||typeof value!=='object'||Array.isArray(value))throw new Error()}catch{setNotice('invalid');return}}await save(field,value);node.value=json?JSON.stringify(form.getSnapshot().value[field]??{},null,2):form.getSnapshot().value[field]??''},
      }))
      return h('section',{className:'lcpp-options','aria-label':t('title')},h('style',null,styles),h('h3',null,t('title')),
        h('div',{className:'lcpp-setting'},h('label',{className:'lcpp-toggle'},h('input',{name:'enableMtp',type:'checkbox',checked:state.value.enableMtp===true,disabled,onChange:event=>save('enableMtp',event.target.checked)}),h('span',null,t('enableMtp'))),h('p',{className:'lcpp-help'},t('detail')),h('p',{className:'lcpp-help'},t('applies'))),
        ...[['gpuReserveMiB','Free GPU memory target (MiB, 0 disables)'],['gpuOverheadMiB','Vision and runtime overhead (MiB)']].map(([field,label]) =>
          h('label',{className:'lcpp-field',key:field},label,h('input',{name:field,type:'number',min:0,max:1048576,step:1,disabled,defaultValue:state.value[field]??0,
            onBlur:async event=>{const node=event.currentTarget,value=Number(node.value)
              if(Number.isSafeInteger(value)&&value>=0&&value<=1048576&&node.value.trim())await save(field,value)
              else setNotice('invalid')
              node.value=String(form.getSnapshot().value[field]??0)}}))),
        h('p',{className:'lcpp-help'},'Single NVIDIA GPU, managed MTP only. At launch the backend can omit draft prediction to keep space for other apps at the same context size. This is a target, not an exclusive allocation. Live samples never interrupt a request.'),
        h('h4',null,t('estimates')),
        report?.error&&state.value.enableMtp===true&&h('p',{role:'alert'},report.error),
        report?.plans?.length?report.plans.map(plan=>h(MemoryPlan,{key:plan.modelId+':'+plan.baseContextTokens,plan})):h('p',{className:'lcpp-help'},t('pending')),
        h('p',{className:'lcpp-help'},t('boundary')),
        h('details',null,h('summary',null,t('advanced')),h('p',{className:'lcpp-help'},t('setup')),
          input('memoryEstimatorCommand'),input('memoryLibraryDirectory'),input('memoryProfile',true),input('memoryProfiles',true),
          h('label',{className:'lcpp-field'},t('mtpDraftTokens'),h('input',{name:'mtpDraftTokens',type:'number',min:1,max:16,step:1,disabled,defaultValue:state.value.mtpDraftTokens??2,onBlur:async event=>{const node=event.currentTarget,value=Number(node.value);if(Number.isSafeInteger(value)&&value>=1&&value<=16&&node.value.trim())await save('mtpDraftTokens',value);else setNotice('invalid');node.value=String(form.getSnapshot().value.mtpDraftTokens??2)}}))),
        !state.writable&&h('p',null,t('readOnly')),notice&&h('p',{role:notice==='failed'?'alert':'status'},t(notice)))
    }
    return {inject:['slots','locale','configForms'],apply(ctx){
      ctx.on('model-manager/backend-descriptors',request=>request.add({id:'llama.cpp',label:'llama.cpp',capabilities:{cudaGraphs:true,tokenCount:true,imagePricing:true,pngCompatibility:true,mtp:true}}))
      ctx.emit('model-manager/backends-updated');ctx.effect(()=>()=>ctx.emit('model-manager/backends-updated'))
      ctx.effect(()=>ctx.locale.register('martin.llamaCppMemory',{en:copy,zh:copy}))
      const form=ctx.configForms.get(ENTRY)
      ctx.effect(()=>ctx.configForms.whileServed([ENTRY],()=>{
        const register=(name,key)=>ctx.slots.inject(name,()=>ctx.slots.register({name,key,locale:'martin.llamaCppMemory',inject:()=>({form})},Options))
        const dispose=[register('plugins.bundle.config',PACKAGE),register('plugins.row.config',PACKAGE+'#'+ENTRY)]
        return()=>{for(const undo of dispose)undo()}
      }))
    }}
  },
})
