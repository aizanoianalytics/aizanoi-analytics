/** Keep the model preloads from opening dozens of simultaneous transfers on mobile. */
const waiting = [];
let active = 0;
async function read(url, kind, attempt) {
  if (active < 8) active++;
  else await new Promise((resolve) => waiting.push(resolve));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: attempt ? 'reload' : 'default' });
    if (!response.ok) {
      response.body?.cancel().catch(() => {});
      throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
    }
    // A disconnect can occur after the headers, while the body is still arriving.
    return await response[kind]();
  } finally {
    clearTimeout(timer);
    if (waiting.length) waiting.shift()();
    else active--;
  }
}

export async function loadAsset(url, kind = 'arrayBuffer') {
  for (let attempt = 0; ; attempt++) {
    try {
      return await read(url, kind, attempt);
    } catch (error) {
      const { status } = error;
      const transient = status ? status === 408 || status >= 500 : error instanceof TypeError || error.name === 'AbortError';
      if (!transient || attempt === 2) {
        const file = String(url).split('/data/').pop().split('?')[0];
        const reason = status ? `HTTP ${status}` : error instanceof SyntaxError ? 'invalid JSON' : 'network error';
        throw new Error(`${file}: ${reason}`, { cause: error });
      }
      await new Promise((resolve) => setTimeout(resolve, attempt ? 1200 : 350));
    }
  }
}
