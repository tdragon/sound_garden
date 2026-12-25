import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, relative, resolve, sep } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'

const root = resolve(import.meta.dirname, '..')
const excluded = new Set(['.git', 'node_modules', 'dist', 'test-results', 'playwright-report'])

async function documentedCommands(dir) {
  const readme = await readFile(join(dir, 'README.md'), 'utf8')
  const section = readme.split(/^## Start locally\s*$/m)[1]?.split(/^## /m)[0]
  const commands = section?.match(/^```sh\r?\n([\s\S]*?)^```\s*$/m)?.[1]?.trim().split(/\r?\n/)
  assert.deepEqual(commands, ['npm ci', 'npm run dev'], 'Document installation and startup under Start locally')
  return commands.map(line => line.split(' ').slice(1))
}

async function start(dir, args, onStop) {
  // npm starts a shell and Vite. Give just this launch its own process group.
  const server = spawn('npm', args, {
    cwd: dir, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NO_COLOR: '1' },
  })
  const closed = once(server, 'close')
  onStop(async () => {
    if (server.pid && server.exitCode === null && server.signalCode === null) {
      process.kill(-server.pid, 'SIGTERM')
    }
    await closed
  })
  let output = ''
  let timeout
  return new Promise((resolve, reject) => {
    timeout = setTimeout(() => reject(new Error(`Startup timed out\n${output}`)), 20000)
    server.once('error', reject)
    server.once('exit', code => reject(new Error(`Server exited (${code})\n${output}`)))
    server.stderr.on('data', chunk => { output += chunk })
    server.stdout.on('data', chunk => {
      output += chunk
      const url = output.match(/Local:\s+(http:\/\/127\.0\.0\.1:\d+\/)/)?.[1]
      if (url) resolve(url)
    })
  }).finally(() => clearTimeout(timeout))
}

test('documented startup serves a runnable garden from a clean locked install', { timeout: 120000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'sound-garden-'))
  let stopServer
  t.after(async () => {
    try {
      await stopServer?.()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
  await cp(root, dir, {
    recursive: true,
    filter: path => !relative(root, path).split(sep).some(part => excluded.has(part)),
  })
  const [install, dev] = await documentedCommands(dir)
  await promisify(execFile)('npm', install, { cwd: dir, timeout: 80000 })
  const { chromium } = createRequire(join(dir, 'package.json'))('@playwright/test')
  const url = await start(dir, dev, stop => { stopServer = stop })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const response = await page.goto(url)
    assert.equal(response.status(), 200)
    await page.getByRole('button', { name: 'Слушать', exact: true }).click()
    await page.getByRole('button', { name: 'Разбудить птиц' }).waitFor()
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})
