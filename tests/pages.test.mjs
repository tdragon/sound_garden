import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { chromium } from '@playwright/test'

const root = resolve(import.meta.dirname, '..')
const base = '/sound_garden/'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

test('the built game loads every file from the /sound_garden/ subfolder', { timeout: 120000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'sound-garden-pages-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await promisify(execFile)('npm', ['run', 'build', '--', '--outDir', dir], { cwd: root })

  // Like GitHub Pages: nothing exists outside the subfolder.
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname
    try {
      if (!path.startsWith(base)) throw new Error('outside the site')
      const file = path.slice(base.length) || 'index.html'
      const body = await readFile(join(dir, file))
      response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
    } catch {
      response.writeHead(404).end()
    }
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())

  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  const loaded = new Set()
  const problems = []
  page.on('pageerror', error => problems.push(error.message))
  page.on('requestfailed', request => problems.push(request.url()))
  page.on('response', response => {
    if (response.ok()) loaded.add(new URL(response.url()).pathname)
    else problems.push(`${response.status()} ${response.url()}`)
  })
  await page.goto(`http://127.0.0.1:${server.address().port}${base}`)
  await page.getByRole('button', { name: 'Слушать', exact: true }).click()
  await page.getByRole('button', { name: 'Разбудить птиц' }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  // Only the English headings use the second font.
  await page.getByRole('button', { name: 'ENG, English' }).click()
  await page.getByRole('button', { name: 'Wake the birds' }).waitFor()
  await page.evaluate(() => document.fonts.ready)

  const built = await readdir(dir, { recursive: true, withFileTypes: true })
  const expected = built.filter(entry => entry.isFile() && !['index.html', 'SOURCES.md'].includes(entry.name))
    .map(entry => base + join(entry.parentPath, entry.name).slice(dir.length + 1))
  assert.deepEqual(problems, [])
  assert.deepEqual(expected.filter(path => !loaded.has(path)), [], 'files of the build that were not loaded')
  if (process.env.PAGES_SHOT) await page.screenshot({ path: process.env.PAGES_SHOT })
})
