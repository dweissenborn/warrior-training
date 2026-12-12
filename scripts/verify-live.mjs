import assert from 'node:assert/strict'
import { setTimeout } from 'node:timers/promises'

const [, , base, expectedCommit] = process.argv
assert(base && expectedCommit, 'Usage: node scripts/verify-live.mjs <site-url> <commit-sha>')
const root = new URL(base.endsWith('/') ? base : base + '/')
assert.equal(root.protocol, 'https:')

async function read(relative, expectedType) {
  const response = await fetch(new URL(relative, root), { cache: 'no-store', signal: AbortSignal.timeout(15000) })
  assert.equal(response.status, 200, response.url + ' returned ' + response.status)
  if (expectedType) assert.match(response.headers.get('content-type') ?? '', expectedType)
  return response
}

let failure
for (let attempt = 0; attempt < 20; attempt++) {
  try {
    const release = await (await read('release.json?commit=' + expectedCommit, /json/)).json()
    assert.equal(release.commit, expectedCommit, 'The latest commit is still propagating.')
    const html = await (await read('?commit=' + expectedCommit, /html/)).text()
    assert.match(html, /<title>Warrior Training<\/title>/)
    const javascript = html.match(/<script[^>]+src="([^"]+\.js)"/)?.[1]
    const stylesheet = html.match(/<link[^>]+href="([^"]+\.css)"/)?.[1]
    assert(javascript && stylesheet, 'Built JavaScript and stylesheet must be linked.')
    const manifest = await (await read('manifest.webmanifest', /json|manifest/)).json()
    assert.equal(manifest.display, 'standalone')
    assert.equal(new URL(manifest.start_url, root).href, root.href)
    await Promise.all([
      read(javascript, /javascript/), read(stylesheet, /css/),
      ...manifest.icons.map(icon => read(icon.src, /png/)),
      read('sw.js', /javascript/).then(async response => assert.match(await response.text(), new RegExp(release.version))),
    ])
    console.log('Verified deployed commit ' + expectedCommit + ' at ' + root.href)
    failure = undefined
    break
  } catch (error) {
    failure = error
    if (attempt < 19) await setTimeout(6000)
  }
}
if (failure) throw failure
