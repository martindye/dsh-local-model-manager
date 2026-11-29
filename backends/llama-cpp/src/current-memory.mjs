/** Select only the estimate belonging to the confirmed running launch. */
export function currentMemoryReport(report, running) {
  const plan = running?.backend === 'llama.cpp' && report.plans.find(plan =>
    plan.modelId === running.modelId && plan.contextTokens === running.contextTokens
    && plan.launchKey && plan.launchKey === running.launchKey)
  return { ...report, plans: plan ? [plan] : [] }
}
