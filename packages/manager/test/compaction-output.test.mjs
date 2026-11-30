import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fitCompactionOutput } from '../src/compaction-output.mjs'

test('the recorded overflow can summarise its complete input with 12002 output tokens', () => {
  const payload = { model: 'qwen', messages: [{ role: 'user', content: 'complete history' }],
    max_tokens: 12851, chat_template_kwargs: { enable_thinking: true }, stream: true }
  const result = fitCompactionOutput(Buffer.from(JSON.stringify(payload)), 128512, 116510, 12851)
  assert.equal(result.maxTokens, 12002)
  assert.deepEqual(JSON.parse(result.body), { ...payload, max_tokens: 12002 })
})

test('all output aliases agree and a summary which already fits stays byte-for-byte unchanged', () => {
  for (const fields of [{ max_tokens: 12851 }, { max_completion_tokens: 12851 },
    { max_tokens: 12851, max_completion_tokens: 12851, n_predict: 12851 }]) {
    const body = Buffer.from(JSON.stringify({ messages: [], ...fields }))
    assert.equal(fitCompactionOutput(body, 128512, 110000, 12851).body, body)
    const result = JSON.parse(fitCompactionOutput(body, 128512, 116510, 12851).body)
    for (const key of Object.keys(fields)) assert.equal(result[key], 12002)
  }
})

test('no-room and starved summaries fail before inference; smaller explicit budgets remain valid', () => {
  const body = Buffer.from('{"messages":[],"max_tokens":12851}')
  for (const prompt of [124417, 128512, 128513]) {
    assert.throws(() => fitCompactionOutput(body, 128512, prompt, 12851), /context window exceeded/)
  }
  assert.equal(fitCompactionOutput(body, 128512, 124416, 12851).maxTokens, 4096)
  const small = Buffer.from('{"max_tokens":600}')
  assert.equal(fitCompactionOutput(small, 6000, 5400, 600).body, small)
})
