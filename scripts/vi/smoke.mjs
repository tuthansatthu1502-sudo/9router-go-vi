import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright'

const reportDir = path.resolve('vi-report')
fs.mkdirSync(reportDir, { recursive: true })
const browser = await chromium.launch({ headless: true })
const results = []
const routes = ['/dashboard/endpoint', '/dashboard/providers', '/dashboard/combos',
  '/dashboard/usage', '/dashboard/quota', '/dashboard/token-saver', '/dashboard/cli-tools',
  '/dashboard/profile', '/dashboard/security', '/dashboard/proxy-pools', '/dashboard/skills',
  '/dashboard/media-providers/image', '/dashboard/media-providers/tts']
if (fs.existsSync('src/components/PlaygroundView.svelte')) routes.push('/dashboard/playground')

function rss(pid) {
  const value = fs.readFileSync(`/proc/${pid}/status`, 'utf8').match(/^VmRSS:\s+(\d+)/m)
  return value ? Number(value[1]) * 1024 : null
}

async function verifyReleaseUi(page, origin) {
  // Older published sources do not have the exp.10 model type/preset controls.
  if (!fs.existsSync('src/components/connections/modelTypeOptions.ts')) return
  await page.goto(origin + '/dashboard/endpoint', { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Tạo khóa', exact: true }).click()
  const presets = page.getByLabel('Áp dụng chính sách', { exact: true })
  for (const [value, label] of [
    ['buyer-chat-monthly', 'Khách hàng — trò chuyện, 10 USD/tháng'],
    ['buyer-chat-unlimited', 'Khách hàng — trò chuyện, không giới hạn'],
    ['buyer-full-30d', 'Khách hàng — mọi mô hình, 30 ngày'],
  ]) {
    await presets.selectOption({ label })
    if (await presets.inputValue() !== value) throw new Error('Buyer preset wire value changed: ' + value)
  }
  await page.getByText('Dùng mọi mô hình mà cổng hỗ trợ, không giới hạn chi phí. Khóa hết hạn sau 30 ngày.', { exact: true }).waitFor()
  await page.screenshot({ path: path.join(reportDir, 'vi-buyer-presets.png'), fullPage: true })
  await page.goto(origin + '/dashboard/providers/opencode', { waitUntil: 'load' })
  await page.getByRole('button', { name: /Thêm mô hình$/ }).click()
  const types = page.getByLabel('Loại mô hình', { exact: true })
  for (const [value, label] of [
    ['embedding', 'Nhúng vectơ'], ['image', 'Hình ảnh'],
    ['stt', 'Chuyển giọng nói thành văn bản (STT)'],
    ['tts', 'Chuyển văn bản thành giọng nói (TTS)'], ['llm', 'Trò chuyện / LLM'],
  ]) {
    await types.selectOption({ label })
    if (await types.inputValue() !== value) throw new Error('Custom model wire value changed: ' + value)
  }
  await page.getByText('Giới hạn token (không bắt buộc)', { exact: true }).waitFor()
  for (const description of [
    'Hỗ trợ ảnh đầu vào', 'Hỗ trợ suy luận / tư duy',
    'Không kiểm duyệt / không hạn chế — chấp nhận lời nhắc mà mô hình có bộ lọc từ chối',
  ]) {
    await page.getByText(description, { exact: true }).waitFor()
  }
  let probeRequest
  await page.route('**/api/models/test', async (route) => {
    probeRequest = route.request().postDataJSON()
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, latencyMs: 7 }),
    })
  })
  await page.locator('#add-custom-model-id').fill('smoke-chat-probe')
  await page.getByRole('button', { name: /Kiểm tra/ }).last().click()
  await page.getByText(/Có thể truy cập mô hình$/).waitFor()
  if (probeRequest?.kind !== 'llm' || typeof probeRequest.model !== 'string' ||
    !probeRequest.model.endsWith('/smoke-chat-probe')) {
    throw new Error('The custom-model chat test sent an unexpected request: ' + JSON.stringify(probeRequest))
  }
  await page.unroute('**/api/models/test')
  await page.screenshot({ path: path.join(reportDir, 'vi-custom-model-types.png'), fullPage: true })
  await page.goto(origin + '/dashboard/profile', { waitUntil: 'load' })
  await page.getByRole('switch', { name: 'Điểm danh MiniMax Code hằng ngày', exact: true }).waitFor()
}

