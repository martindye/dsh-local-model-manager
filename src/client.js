/* DSH browser contribution, using its module table; no separate build required. */
window.__ModuleLoader__.load({
  id: '@martin/dsh-local-model-manager',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement
    const NS = 'martin.localModelManager'
    const PACKAGE = '@martin/dsh-local-model-manager'
    const ENTRY = 'local-model-manager'
    const en = {
      "backendSection": "Backend and connection",
      "backend": "Backend plugin",
      "external": "External OpenAI-compatible server",
      "missingBackend": "Selected backend is unavailable",
      "acceleration": "Server acceleration",
      "auto": "Unspecified",
      "cuda": "CUDA",
      "cpu": "CPU",
      "other": "Other",
      "targetHost": "Server host",
      "targetPort": "Server port",
      "targetProtocol": "Connection protocol",
      "launchSection": "Launch configuration",
      "manageServer": "Manage server startup and shutdown",
      "startScript": "Startup script",
      "stopScript": "Shutdown script",
      "startCommand": "Startup executable (overrides script)",
      "startArgs": "Startup arguments (JSON array)",
      "stopCommand": "Shutdown executable (overrides script)",
      "stopArgs": "Shutdown arguments (JSON array)",
      "commandCwd": "Working directory",
      "terminalCommand": "Terminal executable (Linux/macOS)",
      "terminalArgs": "Terminal arguments (JSON array)",
      "modelPath": "Model weights path",
      "projectorPath": "Vision projector path",
      "servedModel": "Server model alias",
      "defaultModel": "Default model profile",
      "defaultContextSize": "Fallback context size",
      "modelContexts": "Model context overrides (JSON object)",
      "modelProfiles": "Model profiles (JSON object)",
      "launchHelp": "Launch settings apply to future starts. Supply commands for your installation; shutdown must target only the intended server. Script mode passes the requested context to the script. Executable arguments support {modelPath}, {projectorPath}, {contextSize}, {model}, {servedModel}, {host} and {port}.",
      "imageSection": "Image memory",
      "imageAwareRetention": "Use backend image-token pricing for retention",
      "automaticImageDescriptions": "Automatically describe images before release",
      "automaticDetail": "Adds a description checkpoint through a vision model. Only a completed, saved description permits release. Descriptions can lose visual details; source files stay available. Extra inference and cache rebuilds can cost time.",
      "imageDescriptionProvider": "Description provider (blank uses current route)",
      "imageDescriptionModel": "Description model (blank uses current route)",
      "imageDescriptionMaxTokens": "Description output budget (includes reasoning)",
      "imageDescriptionMaxChars": "Maximum saved checkpoint characters",
      "imageDescriptionBatchSize": "Maximum images per checkpoint",
      "imageRetentionCount": "Recent images to keep for comparison",
      "imageReleaseTiming": "Automatic checkpoint timing",
      "immediate": "Before ordinary requests",
      "compaction": "Alongside compaction",
      "retentionHelp": "Compaction timing batches work at an existing history rewrite. Ordinary-request timing releases earlier but can rebuild the prompt cache more often. The image limit bounds each checkpoint; remaining images stay retained.",
      "cacheAwarePruning": "Coordinate small tool-result trims with compaction",
      "minimumPruneSavings": "Minimum estimated token saving for separate pruning",
      "pruneHelp": "Small trims defer to full compaction at the same pressure boundary. Larger trims and overflow recovery keep the existing pruning behaviour. Estimates do not guarantee a speedup.",
      "invalidJson": "Enter valid JSON of the required type.",
      "unsupported": "Requires a compatible installed backend.",
      "http:": "HTTP",
      "https:": "HTTPS",

      title: 'Model options',
      summary: 'Configure model launches, image release and dynamic output limits.',
      graphs: 'Enable CUDA graphs',
      graphsStatus: 'CUDA graph control is available for a compatible backend with CUDA selected.',
      graphsDetail: 'Choose the matching acceleration mode for your server build. This setting does not install CUDA or change the serving executable.',
      console: 'Open diagnostic window',
      imageOffload: 'Release images after description',
      imageOffloadDetail: 'Offer a manual describe-and-release action. Images are released only after the linked description is saved. Automatic descriptions and image-token accounting are independent options below.',
      imageOffloadApplies: 'Image release changes apply to subsequent steps without restarting the model.',
      pngCompatibility: 'Send WebP images as PNG',
      pngCompatibilityDetail: 'Default OFF. Convert inline WebP images to PNG before token counting and generation, without resizing or another lossy encode. This avoids the affected llama.cpp WebP/video fallback. Saved files and conversation history are unchanged. Animated WebP is rejected rather than silently losing frames.',
      dynamicOutput: 'Dynamic output token limit',
      compactWithoutThinking: 'Summarise without reasoning',
      compactionTenPercent: 'Compaction output: 10% of context',
      compactionTenPercentDetail: 'Default OFF. Give compaction a fixed 10% of the selected model’s context window, including reasoning and summary. Exempt from the normal safety reserve and maximum output setting. The actual context capacity is still enforced. Reasoning remains as selected unless “Summarise without reasoning” is also enabled.',
      compactWithoutThinkingDetail: 'Default OFF. For compaction calls only, select the model’s advertised reasoning OFF mode so the summary can use its output budget. Ordinary work keeps its selected reasoning mode. Requires a provider/model configured to support OFF.',
      dynamicOutputDetail: 'Default OFF. Count each complete chat request locally, then override its output limit with context minus prompt tokens and safety reserve, capped by the maximum below. Includes reasoning. If counting is unavailable, keep the configured limit. Saved model limits remain unchanged.',
      outputReserve: 'Safety reserve (tokens)',
      outputCeiling: 'Maximum output tokens',
      dynamicApplies: 'Changes apply to new chat requests. A request already waiting or generating keeps its original settings. DSH may still display its configured limit; the model-manager log records the effective limit.',
      invalidNumber: 'Enter a whole number within the allowed range.',
      applies: 'Changes are saved immediately and apply to the next model launch. The running model is left untouched.',
      loading: 'Loading model launch options…',
      unavailable: 'Model launch options are unavailable on this connection.',
      readOnly: 'These options are read-only on this connection.',
      saving: 'Saving…',
      saved: 'Saved for the next model launch.',
      savedLive: 'Saved. Applies to subsequent conversation steps.',
      failed: 'Could not save. The accepted settings are shown; try again.',
    }
    const zh = {
      "backendSection": "后端与连接",
      "backend": "后端插件",
      "external": "外部 OpenAI 兼容服务器",
      "missingBackend": "所选后端不可用",
      "acceleration": "服务器加速模式",
      "auto": "未指定",
      "cuda": "CUDA",
      "cpu": "CPU",
      "other": "其他",
      "targetHost": "服务器地址",
      "targetPort": "服务器端口",
      "targetProtocol": "连接协议",
      "launchSection": "启动配置",
      "manageServer": "管理服务器启动和关闭",
      "startScript": "启动脚本",
      "stopScript": "关闭脚本",
      "startCommand": "启动程序（优先于脚本）",
      "startArgs": "启动参数（JSON 数组）",
      "stopCommand": "关闭程序（优先于脚本）",
      "stopArgs": "关闭参数（JSON 数组）",
      "commandCwd": "工作目录",
      "terminalCommand": "终端程序（Linux/macOS）",
      "terminalArgs": "终端参数（JSON 数组）",
      "modelPath": "模型权重路径",
      "projectorPath": "视觉投影器路径",
      "servedModel": "服务器模型别名",
      "defaultModel": "默认模型配置",
      "defaultContextSize": "备用上下文容量",
      "modelContexts": "模型上下文覆盖（JSON 对象）",
      "modelProfiles": "模型配置（JSON 对象）",
      "launchHelp": "启动配置应用于未来启动。请提供适用于本机的命令；关闭命令只能停止目标服务器。脚本接收请求的上下文容量；程序参数支持 {modelPath}、{projectorPath}、{contextSize}、{model}、{servedModel}、{host} 和 {port}。",
      "imageSection": "图片内存",
      "imageAwareRetention": "使用后端视觉 token 计数选择保留历史",
      "automaticImageDescriptions": "释放前自动描述图片",
      "automaticDetail": "通过视觉模型生成描述，仅在完整描述保存后释放。描述可能丢失细节，原文件仍可读取。额外推理和缓存重建可能增加耗时。",
      "imageDescriptionProvider": "描述提供方（留空使用当前路由）",
      "imageDescriptionModel": "描述模型（留空使用当前路由）",
      "imageDescriptionMaxTokens": "描述输出预算（包含推理）",
      "imageDescriptionMaxChars": "保存描述的最大字符数",
      "imageDescriptionBatchSize": "每次描述的图片上限",
      "imageRetentionCount": "为比较保留的最新图片数",
      "imageReleaseTiming": "自动描述时机",
      "immediate": "普通请求之前",
      "compaction": "上下文压缩时",
      "retentionHelp": "压缩时批量处理可合并历史重写；普通请求前释放更早，但可能更频繁地重建缓存。每次处理受图片上限约束，其余图片保留。",
      "cacheAwarePruning": "将小幅工具结果裁剪与上下文压缩协调",
      "minimumPruneSavings": "单独裁剪所需的最小预估节省 token",
      "pruneHelp": "压力边界的小幅裁剪交由完整压缩处理；较大裁剪和溢出恢复保持原行为。预估不保证加速。",
      "invalidJson": "请输入所需类型的有效 JSON。",
      "unsupported": "需要兼容且已安装的后端。",
      "http:": "HTTP",
      "https:": "HTTPS",

      title: '模型选项',
      summary: '配置模型启动选项，以及描述后释放图片的可选功能。',
      graphs: '启用 CUDA 图',
      graphsStatus: '兼容后端且选择 CUDA 时可控制 CUDA 图。',
      graphsDetail: '选择与服务器构建匹配的加速模式；此选项不会安装 CUDA 或更换程序。',
      console: '打开诊断窗口',
      imageOffload: '描述后释放图片',
      imageOffloadDetail: '默认关闭。记录有用描述后释放图片，支持完整或不带前缀的图片哈希。本地 pi-ai 路由还会使用实测视觉 token 成本选择压缩时保留的历史。文件仍可重新读取。关闭后停止新释放并恢复原有保留计数；已记录的释放仍保留在历史中。',
      imageOffloadApplies: '图片释放设置在后续步骤中生效，无需重启模型。',
      pngCompatibility: '将 WebP 图片以 PNG 发送',
      pngCompatibilityDetail: '默认关闭。在计数和生成前将内嵌 WebP 转换为 PNG，不缩放或再次有损编码，以绕过有问题的 llama.cpp WebP 视频解码路径。不修改文件或会话历史，动画 WebP 会报错而不会静默丢帧。',
      dynamicOutput: '动态输出 token 上限',
      compactWithoutThinking: '不使用推理生成压缩摘要',
      compactionTenPercent: '压缩输出预算：上下文的 10%',
      compactionTenPercentDetail: '默认关闭。压缩的推理和摘要共使用模型上下文容量的 10%，不受普通安全预留或最大输出设置限制，仍遵守实际上下文容量。除非同时启用“不使用推理生成压缩摘要”，否则保持原推理设置。',
      compactWithoutThinkingDetail: '默认关闭。仅对上下文压缩调用选择模型声明的关闭推理模式，让输出预算用于摘要。普通任务保持原推理设置。提供方和模型需要配置关闭推理的支持。',
      dynamicOutputDetail: '默认关闭。在本地计算完整聊天请求的 token 数，以上下文容量减去提示词和安全预留，并应用下方的最大值。包含推理。无法计数时保留原配置上限，不修改模型的已保存设置。',
      outputReserve: '安全预留（token）',
      outputCeiling: '最大输出 token 数',
      dynamicApplies: '更改对新的聊天请求生效；已等待或生成的请求保留原设置。DSH 可能仍显示配置上限，模型管理器日志会记录实际生效的上限。',
      invalidNumber: '请输入允许范围内的整数。',
      applies: '更改会立即保存，并在下次模型启动时生效。当前运行的模型不受影响。',
      loading: '正在加载模型启动选项…',
      unavailable: '此连接无法使用模型启动选项。',
      readOnly: '此连接上的选项为只读。',
      saving: '正在保存…',
      saved: '已保存，将在下次模型启动时生效。',
      savedLive: '已保存，将在后续会话步骤中生效。',
      failed: '无法保存。显示的是已接受的设置，请重试。',
    }

    function LaunchOptions({ launchForm: form, backends, t, view }) {
      const state = React.useSyncExternalStore(
        (listener) => form.subscribe(listener),
        () => form.getSnapshot(),
        () => form.getSnapshot(),
      )
      const descriptors = React.useSyncExternalStore(backends.subscribe, backends.get, backends.get)
      const backend = descriptors.find(x => x.id === (state.value?.backend || 'external'))
      const cuda = backend?.capabilities?.cudaGraphs === true && state.value?.acceleration === 'cuda'
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState('')
      if (view === 'summary') return t('summary')
      if (state.status !== 'ready') return h('p', null, t(state.status === 'loading' ? 'loading' : 'unavailable'))
      const disabled = busy || !state.writable
      const save = async (field, value) => {
        if (disabled) return
        setBusy(true)
        setNotice('saving')
        try {
          setNotice(await form.set(field, value) ? (['offloadDescribedImages', 'dynamicOutputTokens', 'outputTokenReserve', 'outputTokenCeiling', 'compactWithoutThinking', 'compactionTenPercent', 'pngImageCompatibility','imageAwareRetention','automaticImageDescriptions','cacheAwarePruning','minimumPruneSavings','imageDescriptionProvider','imageDescriptionModel','imageDescriptionMaxTokens','imageDescriptionMaxChars','imageDescriptionBatchSize','imageRetentionCount','imageReleaseTiming'].includes(field) ? 'savedLive' : 'saved') : 'failed')
        } catch (error) {
          // Form recovery keeps accepted values after a transport failure.
          setNotice('failed')
        } finally {
          setBusy(false)
        }
      }
      const toggle = (label, checked, field, invert = false) => h('label', {
        key: field, style: { display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.5rem 0' },
      }, h('input', {
        type: 'checkbox', checked, disabled: disabled || (field === 'disableCudaGraphs' && !cuda) || (field === 'imageAwareRetention' && !backend?.capabilities?.imagePricing) || (field === 'pngImageCompatibility' && !backend?.capabilities?.pngCompatibility) || (field === 'dynamicOutputTokens' && !backend?.capabilities?.tokenCount), 'aria-describedby': invert
          ? 'local-model-manager-graphs-status local-model-manager-graphs-detail local-model-manager-applies'
          : field === 'offloadDescribedImages' ? 'local-model-manager-image-applies'
            : ['dynamicOutputTokens', 'compactWithoutThinking', 'compactionTenPercent', 'pngImageCompatibility','imageAwareRetention','automaticImageDescriptions','cacheAwarePruning','minimumPruneSavings','imageDescriptionProvider','imageDescriptionModel','imageDescriptionMaxTokens','imageDescriptionMaxChars','imageDescriptionBatchSize','imageRetentionCount','imageReleaseTiming'].includes(field) ? 'local-model-manager-dynamic-applies' : 'local-model-manager-applies',
        onChange: (event) => { if ((field === 'disableCudaGraphs' && !cuda) || (['imageAwareRetention','pngImageCompatibility','dynamicOutputTokens'].includes(field) && !backend?.capabilities?.[{imageAwareRetention:'imagePricing',pngImageCompatibility:'pngCompatibility',dynamicOutputTokens:'tokenCount'}[field]])) return; return save(field, invert ? !event.target.checked : event.target.checked) },
      }), t(label))
      const number = (label, field, fallback, min) => h('label', {
        key: field, style: { display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.5rem 0' },
      }, t(label), h('input', {
        type: 'number', min, max: Number.MAX_SAFE_INTEGER, step: 1, disabled,
        key: `${field}:${state.value?.[field] ?? fallback}`,
        defaultValue: state.value?.[field] ?? fallback,
        'aria-describedby': 'local-model-manager-dynamic-applies',
        onBlur: async (event) => {
          const input = event.currentTarget
          const parsed = input.value.trim() === '' ? NaN : Number(input.value)
          if (!Number.isSafeInteger(parsed) || parsed < min) setNotice('invalidNumber')
          else if (parsed !== (form.getSnapshot().value?.[field] ?? fallback)) await save(field, parsed)
          input.value = String(form.getSnapshot().value?.[field] ?? fallback)
        },
        onKeyDown: event => { if (event.key === 'Enter') event.currentTarget.blur() },
      }))
      const input = (field, jsonType) => h('label', { key: field }, t(field), h(jsonType ? 'textarea' : 'input', {
        type: 'text', disabled, key: `${field}:${JSON.stringify(state.value?.[field])}`,
        defaultValue: jsonType ? JSON.stringify(state.value?.[field] ?? (jsonType === 'array' ? [] : {}), null, 2) : state.value?.[field] ?? '',
        onBlur: async event => {
          const node=event.currentTarget; let parsed=node.value
          if(jsonType) { try { parsed=JSON.parse(parsed); if(jsonType==='array' ? !Array.isArray(parsed) : !parsed || typeof parsed!=='object'||Array.isArray(parsed))throw new Error('type') } catch {setNotice('invalidJson'); return} }
          await save(field,parsed)
          node.value=jsonType ? JSON.stringify(form.getSnapshot().value?.[field] ?? (jsonType==='array'?[]:{}),null,2) : form.getSnapshot().value?.[field] ?? ''
        },
      }))
      const select = (field, choices, fallback) => h('label',{key:field},t(field),h('select',{
        value:state.value?.[field]??fallback,disabled,onChange:event=>save(field,event.target.value),
      },...choices.map(([id,label])=>h('option',{key:id,value:id},label))))
      return h('section', { 'aria-label': t('title') },
        h('h3', null, t('title')),
        h('h4',null,t('backendSection')),
        select('backend',[...descriptors.map(x=>[x.id,x.id==='external'?t('external'):x.label]),...(!backend?[[state.value?.backend,t('missingBackend')]]:[])],'external'),
        select('acceleration',['auto','cuda','cpu','other'].map(x=>[x,t(x)]),'auto'),
        select('targetProtocol',['http:','https:'].map(x=>[x,t(x)]),'http:'),
        input('targetHost'),number('targetPort','targetPort',8080,1),
        h('h4',null,t('launchSection')),
        toggle('manageServer',state.value?.manageServer===true,'manageServer'),
        ...['startScript','stopScript','startCommand','stopCommand','commandCwd','terminalCommand','modelPath','projectorPath','servedModel','defaultModel'].map(x=>input(x)),
        ...['startArgs','stopArgs','terminalArgs'].map(x=>input(x,'array')),
        ...['modelContexts','modelProfiles'].map(x=>input(x,'object')),
        number('defaultContextSize','defaultContextSize',8192,1),
        h('p',null,t('launchHelp')),
        toggle('graphs', state.value?.disableCudaGraphs !== true, 'disableCudaGraphs', true),
        h('p', { id: 'local-model-manager-graphs-status' }, h('strong', null, t('graphsStatus'))),
        h('p', { id: 'local-model-manager-graphs-detail' }, t('graphsDetail')),
        toggle('console', state.value?.openConsole !== false, 'openConsole'),
        h('p', { id: 'local-model-manager-applies' }, t('applies')),
        h('h4',null,t('imageSection')),
        toggle('imageOffload', state.value?.offloadDescribedImages === true, 'offloadDescribedImages'),
        h('p', null, t('imageOffloadDetail')),
        h('p', { id: 'local-model-manager-image-applies' }, t('imageOffloadApplies')),
        toggle('imageAwareRetention',state.value?.imageAwareRetention===true,'imageAwareRetention'),
        toggle('automaticImageDescriptions',state.value?.automaticImageDescriptions===true,'automaticImageDescriptions'),
        h('p',null,t('automaticDetail')),
        input('imageDescriptionProvider'),input('imageDescriptionModel'),
        select('imageReleaseTiming',['compaction','immediate'].map(x=>[x,t(x)]),'compaction'),
        number('imageDescriptionMaxTokens','imageDescriptionMaxTokens',8192,1),
        number('imageDescriptionMaxChars','imageDescriptionMaxChars',24000,1),
        number('imageDescriptionBatchSize','imageDescriptionBatchSize',4,1),
        number('imageRetentionCount','imageRetentionCount',0,0),
        h('p',null,t('retentionHelp')),
        toggle('cacheAwarePruning',state.value?.cacheAwarePruning===true,'cacheAwarePruning'),
        number('minimumPruneSavings','minimumPruneSavings',8192,1),
        h('p',null,t('pruneHelp')),
        toggle('dynamicOutput', state.value?.dynamicOutputTokens === true, 'dynamicOutputTokens'),
        h('p', null, t('dynamicOutputDetail')),
        number('outputReserve', 'outputTokenReserve', 8192, 0),
        number('outputCeiling', 'outputTokenCeiling', 65536, 1),
        h('p', { id: 'local-model-manager-dynamic-applies' }, t('dynamicApplies')),
        toggle('compactWithoutThinking', state.value?.compactWithoutThinking === true, 'compactWithoutThinking'),
        h('p', null, t('compactWithoutThinkingDetail')),
        toggle('compactionTenPercent', state.value?.compactionTenPercent === true, 'compactionTenPercent'),
        h('p', null, t('compactionTenPercentDetail')),
        toggle('pngCompatibility', state.value?.pngImageCompatibility === true, 'pngImageCompatibility'),
        h('p', null, t('pngCompatibilityDetail')),
        !state.writable && h('p', null, t('readOnly')),
        notice && h('p', { role: notice === 'failed' ? 'alert' : 'status', 'aria-live': 'polite' }, t(notice)),
      )
    }

    return {
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        let descriptors=[{id:'external',label:'External OpenAI-compatible server',capabilities:{}}]
        const listeners=new Set()
        const backends={get:()=>descriptors,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn)}}
        let live=true
        const refresh=async()=>{
          const found=[{id:'external',label:'External OpenAI-compatible server',capabilities:{}}]
          await ctx.parallel('model-manager/backend-descriptors',{add:descriptor=>found.push(descriptor)})
          if(live){descriptors=found;for(const listener of listeners)listener()}
        }
        ctx.on('model-manager/backends-updated',()=>{Promise.resolve().then(refresh).catch(()=>{})})
        ctx.effect(()=>{refresh().catch(()=>{});return()=>{live=false;listeners.clear()}})
        const form = ctx.configForms.get(ENTRY)
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'local-model-manager: dictionaries')
        ctx.effect(() => ctx.configForms.whileServed([ENTRY], () => {
          const register = (name, key) => ctx.slots.inject(name, () => ctx.slots.register({
            name, key, locale: NS, inject: () => ({ launchForm: form, backends }),
          }, LaunchOptions))
          const disposers = [
            register('plugins.bundle.config', PACKAGE),
            register('plugins.row.config', `${PACKAGE}#${ENTRY}`),
          ]
          return () => { for (const dispose of disposers) dispose() }
        }), 'local-model-manager: launch settings')
      },
    }
  },
})
