import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const output = 'dist'
const source = await readFile('scripts/service-worker.js', 'utf8')
const files = (await readdir(output, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile())
  .map(entry => join(entry.parentPath, entry.name).slice(output.length + 1).replaceAll('\\', '/'))
  .filter(file => !['release.json', 'sw.js'].includes(file))
  .sort()

const hash = createHash('sha256').update(source)
for (const file of files) hash.update(file).update(await readFile(join(output, file)))
const version = hash.digest('hex').slice(0, 16)
await writeFile(join(output, 'release.json'), JSON.stringify({ version, commit: process.env.GITHUB_SHA ?? null }) + '\n')
await writeFile(join(output, 'sw.js'), 'const version = ' + JSON.stringify(version)
  + '\nconst files = ' + JSON.stringify(files) + '\n' + source)
console.log('Prepared offline cache for ' + files.length + ' application files.')
