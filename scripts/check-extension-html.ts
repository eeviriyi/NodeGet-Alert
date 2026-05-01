import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const htmlPath = join(root, 'extension/resources/index.html')
const html = await readFile(htmlPath, 'utf8')
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]

if (!scripts.length) {
  throw new Error('extension index.html has no inline script to check')
}

for (const [index, match] of scripts.entries()) {
  const source = match[1] ?? ''
  try {
    new Function(source)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`inline script ${index + 1} is invalid: ${message}`)
  }
}

console.log(`checked ${scripts.length} inline script(s) in ${htmlPath}`)
