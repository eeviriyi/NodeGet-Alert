import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import packageJson from '../package.json' with { type: 'json' }

const root = new URL('..', import.meta.url).pathname
const outfile = process.argv[2] ?? join(root, 'dist/alert-worker.js')

const htmlPath = join(root, 'extension/resources/index.html')
const html = (await readFile(htmlPath, 'utf8')).replaceAll(
  '__NODEGET_ALERT_VERSION__',
  packageJson.version,
)

const workerBuild = await Bun.build({
  entrypoints: [join(root, 'src/worker.ts')],
  target: 'browser',
  format: 'esm',
  minify: false,
  write: false,
  define: {
    __NODEGET_ALERT_HTML__: JSON.stringify(html),
  },
})

if (!workerBuild.success || !workerBuild.outputs[0]) {
  throw new Error(workerBuild.logs.map(log => log.message).join('\n') || 'worker build failed')
}

await mkdir(dirname(outfile), { recursive: true })
await writeFile(outfile, await workerBuild.outputs[0].text())
console.log(`worker written: ${outfile}`)
