import { mkdir, rm, cp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { $ } from 'bun'
import packageJson from '../package.json' with { type: 'json' }

const root = new URL('..', import.meta.url).pathname
const distDir = join(root, 'dist')
const extensionDir = join(distDir, 'extension')
const zipPath = join(distDir, 'nodeget-alert.zip')
const versionedZipPath = join(distDir, `nodeget-alert-v${packageJson.version}.zip`)

await rm(extensionDir, { recursive: true, force: true })
await mkdir(extensionDir, { recursive: true })

const workerBuild = await Bun.build({
  entrypoints: [join(root, 'src/worker.ts')],
  target: 'browser',
  format: 'esm',
  minify: true,
  write: false,
})

if (!workerBuild.success || !workerBuild.outputs[0]) {
  throw new Error(workerBuild.logs.map(log => log.message).join('\n') || 'worker build failed')
}

await cp(join(root, 'extension/app.json'), join(extensionDir, 'app.json'))
await cp(join(root, 'extension/readme.md'), join(extensionDir, 'readme.md'))
await cp(join(root, 'extension/resources'), join(extensionDir, 'resources'), {
  recursive: true,
})
const indexHtmlPath = join(extensionDir, 'resources/index.html')
const indexHtml = await readFile(indexHtmlPath, 'utf8')
await writeFile(indexHtmlPath, indexHtml.replaceAll('__NODEGET_ALERT_VERSION__', packageJson.version))
await writeFile(join(extensionDir, 'worker.js'), await workerBuild.outputs[0].text())

const appJsonPath = join(extensionDir, 'app.json')
const appJson = JSON.parse(await readFile(appJsonPath, 'utf8')) as Record<string, unknown>
const versionedAppJson = {
  name: appJson.name,
  version: packageJson.version,
  ...Object.fromEntries(Object.entries(appJson).filter(([key]) => key !== 'name')),
}
await writeFile(appJsonPath, `${JSON.stringify(versionedAppJson, null, 2)}\n`)

await rm(zipPath, { force: true })
await rm(versionedZipPath, { force: true })
await $`zip -qr ${zipPath} app.json readme.md worker.js resources`.cwd(extensionDir)
await cp(zipPath, versionedZipPath)

console.log(`extension written: ${zipPath}`)
console.log(`versioned extension written: ${versionedZipPath}`)