async function verifyCompatibleModelEdit(page, origin) {
  const modelId = 'vendor/vi-edit-chat'
  let priorProvider
  for (const [prefix, type] of [
    ['vi-edit-oai', 'openai-compatible'], ['vi-edit-anth', 'anthropic-compatible'],
  ]) {
    const nodeResponse = await page.request.post(origin + '/api/provider-nodes', {
      data: { name: prefix, prefix, type, urlSuffix: prefix },
    })
    if (!nodeResponse.ok()) throw new Error('Compatible node setup failed: ' + await nodeResponse.text())
    const { node } = await nodeResponse.json()
    const seed = await page.request.post(origin + '/api/models/custom', { data: {
      providerAlias: node.id, id: modelId, type: 'llm', name: 'Keep model name',
      caps: { vision: true, tools: true }, contextWindow: 32768, maxOutput: 1024,
    } })
    if (!seed.ok()) throw new Error('Compatible model setup failed: ' + await seed.text())

    await page.goto(origin + '/dashboard/providers/' + encodeURIComponent(node.id), { waitUntil: 'load' })
    const pencil = page.getByTestId('compatible-model-edit')
    await pencil.click()
    const title = page.getByRole('heading', { name: 'Chỉnh sửa mô hình', exact: true })
    await title.waitFor()
    const id = page.locator('#add-custom-model-id')
    const kind = page.locator('#add-custom-model-type')
    if (await id.inputValue() !== modelId || await id.isEditable() || await kind.isEnabled()) {
      throw new Error('Compatible editor must lock the stored id and type')
    }
    const vision = page.getByRole('switch', { name: 'Thị giác', exact: true })
    const reasoning = page.getByRole('switch', { name: 'Suy luận', exact: true })
    if (!await vision.isChecked() || await reasoning.isChecked()) throw new Error('Compatible editor did not prefill caps')
    await vision.click()
    await reasoning.click()
    await page.locator('#add-custom-model-out').fill('2048')
    await page.getByRole('button', { name: 'Lưu', exact: true }).click()
    await title.waitFor({ state: 'hidden' })
    const list = await page.request.get(origin + '/api/models/custom')
    const { models } = await list.json()
    const matches = models.filter((row) => row.providerAlias === node.id && row.id === modelId)
    const saved = matches[0]
    if (matches.length !== 1 || saved.type !== 'llm' || saved.name !== 'Keep model name' ||
        saved.contextWindow !== 32768 || saved.maxOutput !== 2048 ||
        saved.caps.vision !== false || !saved.caps.reasoning || !saved.caps.tools) {
      throw new Error('Compatible editor did not update the same row without losing other fields')
    }
    if (priorProvider && JSON.stringify(models.find((row) => row.providerAlias === priorProvider.providerAlias && row.id === modelId)) !== JSON.stringify(priorProvider)) {
      throw new Error('Compatible editor changed a different provider')
    }
    priorProvider = saved
    await page.reload({ waitUntil: 'load' })
    await pencil.click()
    await title.waitFor()
    if (await vision.isChecked() || !await reasoning.isChecked()) throw new Error('Compatible editor lost saved caps after reload')
  }
}

