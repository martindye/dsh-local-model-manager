const value=(config,key)=>typeof config[key]?.get==='function'?config[key].get():config[key]

/** Coordinate optional pressure pruning with the following full compaction.
 * Explicit/manual/overflow calls outside the pre-step chain keep their original behaviour.
 */
export function installCacheAwarePruning(ctx,config,log=()=>{}) {
  const wrappers=new Map();let disposed=false
  ctx.on('agent/pre-step',async({agent},next)=>{
    if(disposed||value(config,'cacheAwarePruning')!==true)return next()
    const traced=agent.ctx?.get?.('toolResultPruner')
    const pruner=traced?.[Symbol.for('cordis.original')]||traced
    const meter=agent.ctx?.get?.('tokenMeter')
    if(!pruner||!meter||typeof pruner.pruneSession!=='function')return next()
    let owner=wrappers.get(pruner)
    if(!owner) {
      const original=pruner.pruneSession,descriptor=Object.getOwnPropertyDescriptor(pruner,'pruneSession'),active=new Set()
      const wrapped=function(session){
        if(!disposed&&active.has(session)&&value(config,'cacheAwarePruning')===true) {
          let savings=0
          for(const seq of session.surface.nodes) {
            const event=session.eventAt(seq);if(event.type!=='tool/result')continue
            const message=session.deriveEventMessage(event),content=pruner.pruneContent(message.content)
            if(content)savings+=Math.max(0,meter.estimateMessage(message)-meter.estimateMessage({...message,content}))
          }
          if(savings>0&&savings<(value(config,'minimumPruneSavings')||8192)) {
            log(`Cache-aware pruning: deferred ${savings} estimated tokens of small history edits to full compaction`)
            return {pruned:[],charsRemoved:0}
          }
        }
        return original.call(this,session)
      }
      owner={original,descriptor,active,wrapped};pruner.pruneSession=wrapped;wrappers.set(pruner,owner)
    }
    owner.active.add(agent.session)
    try{return await next()}finally{owner.active.delete(agent.session)}
  },{prepend:true})
  ctx.effect(()=>()=>{
    disposed=true
    for(const [pruner,owner]of wrappers)if(pruner.pruneSession===owner.wrapped){if(owner.descriptor)Object.defineProperty(pruner,'pruneSession',owner.descriptor);else delete pruner.pruneSession}
    wrappers.clear()
  },'model-manager: cache-aware pruning')
}
