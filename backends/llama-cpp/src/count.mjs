import http from 'node:http'
import https from 'node:https'

/** Ask llama.cpp to count the complete wire prompt; no completion is generated. */
export function countInputTokens(body, target, timeout, signal) {
  return new Promise((resolve, reject) => {
    const request = (target.protocol === 'https:' ? https : http).request({
      host: target.host, port: target.port,
      path: '/v1/chat/completions/input_tokens', method: 'POST', signal,
      headers: { ...target.headers, 'content-type': 'application/json', 'content-length': body.length },
    }, response => {
      const chunks = []
      let bytes = 0
      response.on('data', chunk => {
        bytes += chunk.length
        if (bytes > 65536) { response.destroy(new Error('token-count response too large')); return }
        chunks.push(chunk)
      })
      response.on('error', reject)
      response.on('aborted', () => reject(new Error('token-count response interrupted')))
      response.on('end', () => {
        if (response.statusCode !== 200) { reject(new Error(`token-count endpoint returned HTTP ${response.statusCode}`)); return }
        try {
          const { input_tokens: tokens } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          if (!Number.isSafeInteger(tokens) || tokens < 0) throw new Error('token-count response has no valid input_tokens')
          resolve(tokens)
        } catch (error) { reject(error) }
      })
    })
    // An absolute deadline also covers a server that trickles response bytes.
    const deadline = setTimeout(() => request.destroy(new Error('token-count deadline exceeded')), timeout)
    request.on('close', () => clearTimeout(deadline))
    request.on('error', reject)
    request.end(body)
  })
}

