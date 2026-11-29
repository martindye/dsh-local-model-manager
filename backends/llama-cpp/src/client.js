window.__ModuleLoader__.load({
  id: '@martin/dsh-model-backend-llama-cpp',
  factory: () => ({
    apply(ctx) {
      ctx.on('model-manager/backend-descriptors', request => request.add({ id: 'llama.cpp', label: 'llama.cpp', capabilities: { cudaGraphs: true, tokenCount: true, imagePricing: true, pngCompatibility: true } }))
      ctx.emit('model-manager/backends-updated')
      ctx.effect(() => () => ctx.emit('model-manager/backends-updated'))
    },
  }),
})
