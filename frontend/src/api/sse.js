// POST + fetch 支持请求体和会话 Cookie。一个网络块可以包含半个汉字、半个事件或多条事件。
export async function readEvents(stream, onEvent) {
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) throw new Error('连接已中断，回答可能不完整')
      buffer += value
      const frames = buffer.split(/\r?\n\r?\n/)
      buffer = frames.pop()
      for (const frame of frames) {
        const lines = frame.split(/\r?\n/)
        const event = lines.find(line => line.startsWith('event:'))?.slice(6).trim()
        const data = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5)).join('\n')
        if (!data) continue
        const payload = JSON.parse(data)
        if (event === 'done') return
        if (event === 'error') throw new Error(payload.message || '模型生成失败')
        onEvent(event, payload)
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}