async function verifyAntigravityEdit(page, origin) {
  await page.goto(origin + '/dashboard/providers/antigravity')
  const pencil = page.getByTestId('registered-model-edit').first()
  await pencil.click()
  const field = page.locator('#add-custom-model-id')
  const model = await field.inputValue()
  const max = page.locator('#add-custom-model-out')
  const caps = async () => (await (await page.request.get(origin + '/api/models/caps?provider=ag')).json()).caps[model]
  const before = await caps()
  if (await page.locator('[data-testid="registered-model-edit"]:disabled').count()) throw new Error('Missing capabilities for a displayed Antigravity model')
  if (!model || await field.isEditable() || Number(await max.inputValue()) !== before.maxOutput) throw new Error('Incorrect catalog edit defaults')
  const vision = page.getByRole('switch', { name: 'Thị giác', exact: true })
  await vision.click()
  await max.fill('511')
  const write = page.waitForResponse(r => r.url().includes('/api/models/catalog-edit?') && r.request().method() === 'PUT')
  await page.getByRole('button', { name: 'Lưu', exact: true }).click()
  if (!(await write).ok()) throw new Error('Antigravity catalog edit rejected')
  const saved = await caps()
  if (saved.maxOutput !== 511 || saved.vision === before.vision) throw new Error('Antigravity edit not effective')
  await page.reload()
  await pencil.click()
  if (await field.inputValue() !== model || Number(await max.inputValue()) !== 511 || await vision.isChecked() !== saved.vision) throw new Error('Antigravity edit lost after reload')
  const { models } = await (await page.request.get(origin + '/api/models/custom')).json()
  if (models.some(m => ['ag', 'antigravity'].includes(m.providerAlias) && m.id === model)) throw new Error('Editing duplicated a registry model')
}

