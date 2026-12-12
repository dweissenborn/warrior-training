import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, relative, resolve } from 'node:path'
import test, { after, before } from 'node:test'
import { AxeBuilder } from '@axe-core/playwright'
import { chromium } from 'playwright'

const prefix = '/warrior-training/'
const dist = resolve('dist')
const files = (await readdir(dist, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile())
  .map(entry => relative(dist, resolve(entry.parentPath, entry.name)).replaceAll('\\', '/'))
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json', png: 'image/png', json: 'application/json', webp: 'image/webp', woff2: 'font/woff2' }
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
let browser, root, server

const waitText = (page, text) => page.getByText(text, { exact: true }).waitFor()
const button = (page, name) => page.getByRole('button', { name, exact: true })
const nav = (page, name) => page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name, exact: true })

before(async () => {
  server = createServer(async (request, response) => {
    try {
      const pathname = new URL(request.url, 'http://localhost').pathname
      if (!pathname.startsWith(prefix)) throw new Error('Invalid path')
      const file = pathname.slice(prefix.length) || 'index.html'
      if (!files.includes(file)) throw new Error('Invalid file')
      const data = await readFile(resolve(dist, file))
      response.writeHead(200, { 'Content-Type': types[file.split('.').at(-1)] ?? 'application/octet-stream' }).end(data)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  root = 'http://127.0.0.1:' + server.address().port + prefix
  browser = await chromium.launch({
    ...(process.env.WARRIOR_CHROMIUM ? { executablePath: process.env.WARRIOR_CHROMIUM } : {}),
  })
})

after(async () => {
  await browser?.close()
  server?.close()
})

async function openApp(t, options = phone) {
  const device = await browser.newContext(options)
  t.after(() => device.close())
  device.setDefaultTimeout(6000)
  const page = await device.newPage()
  const errors = []
  device.on('request', request => {
    const url = request.url()
    if (!url.startsWith('blob:') && (!url.startsWith(root) || request.method() !== 'GET')) {
      errors.push(request.method() + ' ' + url)
    }
  })
  device.on('weberror', event => errors.push(event.error().message))
  t.after(() => assert.deepEqual(errors, []))
  await page.goto(root)
  await page.getByRole('heading', { name: 'Warrior Circuit', exact: true }).waitFor()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  return page
}

test('Pages subpath: offline app shell, install manifest and icons', async t => {
  const page = await openApp(t)
  await page.context().setOffline(true)
  await page.reload()
  await button(page, 'Start workout').waitFor()
  const shell = files.filter(file => !['sw.js', 'release.json'].includes(file))
  const metadata = await page.evaluate(async paths => {
    const worker = await navigator.serviceWorker.ready
    const url = document.querySelector('link[rel="manifest"]').href
    const manifest = await (await fetch(url)).json()
    const icons = await Promise.all(manifest.icons.map(async icon => {
      const image = new Image()
      image.src = new URL(icon.src, url).href
      await image.decode()
      return [icon.purpose, icon.sizes, image.naturalWidth + 'x' + image.naturalHeight]
    }))
    const cached = await Promise.all(paths.map(async path => {
      const response = await fetch(path)
      return response.ok && (await response.arrayBuffer()).byteLength > 0
    }))
    return {
      workerScope: worker.scope, appScope: new URL(manifest.scope, url).href,
      start: new URL(manifest.start_url, url).href, display: manifest.display, icons,
      missing: paths.filter((_, index) => !cached[index]),
    }
  }, shell)
  assert.equal(metadata.workerScope, root)
  assert.equal(metadata.appScope, root)
  assert.equal(metadata.start, root)
  assert.equal(metadata.display, 'standalone')
  assert.deepEqual(metadata.missing, [])
  for (const [, declared, decoded] of metadata.icons) assert.equal(decoded, declared)
  for (const [purpose, size] of [['any', '192x192'], ['any', '512x512'], ['maskable', '512x512']]) {
    assert(metadata.icons.some(([type, dimensions]) => purpose === type && dimensions === size))
  }
})

async function checkScreen(page, screen) {
  const overflow = await page.evaluate(async () => {
    await document.fonts.ready
    return document.documentElement.scrollWidth - innerWidth
  })
  assert.equal(overflow, 0, screen + ' overflow at ' + page.viewportSize().width + 'px')
  const { violations } = await new AxeBuilder({ page }).analyze()
  const issues = violations.filter(rule => ['critical', 'serious'].includes(rule.impact))
    .map(rule => [rule.id, rule.help, rule.nodes.map(node => node.target)])
  assert.deepEqual(issues, [], screen + ' accessibility')
}

for (const [width, height] of [[320, 680], [1366, 900]]) {
  test('layout and accessibility at ' + width + 'px', async t => {
    const page = await openApp(t, { viewport: { width, height }, isMobile: width < 600, hasTouch: width < 600 })
    await checkScreen(page, 'Home')
    await button(page, 'Start workout').click()
    await button(page, 'Log set').waitFor()
    await checkScreen(page, 'Logging')
    await page.locator('.exercise-progress summary').click()
    await checkScreen(page, 'Exercise progress')
    await nav(page, 'Workouts').click()
    await checkScreen(page, 'Workout list')
    await page.getByRole('button', { name: /Pull & Hinge/ }).click()
    await button(page, 'Customize').click()
    await page.getByRole('button', { name: /Weighted pull-up/ }).click()
    await checkScreen(page, 'Workout editor')
    await nav(page, 'Settings').click()
    await checkScreen(page, 'Settings')
  })
}

test('phone workflow: customize, log, recover offline, export and restore', { timeout: 90000 }, async t => {
  const page = await openApp(t)
  await nav(page, 'Settings').click()
  await waitText(page, 'Ready for offline use')

  await nav(page, 'Workouts').click()
  assert.equal(await page.locator('.plan-card').count(), 7)
  await page.getByRole('button', { name: /Pull & Hinge/ }).click()
  await button(page, 'Customize').click()
  await page.getByLabel('Workout name').fill('Pull test')
  await page.getByRole('button', { name: /Weighted pull-up/ }).click()
  await page.getByLabel('Sets', { exact: true }).filter({ visible: true }).fill('2')
  await page.getByLabel('Rest after set (sec)').filter({ visible: true }).fill('60')
  await button(page, 'Substitute').click()
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('neutral-grip')
  await page.getByRole('button', { name: /Neutral-grip pull-up/ }).click()
  await page.getByLabel('Resistance', { exact: true }).filter({ visible: true }).fill('22 lb vest')
  await button(page, 'Save workout').click()
  await page.getByRole('heading', { name: 'Pull test', exact: true }).waitFor()
  await button(page, 'Start workout').click()
  await page.getByRole('heading', { name: 'Neutral-grip pull-up', exact: true }).waitFor()
  await page.getByLabel('Repetitions', { exact: true }).fill('7')
  await button(page, 'Log set').click()
  await waitText(page, 'Rest timer')
  await button(page, 'Pause timer').click()
  await waitText(page, 'Rest paused')
  await page.getByLabel('Repetitions', { exact: true }).fill('9')
  await page.getByLabel('Resistance', { exact: true }).fill('15 lb vest')
  await page.getByLabel('Resistance', { exact: true }).blur()

  await page.context().setOffline(true)
  await page.reload()
  await waitText(page, 'Offline')
  await button(page, 'Resume workout').click()
  await waitText(page, 'Rest paused')
  assert.equal(await page.getByLabel('Repetitions', { exact: true }).inputValue(), '9')
  assert.equal(await page.getByLabel('Resistance', { exact: true }).inputValue(), '15 lb vest')
  await button(page, 'Resume timer').click()
  await waitText(page, 'Rest timer')
  await button(page, 'Skip rest').click()
  await button(page, 'Log set').click()
  await waitText(page, '2 logged')
  await button(page, 'Finish early').click()
  await button(page, 'Save to history').click()
  await page.getByRole('heading', { name: 'Workout history', exact: true }).waitFor()
  await page.locator('summary').filter({ hasText: 'Pull test' }).click()
  await waitText(page, '7 reps · 22 lb vest')
  await waitText(page, '9 reps · 15 lb vest')

  await nav(page, 'Settings').click()
  const downloaded = page.waitForEvent('download')
  await button(page, 'Export JSON').click()
  const download = await downloaded
  assert.match(download.suggestedFilename(), /^warrior-training-\d{4}-\d{2}-\d{2}\.json$/)
  const backup = await readFile(await download.path())
  const parsed = JSON.parse(backup.toString())
  assert.equal(parsed.data.plans[0].name, 'Pull test')
  assert.equal(parsed.data.history[0].results.length, 2)
  const imported = await openApp(t)
  await nav(imported, 'Settings').click()
  const file = imported.getByLabel('Workout backup file')
  await file.setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await waitText(imported, 'Choose a Warrior Training JSON backup.')
  await file.setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: backup })
  await button(imported, 'Merge backup').click()
  await waitText(imported, 'Backup imported.')
  await nav(imported, 'History').click()
  await imported.locator('summary').filter({ hasText: 'Pull test' }).click()
  await waitText(imported, '9 reps · 15 lb vest')
})

test('Warrior Circuit: all three rounds, skip, undo, accurate rest and previous performance', async t => {
  const page = await openApp(t)
  const now = new Date()
  await page.clock.setFixedTime(now)
  await button(page, 'Start workout').click()
  const progress = count => page.locator('progress[max="24"][value="' + count + '"]').waitFor()
  const reps = page.getByLabel('Repetitions', { exact: true })
  await progress(0)
  await button(page, 'Increase repetitions').click()
  assert.equal(await reps.inputValue(), '9')
  await button(page, 'Decrease repetitions').click()
  assert.equal(await reps.inputValue(), '8')
  await button(page, 'Skip set').click()
  await progress(1)
  const overview = page.locator('.exercise-progress')
  await overview.locator('summary').click()
  assert.equal(await overview.locator('li').count(), 8)
  assert.match(await overview.locator('summary').innerText(), /0\/24 sets done/)
  assert.match(await overview.locator('li').first().innerText(), /1 skipped/)
  assert.match(await overview.locator('[aria-current="step"]').innerText(), /Deficit push-up/)
  await overview.locator('summary').click()
  await button(page, 'Undo last step').click()
  await progress(0)
  await reps.fill('11')
  await button(page, '22 lb vest').click()
  const load = page.getByLabel('Resistance', { exact: true })
  assert.equal(await load.inputValue(), '22 lb vest')
  await button(page, 'Log set').click()
  await progress(1)
  assert.equal(await load.inputValue(), 'Bodyweight')
  await button(page, 'Undo last step').click()
  await progress(0)
  assert.equal(await reps.inputValue(), '11')
  assert.equal(await load.inputValue(), '22 lb vest')

  for (let index = 1; index <= 24; index++) {
    await button(page, 'Log set').click()
    await progress(index)
    if (index === 8) {
      assert.equal(await load.inputValue(), '22 lb vest')
      await waitText(page, '01:30')
      await button(page, '+15 sec').click()
      await waitText(page, '01:45')
      await page.clock.setFixedTime(new Date(now.getTime() + 106000))
      await waitText(page, 'Rest complete')
      await button(page, 'Dismiss').click()
    } else if (index === 16) {
      await button(page, 'Skip rest').click()
    } else {
      assert.equal(await page.getByRole('timer', { name: 'Remaining rest' }).count(), 0)
    }
  }
  await waitText(page, '100%')
  await waitText(page, '24/24 sets done')
  await button(page, 'Save workout to history').click()
  await page.locator('summary').filter({ hasText: 'Warrior Circuit' }).click()
  const rows = page.locator('.logged-list li')
  assert.equal(await rows.count(), 24)
  assert.match(await rows.first().innerText(), /11 reps · 22 lb vest/)
  assert.match(await rows.last().innerText(), /Round 3/)
  await nav(page, 'Train').click()
  await page.getByRole('button', { name: /Repeat last workout/ }).click()
  await button(page, 'Start workout').click()
  await page.getByText(/Last time/).waitFor()
  assert.match(await page.locator('.last-performance').innerText(), /11 reps/)
  await button(page, 'Discard session').click()
  await button(page, 'Keep training').click()
  await button(page, 'Discard session').click()
  await button(page, 'Discard workout').click()
  await button(page, 'Start workout').waitFor()
})

test('full browser restart offline preserves a paused rest, draft and previous set', async () => {
  const output = resolve('test-results')
  await mkdir(output, { recursive: true })
  const folder = await mkdtemp(resolve(output, 'profile-'))
  const launch = offline => chromium.launchPersistentContext(folder, {
    ...phone, offline, executablePath: process.env.WARRIOR_CHROMIUM,
  })
  let device
  try {
    device = await launch(false)
    let page = device.pages()[0]
    page.setDefaultTimeout(10000)
    await page.goto(root)
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await nav(page, 'Workouts').click()
    await page.getByRole('button', { name: /Pull & Hinge/ }).click()
    await button(page, 'Start workout').click()
    await button(page, 'Log set').click()
    await button(page, 'Pause timer').click()
    await waitText(page, 'Rest paused')
    await button(page, 'Increase repetitions').click()
    await button(page, '45 lb vest').click()
    const timer = await page.getByRole('timer', { name: 'Remaining rest' }).innerText()
    await device.close()

    device = await launch(true)
    page = device.pages()[0]
    page.setDefaultTimeout(10000)
    await page.goto(root)
    await waitText(page, 'Offline')
    await button(page, 'Resume workout').click()
    await waitText(page, 'Rest paused')
    assert.equal(await page.getByRole('timer', { name: 'Remaining rest' }).innerText(), timer)
    assert.equal(await page.getByLabel('Repetitions', { exact: true }).inputValue(), '5')
    assert.equal(await page.getByLabel('Resistance', { exact: true }).inputValue(), '45 lb vest')
    await button(page, 'Skip rest').click()
    await button(page, 'Log set').click()
    await waitText(page, '2 logged')
    await button(page, 'Finish early').click()
    await button(page, 'Save to history').click()
    await page.locator('summary').click()
    await waitText(page, '5 reps · 45 lb vest')
  } finally {
    await device?.close()
    if (dirname(folder) === output) await rm(folder, { recursive: true, force: true, maxRetries: 3 })
  }
})

test('two open tabs share draft values, logged steps and completion', async t => {
  const first = await openApp(t)
  await button(first, 'Start workout').click()
  await button(first, 'Log set').waitFor()
  const second = await first.context().newPage()
  await second.goto(root)
  await button(second, 'Resume workout').click()
  await button(second, 'Log set').waitFor()

  await first.bringToFront()
  await first.getByLabel('Repetitions', { exact: true }).fill('13')
  await button(first, '15 lb vest').click()
  await second.bringToFront()
  await second.waitForFunction(() => document.querySelector('.log-form input[type="number"]')?.value === '13'
    && document.querySelector('.log-form input[type="text"]')?.value === '15 lb vest')
  await button(second, 'Log set').click()
  await first.bringToFront()
  await first.getByRole('heading', { name: 'Deficit push-up' }).waitFor()
  await button(first, 'Finish early').click()
  await button(first, 'Save to history').click()
  await second.bringToFront()
  await button(second, 'Start workout').waitFor()
  await nav(second, 'History').click()
  await second.locator('summary').click()
  assert.equal(await second.locator('.logged-list li').count(), 1)
  await waitText(second, '13 reps · 15 lb vest')
})

test('custom exercise and workout: validate targets and reveal an invalid collapsed set count', async t => {
  const page = await openApp(t)
  await nav(page, 'Workouts').click()
  await button(page, 'Exercise library').click()
  await button(page, 'Custom exercise').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Name', { exact: true }).fill('Offset march')
  await dialog.getByLabel('Pattern').selectOption('Carry')
  await dialog.getByLabel('Equipment').fill('Kettlebell')
  await dialog.getByLabel('Measure').selectOption('seconds')
  await dialog.getByLabel('Target', { exact: true }).fill('25')
  await dialog.getByLabel('Upper target').fill('20')
  await button(page, 'Save exercise').click()
  assert(await dialog.getByLabel('Upper target').evaluate(input => input.validity.rangeUnderflow))
  await dialog.getByLabel('Upper target').fill('35')
  await dialog.getByLabel('Track per side').check()
  await dialog.getByLabel('Resistance').fill('40 lb KB')
  await button(page, 'Save exercise').click()
  await waitText(page, 'Offset march')
  await nav(page, 'Workouts').click()
  await button(page, 'New workout').click()
  await page.getByLabel('Workout name').fill('March test')
  assert(await button(page, 'Save workout').isDisabled())
  await button(page, 'Add exercise').click()
  await dialog.getByRole('searchbox').fill('offset')
  await dialog.getByRole('button', { name: /Offset march/ }).click()
  const sets = page.getByLabel('Sets', { exact: true })
  const toggle = page.getByRole('button', { name: /^01 Offset march/ })
  await sets.fill('')
  assert.equal(await sets.inputValue(), '', 'the new movement accepts input immediately')
  await toggle.click()
  assert(await sets.isHidden())
  await button(page, 'Save workout').click()
  await sets.waitFor()
  await page.waitForFunction(() => document.activeElement?.matches('input:invalid'))
  await sets.fill('1')
  await button(page, 'Save workout').click()
  await page.getByRole('heading', { name: 'March test' }).waitFor()
  await page.reload()
  await nav(page, 'Workouts').click()
  await page.getByRole('button', { name: /March test/ }).click()
  await button(page, 'Start workout').click()
  assert.equal(await page.getByLabel('Seconds per side', { exact: true }).inputValue(), '25')
  assert.equal(await page.getByLabel('Resistance', { exact: true }).inputValue(), '40 lb KB')
  await button(page, 'Log set').click()
  await button(page, 'Save workout to history').click()
  await page.locator('summary').filter({ hasText: 'March test' }).click()
  await waitText(page, '25 sec / side · 40 lb KB')
})
