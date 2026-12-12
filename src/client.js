/* DSH browser contribution, using its module table; no separate build required. */
window.__ModuleLoader__.load({
  id: '@martindye/dsh-local-model-manager',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement
    const NS = 'martin.localModelManager'
    const PACKAGE = '@martindye/dsh-local-model-manager'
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
      "advancedLaunch": "Advanced launch settings",
      "descriptionSettings": "Description settings",
      "outputSection": "Output and compaction",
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
      imageDescriptionTimeoutMs: "Description timeout (ms)", imageDescriptionContextChars: "Task context characters", imageDescriptionWithoutThinking: "Describe images without reasoning", preciseCompactionBudget: "Calculate pressure from the useful reply budget", compactionReplyTokens: "Minimum reply reserve (tokens)", preciseCompactionHelp: "Requires dynamic output. Reserve the larger of the configured model/request reply allowance plus one safety margin, or the enabled 10% summary budget. The minimum is a floor. The output ceiling still applies. Supporting backends reserve up to this minimum for an answer inside the reply, capped at 25%. Native counting checks the final request.",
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
      compactionTenPercentDetail: 'Default OFF. Give compaction up to 10% of the selected model’s context window, including reasoning and summary. Exempt from the normal safety reserve and maximum output setting. If the counted prompt leaves less space, fit the output ceiling to that space while keeping a useful summary budget and all input history. Reasoning remains as selected unless “Summarise without reasoning” is also enabled.',
      compactWithoutThinkingDetail: 'Default OFF. For compaction calls only, select the model’s advertised reasoning OFF mode so the summary can use its output budget. Ordinary work keeps its selected reasoning mode. Requires a provider/model configured to support OFF.',
      dynamicOutputDetail: 'Default OFF. Count each complete chat request locally, then override its output limit with context minus prompt tokens and safety reserve, capped by the maximum below. Includes reasoning. With precise compaction enabled, preserve the configured reply allowance and compact first if it no longer fits. If counting is unavailable, keep the configured limit. Saved model limits remain unchanged.',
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
      "advancedLaunch": "高级启动设置",
      "descriptionSettings": "描述设置",
      "outputSection": "输出与上下文压缩",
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
      imageDescriptionTimeoutMs: "描述超时（毫秒）", imageDescriptionContextChars: "任务上下文字符数", imageDescriptionWithoutThinking: "描述图片时关闭推理", preciseCompactionBudget: "按有效回复预算计算压缩时机", compactionReplyTokens: "最低回复预留 token 数", preciseCompactionHelp: "需要动态输出。预留模型或请求配置的回复预算加一次安全预留与已启用的 10% 摘要预算中的较大值。下方的回复设置仅为最低值，仍受输出上限约束。支持的后端会在输出预算内为最终回答预留上述最低值，最多为输出预算的 25%。最终请求经过原生计数检查。",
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
      compactionTenPercentDetail: '默认关闭。压缩的推理和摘要最多使用模型上下文容量的 10%，不受普通安全预留或最大输出设置限制。原生计数后若空间不足，则收紧输出上限，保留有效摘要预算和全部输入历史。除非同时启用“不使用推理生成压缩摘要”，否则保持原推理设置。',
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

    // Scoped styles travel with the browser bundle; no host build or global CSS is required.
    const styles = `
      .lmm-options { container:lmm-options / inline-size; width:100%; max-width:960px; min-width:0; color:var(--dsw-alias-label-primary,inherit); font-size:14px; line-height:1.5; }
      .lmm-options, .lmm-options * { box-sizing:border-box; }
      .lmm-options h3 { margin:0 0 8px; font-size:18px; font-weight:600; }
      .lmm-options h4 { margin:0; font-size:15px; font-weight:600; }
      .lmm-section { display:grid; gap:16px; min-width:0; padding:24px 0; border-bottom:1px solid var(--dsw-alias-border-l3,#ddd); }
      .lmm-section:last-of-type { border-bottom:0; }
      .lmm-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; min-width:0; }
      .lmm-connection { grid-template-columns:minmax(0,.8fr) minmax(0,1.5fr) minmax(0,.7fr); }
      .lmm-field { display:grid; align-content:start; gap:6px; min-width:0; margin:0; }
      .lmm-field--wide { grid-column:1 / -1; }
      .lmm-field > span { font-size:13px; font-weight:500; overflow-wrap:anywhere; }
      .lmm-control { display:block; width:100%; min-width:0; min-height:40px; margin:0; padding:9px 11px; border:1px solid var(--dsw-alias-border-l4,#ccc); border-radius:8px; background:var(--dsw-alias-bg-layer-1,Canvas); color:var(--dsw-alias-label-primary,CanvasText); font:inherit; line-height:1.4; }
      select.lmm-control { padding-right:28px; }
      textarea.lmm-control { min-height:120px; max-height:480px; resize:vertical; font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; line-height:1.65; tab-size:2; }
      .lmm-control:focus-visible, .lmm-toggle input:focus-visible, .lmm-advanced > summary:focus-visible { outline:2px solid var(--dsw-alias-button-primary-fill,#3b6ef5); outline-offset:2px; }
      .lmm-control:disabled { opacity:.6; cursor:not-allowed; }
      .lmm-toggle { display:flex; align-items:flex-start; gap:10px; min-width:0; margin:0; cursor:pointer; }
      .lmm-toggle input { flex:none; width:17px; height:17px; margin:2px 0 0; accent-color:var(--dsw-alias-button-primary-fill,#3b6ef5); }
      .lmm-toggle span { min-width:0; overflow-wrap:anywhere; }
      .lmm-toggle:has(input:disabled) { opacity:.6; cursor:not-allowed; }
      .lmm-setting { display:grid; gap:6px; min-width:0; }
      .lmm-help { margin:0; max-width:85ch; font-size:13px; line-height:1.6; color:var(--dsw-alias-label-tertiary,#6b7280); overflow-wrap:anywhere; }
      .lmm-advanced { min-width:0; padding:14px 16px; border:1px solid var(--dsw-alias-border-l3,#ddd); border-radius:10px; }
      .lmm-advanced > summary { cursor:pointer; font-weight:500; }
      .lmm-advanced[open] > summary { margin-bottom:18px; }
      .lmm-advanced > .lmm-grid + .lmm-help { margin-top:16px; }
      .lmm-notice { margin:16px 0 0; font-size:13px; overflow-wrap:anywhere; }
      @media (max-width:640px) { .lmm-grid { grid-template-columns:minmax(0,1fr); } .lmm-section { padding:20px 0; } .lmm-advanced { padding:12px; } }
      @container lmm-options (max-width:600px) { .lmm-grid { grid-template-columns:minmax(0,1fr); } }
    `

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
          setNotice(await form.set(field, value) ? (['offloadDescribedImages', 'dynamicOutputTokens', 'outputTokenReserve', 'outputTokenCeiling', 'compactWithoutThinking', 'compactionTenPercent', 'pngImageCompatibility','imageAwareRetention','automaticImageDescriptions','cacheAwarePruning','minimumPruneSavings','imageDescriptionProvider','imageDescriptionModel','imageDescriptionMaxTokens','imageDescriptionMaxChars','imageDescriptionBatchSize','imageDescriptionTimeoutMs','imageDescriptionContextChars','imageDescriptionWithoutThinking','preciseCompactionBudget','compactionReplyTokens','imageRetentionCount','imageReleaseTiming'].includes(field) ? 'savedLive' : 'saved') : 'failed')
        } catch (error) {
          // Form recovery keeps accepted values after a transport failure.
          setNotice('failed')
        } finally {
          setBusy(false)
        }
      }
      const toggle = (label, checked, field, invert = false) => h('label', {
        key: field, className: 'lmm-toggle',
      }, h('input', {
        type: 'checkbox', name: field, checked, disabled: disabled || (field === 'disableCudaGraphs' && !cuda) || (field === 'imageAwareRetention' && !backend?.capabilities?.imagePricing) || (field === 'pngImageCompatibility' && !backend?.capabilities?.pngCompatibility) || (field === 'dynamicOutputTokens' && !backend?.capabilities?.tokenCount), 'aria-describedby': invert
          ? 'local-model-manager-graphs-status local-model-manager-graphs-detail local-model-manager-applies'
          : field === 'offloadDescribedImages' ? 'local-model-manager-image-applies'
            : ['dynamicOutputTokens', 'compactWithoutThinking', 'compactionTenPercent', 'pngImageCompatibility','imageAwareRetention','automaticImageDescriptions','cacheAwarePruning','minimumPruneSavings','imageDescriptionProvider','imageDescriptionModel','imageDescriptionMaxTokens','imageDescriptionMaxChars','imageDescriptionBatchSize','imageDescriptionTimeoutMs','imageDescriptionContextChars','imageDescriptionWithoutThinking','preciseCompactionBudget','compactionReplyTokens','imageRetentionCount','imageReleaseTiming'].includes(field) ? 'local-model-manager-dynamic-applies' : 'local-model-manager-applies',
        onChange: (event) => { if ((field === 'disableCudaGraphs' && !cuda) || (['imageAwareRetention','pngImageCompatibility','dynamicOutputTokens'].includes(field) && !backend?.capabilities?.[{imageAwareRetention:'imagePricing',pngImageCompatibility:'pngCompatibility',dynamicOutputTokens:'tokenCount'}[field]])) return; return save(field, invert ? !event.target.checked : event.target.checked) },
      }), h('span',null,t(label)))
      const number = (label, field, fallback, min) => h('label', {
        key: field, className: 'lmm-field',
      }, h('span',null,t(label)), h('input', {
        type: 'number', name: field, className: 'lmm-control', min, max: Number.MAX_SAFE_INTEGER, step: 1, disabled,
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
      const input = (field, jsonType) => h('label', { key: field, className: `lmm-field${jsonType || /Script$|Path$|Cwd$/.test(field) ? ' lmm-field--wide' : ''}` }, h('span',null,t(field)), h(jsonType ? 'textarea' : 'input', {
        type: jsonType ? undefined : 'text', name: field, className: 'lmm-control', rows: jsonType ? 5 : undefined, spellCheck: false, disabled, key: `${field}:${JSON.stringify(state.value?.[field])}`,
        defaultValue: jsonType ? JSON.stringify(state.value?.[field] ?? (jsonType === 'array' ? [] : {}), null, 2) : state.value?.[field] ?? '',
        onBlur: async event => {
          const node=event.currentTarget; let parsed=node.value
          if(jsonType) { try { parsed=JSON.parse(parsed); if(jsonType==='array' ? !Array.isArray(parsed) : !parsed || typeof parsed!=='object'||Array.isArray(parsed))throw new Error('type') } catch {setNotice('invalidJson'); return} }
          await save(field,parsed)
          node.value=jsonType ? JSON.stringify(form.getSnapshot().value?.[field] ?? (jsonType==='array'?[]:{}),null,2) : form.getSnapshot().value?.[field] ?? ''
        },
      }))
      const select = (field, choices, fallback) => h('label',{key:field,className:'lmm-field'},h('span',null,t(field)),h('select',{
        name:field,className:'lmm-control',value:state.value?.[field]??fallback,disabled,onChange:event=>save(field,event.target.value),
      },...choices.map(([id,label])=>h('option',{key:id,value:id},label))))
      const help = (key,id) => h('p',{className:'lmm-help',id},t(key))
      const setting = (...children) => h('div',{className:'lmm-setting'},...children)
      return h('section', { className:'lmm-options', 'aria-label': t('title') },
        h('style',null,styles),
        h('h3', null, t('title')),
        h('div',{className:'lmm-section'},
        h('h4',null,t('backendSection')),
        h('div',{className:'lmm-grid'},
        select('backend',[...descriptors.map(x=>[x.id,x.id==='external'?t('external'):x.label]),...(!backend?[[state.value?.backend,t('missingBackend')]]:[])],'external'),
        select('acceleration',['auto','cuda','cpu','other'].map(x=>[x,t(x)]),'auto')),
        h('div',{className:'lmm-grid lmm-connection'},
        select('targetProtocol',['http:','https:'].map(x=>[x,t(x)]),'http:'),
        input('targetHost'),number('targetPort','targetPort',8080,1))),
        h('div',{className:'lmm-section'},
        h('h4',null,t('launchSection')),
        toggle('manageServer',state.value?.manageServer===true,'manageServer'),
        h('div',{className:'lmm-grid'},input('startScript'),input('stopScript'),number('defaultContextSize','defaultContextSize',8192,1)),
        h('details',{className:'lmm-advanced'},h('summary',null,t('advancedLaunch')),
        h('div',{className:'lmm-grid'},
        ...['startCommand','stopCommand','commandCwd','terminalCommand','modelPath','projectorPath','servedModel','defaultModel'].map(x=>input(x)),
        ...['startArgs','stopArgs','terminalArgs'].map(x=>input(x,'array')),
        ...['modelContexts','modelProfiles'].map(x=>input(x,'object'))),help('launchHelp')),
        setting(
        toggle('graphs', state.value?.disableCudaGraphs !== true, 'disableCudaGraphs', true),
        help('graphsStatus','local-model-manager-graphs-status'),
        help('graphsDetail','local-model-manager-graphs-detail')),
        toggle('console', state.value?.openConsole !== false, 'openConsole'),
        help('applies','local-model-manager-applies')),
        h('div',{className:'lmm-section'},
        h('h4',null,t('imageSection')),
        setting(
        toggle('imageOffload', state.value?.offloadDescribedImages === true, 'offloadDescribedImages'),
        help('imageOffloadDetail'),help('imageOffloadApplies','local-model-manager-image-applies')),
        toggle('imageAwareRetention',state.value?.imageAwareRetention===true,'imageAwareRetention'),
        setting(
        toggle('automaticImageDescriptions',state.value?.automaticImageDescriptions===true,'automaticImageDescriptions'),
        help('automaticDetail')),
        h('details',{className:'lmm-advanced'},h('summary',null,t('descriptionSettings')),
        h('div',{className:'lmm-grid'},
        toggle('imageDescriptionWithoutThinking',state.value?.imageDescriptionWithoutThinking!==false,'imageDescriptionWithoutThinking'),
        input('imageDescriptionProvider'),input('imageDescriptionModel'),
        select('imageReleaseTiming',['compaction','immediate'].map(x=>[x,t(x)]),'compaction'),
        number('imageDescriptionMaxTokens','imageDescriptionMaxTokens',2048,1),
        number('imageDescriptionMaxChars','imageDescriptionMaxChars',4000,1),
        number('imageDescriptionBatchSize','imageDescriptionBatchSize',1,1),
        number('imageDescriptionTimeoutMs','imageDescriptionTimeoutMs',60000,1),
        number('imageDescriptionContextChars','imageDescriptionContextChars',2048,1),
        number('imageRetentionCount','imageRetentionCount',0,0)),help('retentionHelp')),
        setting(toggle('pngCompatibility', state.value?.pngImageCompatibility === true, 'pngImageCompatibility'),help('pngCompatibilityDetail'))),
        h('div',{className:'lmm-section'},
        h('h4',null,t('outputSection')),
        setting(
        toggle('dynamicOutput', state.value?.dynamicOutputTokens === true, 'dynamicOutputTokens'),
        help('dynamicOutputDetail')),
        h('div',{className:'lmm-grid'},
        number('outputReserve', 'outputTokenReserve', 8192, 0),
        number('outputCeiling', 'outputTokenCeiling', 65536, 1)),
        help('dynamicApplies','local-model-manager-dynamic-applies'),
        setting(toggle('preciseCompactionBudget',state.value?.preciseCompactionBudget===true,'preciseCompactionBudget'),help('preciseCompactionHelp')),
        number('compactionReplyTokens','compactionReplyTokens',4096,1),
        setting(
        toggle('compactWithoutThinking', state.value?.compactWithoutThinking === true, 'compactWithoutThinking'),
        help('compactWithoutThinkingDetail')),
        setting(
        toggle('compactionTenPercent', state.value?.compactionTenPercent === true, 'compactionTenPercent'),
        help('compactionTenPercentDetail')),
        setting(toggle('cacheAwarePruning',state.value?.cacheAwarePruning===true,'cacheAwarePruning'),help('pruneHelp')),
        h('div',{className:'lmm-grid'},number('minimumPruneSavings','minimumPruneSavings',8192,1))),
        !state.writable && h('p', {className:'lmm-notice'}, t('readOnly')),
        notice && h('p', { className:'lmm-notice', role: notice === 'failed' ? 'alert' : 'status', 'aria-live': 'polite' }, t(notice)),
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