async function verifyStableReleaseUi(page, origin) {
  if (!fs.existsSync('src/components/PlaygroundView.svelte')) return
  await page.goto(origin + '/dashboard/playground', { waitUntil: 'load' })
  await page.getByRole('heading', { name: 'Thử nghiệm', exact: true }).waitFor()
  const model = page.getByLabel('Mô hình dùng để trò chuyện', { exact: true })
  const prompt = page.getByLabel('Lời nhắc cần gửi', { exact: true })
  await model.fill('vendor/keep-model-id')
  await prompt.fill('Keep operator text unchanged')
  if (await model.inputValue() !== 'vendor/keep-model-id' ||
      await prompt.inputValue() !== 'Keep operator text unchanged') {
    throw new Error('Playground localization changed operator input')
  }
  await page.getByText('Khóa API (không bắt buộc)', { exact: true }).waitFor()
  await page.screenshot({ path: path.join(reportDir, 'vi-playground.png'), fullPage: true })

  await page.goto(origin + '/dashboard/providers/opencode', { waitUntil: 'load' })
  await page.getByTitle('Chỉnh sửa khả năng', { exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Khả năng của mô hình', exact: true })
  await dialog.waitFor()
  await dialog.getByText('Đọc PDF / tài liệu', { exact: true }).waitFor()
  await dialog.getByText('Số token đầu ra tối đa', { exact: true }).waitFor()
  const vision = dialog.getByLabel('Giá trị Thị giác', { exact: true })
  const context = dialog.getByLabel('Giá trị Cửa sổ ngữ cảnh', { exact: true })
  await vision.selectOption('false')
  await context.fill('64000')
  const endpoint = (response) => new URL(response.url()).pathname.endsWith('/caps') &&
    response.request().method() === 'PUT'
  const saved = page.waitForResponse(endpoint)
  await dialog.getByRole('button', { name: 'Lưu', exact: true }).click()
  const savedResponse = await saved
  const sent = savedResponse.request().postDataJSON()
  if (!savedResponse.ok() || Object.keys(sent.capsOverride).length !== 2 ||
      sent.capsOverride.vision !== false || sent.capsOverride.contextWindow !== 64000) {
    throw new Error('Localized capability editor changed sparse API keys or values: ' + JSON.stringify(sent))
  }
  await dialog.getByText('Đã lưu.', { exact: true }).waitFor()
  if (await context.inputValue() !== '64000' || await vision.inputValue() !== 'false') {
    throw new Error('Localized capability editor did not restore saved values')
  }
  await page.screenshot({ path: path.join(reportDir, 'vi-model-capabilities.png'), fullPage: true })
  await vision.selectOption('')
  await context.fill('')
  const cleared = page.waitForResponse(endpoint)
  await dialog.getByRole('button', { name: 'Lưu', exact: true }).click()
  const clearedResponse = await cleared
  if (!clearedResponse.ok() || Object.keys(clearedResponse.request().postDataJSON().capsOverride).length) {
    throw new Error('Auto fields must be omitted from the capability override')
  }
  await dialog.getByText('Đã lưu.', { exact: true }).waitFor()
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).filter({ hasText: 'Đóng' }).click()
  await dialog.waitFor({ state: 'hidden' })
}

async function run(binary, locale, port) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), '9router-vi-smoke-'))
  const homeDir = path.join(dataDir, 'home')
  const openCodeDir = path.join(homeDir, '.config', 'opencode')
  fs.mkdirSync(openCodeDir, { recursive: true })
  const openCodePath = path.join(openCodeDir, 'opencode.json')
  const dashboardPassword = 'smoke-dashboard-password-only'
  fs.writeFileSync(openCodePath, JSON.stringify({
    provider: {
      other: { npm: 'test-only', models: { private: { name: 'Keep this' } } },
      '9router': {
        npm: '@ai-sdk/openai-compatible', name: 'Keep gateway options',
        options: { apiKey: 'smoke-test-token', timeout: 12345 },
        models: { 'previous-model': { name: 'Keep saved model', variants: { custom: { temperature: 0.2 } } } },
      },
    },
    agent: { reviewer: { model: 'other/private' } },
  }, null, 2))
  const log = fs.openSync(path.join(dataDir, 'server.log'), 'w')
  const server = spawn(path.resolve(binary), ['--auto-update=false'], {
    env: { ...process.env, HOME: homeDir, USERPROFILE: homeDir, XDG_CONFIG_HOME: path.join(homeDir, '.config'), HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, AUTO_UPDATE: 'false', INITIAL_PASSWORD: dashboardPassword },
    stdio: ['ignore', log, log],
  })
  const origin = `http://127.0.0.1:${port}`
  const errors = []
  let currentPage
  try {
    for (let i = 0; i < 120; i++) {
      if (server.exitCode !== null) throw new Error(`Gateway exited with ${server.exitCode}`)
      try { if ((await fetch(origin + '/health')).ok) break } catch { /* startup */ }
      if (i === 119) throw new Error('Gateway startup timed out')
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
    const samples = []
    const externalAssets = new Set()
    for (let i = 0; i < 3; i++) {
      const context = await browser.newContext({ serviceWorkers: 'block' })
      const page = await context.newPage()
      currentPage = page
      page.on('pageerror', (error) => errors.push(String(error)))
      page.on('request', (req) => {
        if (['document', 'script', 'stylesheet', 'font', 'image'].includes(req.resourceType()) &&
          /^https?:/.test(req.url()) && new URL(req.url()).origin !== origin) externalAssets.add(req.url())
      })
      const login = await context.request.post(origin + '/api/auth/login', { data: { password: dashboardPassword } })
      if (!login.ok()) throw new Error('Smoke dashboard login failed: ' + await login.text())
      await page.goto(origin + routes[0], { waitUntil: 'load' })
      await page.locator('aside').waitFor({ timeout: 30000 })
      const metrics = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0]
        const resources = performance.getEntriesByType('resource')
        return {
          bytesTransferred: nav.transferSize + resources.reduce((n, r) => n + r.transferSize, 0),
          requests: resources.length + 1,
          loadMs: Math.round(nav.loadEventEnd),
          readyMs: Math.round(performance.now()),
          lang: document.documentElement.lang,
        }
      })
      if (locale === 'vi' && metrics.lang !== 'vi') throw new Error('Missing Vietnamese document language')
      samples.push(metrics)
      if (i === 0) {
        const text = await page.locator('body').innerText()
        if (locale === 'vi') {
          for (const label of ['Cài đặt', 'Nhà cung cấp', 'Điểm truy cập']) {
            if (!text.includes(label)) throw new Error(`Missing Vietnamese navigation label: ${label}`)
          }
          if (text.includes('Change the default dashboard password')) throw new Error('Tunnel security warning was not localized')
          await page.evaluate(() => document.fonts.ready)
          const vietnameseFont = await page.evaluate(() => performance.getEntriesByType('resource').some((r) => /inter-vietnamese/.test(r.name)))
          if (!vietnameseFont) throw new Error('Vietnamese font subset was not served')
        }
        for (const route of routes) {
          await page.goto(origin + route, { waitUntil: 'load' })
          await page.locator('aside').waitFor()
          if (locale === 'vi' && route === '/dashboard/usage') {
            await page.getByText('Chưa ghi nhận yêu cầu nào', { exact: true }).waitFor()
          }
          if (locale === 'vi' && route === '/dashboard/skills') {
            await page.getByRole('heading', { name: '9router-go (Bắt đầu)', exact: true }).waitFor()
            await page.getByRole('heading', { name: 'Tạo hình ảnh', exact: true }).waitFor()
            await page.getByText(/^Hãy đọc và sử dụng kỹ năng này:/).first().waitFor()
          }
          if (route === '/dashboard/media-providers/image') {
            await page.locator('a[href="/dashboard/media-providers/image/codex"]').click()
            await page.getByRole('heading', { name: 'OpenAI Codex', exact: true }).waitFor()
            for (const model of ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst']) {
              await page.getByText(model, { exact: true }).first().waitFor()
              const picker = page.locator('select').filter({ has: page.locator(`option[value="${model}"]`) })
              await picker.selectOption(model)
              if (await picker.inputValue() !== model) throw new Error('Codex image model could not be selected: ' + model)
            }
            await page.screenshot({ path: path.join(reportDir, `${locale}-codex-image-models.png`), fullPage: true })
          }
          if (locale === 'vi') await page.screenshot({ path: path.join(reportDir, route.split('/').pop() + '.png'), fullPage: true })
        }
        if (locale === 'vi') {
          await verifyReleaseUi(page, origin)
          await verifyCompatibleModelEdit(page, origin)
          await verifyAntigravityEdit(page, origin)
          await verifyStableReleaseUi(page, origin)
        }
        // Seed three gateway combos, select only two, and exercise the real
        // dashboard -> HTTP handler -> JSONC writer path without any LLM call.
        for (const name of ['vi-sync-one', 'vi-sync-two', 'vi-sync-unselected']) {
          const response = await page.request.post(origin + '/api/combos', {
            data: { name, models: ['oc/smoke-test-only'], strategy: 'fallback' },
          })
          if (!response.ok()) throw new Error('Could not seed test combo: ' + await response.text())
        }
        await page.goto(origin + '/dashboard/cli-tools', { waitUntil: 'load' })
        await page.locator('[role="button"]').filter({ has: page.getByText('OpenCode', { exact: true }) }).click()
        if (locale === 'vi') await page.getByPlaceholder('Để trống để giữ token đã lưu…').waitFor()
        await page.getByTestId('opencode-select-models').click()
        for (const value of ['vi-sync-one', 'vi-sync-two']) {
          await page.locator(`button[value="${value}"]`).click()
        }
        await page.keyboard.press('Escape')
        await page.getByTestId('opencode-active-model').selectOption('vi-sync-two')
        await page.getByTestId('opencode-subagent-model').selectOption('vi-sync-one')
        const applied = page.waitForResponse((response) => response.url().endsWith('/api/cli-tools/opencode-settings') && response.request().method() === 'POST')
        await page.getByTestId('cli-tool-apply').click()
        const appliedResponse = await applied
        if (!appliedResponse.ok()) throw new Error('OpenCode apply failed: ' + await appliedResponse.text())
        if (locale === 'vi') await page.getByText(/Đã áp dụng cài đặt vào cấu hình OpenCode!/).waitFor()
        const config = JSON.parse(fs.readFileSync(openCodePath, 'utf8'))
        const own = config.provider['9router']
        const savedModels = Object.keys(own.models).sort()
        if (JSON.stringify(savedModels) !== JSON.stringify(['previous-model', 'vi-sync-one', 'vi-sync-two'])) throw new Error('Applied models differ from explicit selection: ' + savedModels.join(', '))
        if (config.model !== '9router/vi-sync-two' || config.agent.explorer.model !== '9router/vi-sync-one') throw new Error('OpenCode default or explorer model was not saved')
        if (own.options.apiKey !== 'smoke-test-token' || own.options.timeout !== 12345 || own.models['previous-model'].variants.custom.temperature !== 0.2 || !config.provider.other) throw new Error('OpenCode custom settings were lost')
        const readback = await page.request.get(origin + '/api/cli-tools/opencode-settings')
        const readbackText = await readback.text()
        if (readbackText.includes('smoke-test-token')) throw new Error('OpenCode GET exposed the stored token')
        const state = JSON.parse(readbackText).currentConfig
        if (state.activeModel !== 'vi-sync-two' || state.models.length !== 3) throw new Error('OpenCode settings read-back differs from the saved selection')
        if (locale === 'vi') {
          const dialog = page.getByTestId('cli-tool-dialog')
          const bounds = await dialog.boundingBox()
          if (!bounds || bounds.y < 0 || bounds.y + bounds.height > page.viewportSize().height) throw new Error('OpenCode dialog exceeds the desktop viewport')
          await dialog.evaluate((element) => { element.scrollTop = 0 })
          await page.screenshot({ path: path.join(reportDir, 'opencode-model-selection.png'), fullPage: true })
        }
        await page.setViewportSize({ width: 390, height: 844 })
        if (locale === 'vi') {
          await page.goto(origin + '/dashboard/cli-tools', { waitUntil: 'load' })
          await page.locator('[role="button"]').filter({ has: page.getByText('OpenCode', { exact: true }) }).click()
          await page.getByTestId('opencode-active-model').selectOption('vi-sync-two')
          const dialog = page.getByTestId('cli-tool-dialog')
          const bounds = await dialog.boundingBox()
          if (!bounds || bounds.x < 0 || bounds.y < 0 || bounds.x + bounds.width > 390 || bounds.y + bounds.height > 844) throw new Error('OpenCode dialog exceeds the mobile viewport')
          await page.getByTestId('cli-tool-apply').scrollIntoViewIfNeeded()
          await page.getByTestId('cli-tool-apply').click({ trial: true })
          await dialog.evaluate((element) => { element.scrollTop = 0 })
          await dialog.getByRole('heading', { name: 'OpenCode', exact: false }).click({ trial: true })
          await page.screenshot({ path: path.join(reportDir, 'mobile-opencode.png'), fullPage: true })
        }
        await page.goto(origin + '/dashboard/profile', { waitUntil: 'load' })
        if (locale === 'vi') {
          await page.waitForFunction(() => /Cài đặt|Hiển thị/.test(document.body.innerText))
          await page.screenshot({ path: path.join(reportDir, 'mobile-settings.png'), fullPage: true })
        }
      }
      await context.close()
    }
    if (errors.length) throw new Error('Browser errors: ' + errors.join('\n'))
    if (externalAssets.size) throw new Error('Third-party assets: ' + [...externalAssets].join(', '))
    const result = { locale, binaryBytes: fs.statSync(binary).size, steadyRssBytes: rss(server.pid), samples }
    results.push(result)
    fs.writeFileSync(path.join(reportDir, 'smoke.json'), JSON.stringify({ results, routes, errors }, null, 2) + '\n')
    console.log(JSON.stringify(result))
  } catch (error) {
    fs.copyFileSync(path.join(dataDir, 'server.log'), path.join(reportDir, `${locale}-server.log`))
    fs.writeFileSync(path.join(reportDir, `${locale}-failure.json`), JSON.stringify({ error: String(error), browserErrors: errors, url: currentPage?.url() }, null, 2))
    if (currentPage && !currentPage.isClosed()) {
      await currentPage.screenshot({ path: path.join(reportDir, `${locale}-failure.png`), fullPage: true }).catch(() => {})
      fs.writeFileSync(path.join(reportDir, `${locale}-failure.html`), await currentPage.content().catch(() => ''))
    }
    throw error
  } finally {
    server.kill('SIGTERM')
    await new Promise((resolve) => server.exitCode !== null ? resolve() : server.once('exit', resolve))
    fs.closeSync(log)
    fs.rmSync(dataDir, { recursive: true, force: true })
  }
}

try {
  await run('../9router-go-en', 'en', 20571)
  await run('../9router-go-linux-amd64', 'vi', 20572)
} finally {
  await browser.close()
}
