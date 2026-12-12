import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const url = new URL(process.argv[2])
const browser = await chromium.launch({ executablePath: process.env.WARRIOR_CHROMIUM })
try {
  const device = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  })
  const page = await device.newPage()
  const errors = []
  device.on('weberror', event => errors.push(event.error().message))
  device.on('request', request => {
    if (request.method() !== 'GET' || !request.url().startsWith(url.href)) {
      errors.push('Unexpected request to ' + request.url())
    }
  })
  const button = name => page.getByRole('button', { name, exact: true })
  const response = await page.goto(url.href)
  assert.equal(response.status(), 200)
  await page.getByText('Offline ready', { exact: true }).waitFor()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await button('Start workout').click()
  await button('Log set').click()
  await page.getByRole('heading', { name: 'Deficit push-up' }).waitFor()
  await device.setOffline(true)
  await page.reload()
  await button('Resume workout').click()
  await page.getByRole('heading', { name: 'Deficit push-up' }).waitFor()
  await page.getByText('1 logged', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Verified mobile launch, logging and offline recovery at ' + url.href)
} finally {
  await browser.close()
}
