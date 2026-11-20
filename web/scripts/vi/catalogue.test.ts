import { describe, expect, test } from 'bun:test'
import { compile } from 'svelte/compiler'
import { collect, localize } from './catalogue.mjs'

describe('Vietnamese build overlay', () => {
  test('changes UI labels without changing routes, wire values, examples or icon names', () => {
    const source = `<script lang="ts">
      const modes = [{ value: 'active', label: 'Active' }]
      const payload = { model: 'openai/gpt-4o', role: 'user', content: 'Hello world', name: 'Provider' }
      const settingsKey = 'Settings'
      let error = ''
      function fail() { error = 'Name is required'; alert('Delete this connection?') }
    </script>
    <a href="/settings" title="Settings">Settings</a>
    <input name="apiKey" placeholder="Search models" value="Active" />
    <select><option value="active">Active</option></select>
    <span class="material-symbols-outlined">settings</span>
    <code>curl --header 'Active'</code><pre>Settings</pre>
    <p>{modes.length > 0 ? 'Active' : 'Settings'}</p>`
    const vi = {
      Active: 'Đang hoạt động', Settings: 'Cài đặt',
      'Name is required': 'Vui lòng nhập tên',
      'Delete this connection?': 'Xóa kết nối này?',
      'Search models': 'Tìm mô hình',
    }
    const output = localize(source, 'Contract.svelte', vi)
    expect(output).toContain('label: "Đang hoạt động"')
    expect(output).toContain('>Cài đặt</a>')
    expect(output).toContain('value="active"')
    expect(output).toContain('value="Active"')
    expect(output).toContain("value: 'active'")
    expect(output).toContain("model: 'openai/gpt-4o', role: 'user', content: 'Hello world', name: 'Provider'")
    expect(output).toContain("const settingsKey = 'Settings'")
    expect(output).toContain('href="/settings"')
    expect(output).toContain('>settings</span>')
    expect(output).toContain("<code>curl --header 'Active'</code><pre>Settings</pre>")
    compile(output, { filename: 'Contract.svelte' })
  })

  test('preserves all interpolations and permits Vietnamese word order', () => {
    const source = '<script>function remove(name, count) { alert(`Delete ${count} keys from ${name}?`) }</script>'
    const key = 'Delete __VI_EXPR_0__ keys from __VI_EXPR_1__?'
    const output = localize(source, 'Delete.svelte', { [key]: 'Xóa __VI_EXPR_0__ khóa của __VI_EXPR_1__?' })
    expect(output).toContain('`Xóa ${count} khóa của ${name}?`')
    expect(() => localize(source, 'Delete.svelte', { [key]: 'Xóa tất cả?' })).toThrow('Interpolation mismatch')
    compile(output, { filename: 'Delete.svelte' })
  })

  test('quotes, braces and markup in translations cannot create executable markup', () => {
    const source = '<button title="Delete">Delete</button>'
    const output = localize(source, 'Escaping.svelte', { Delete: 'Xóa "{test}" <script>' })
    expect(output).toContain('&quot;&#123;test&#125;&quot; &lt;script&gt;')
    compile(output, { filename: 'Escaping.svelte' })
  })

  test('blocks missing translations and keeps operator-controlled content intact', () => {
    const source = '<h1>Settings</h1><p>{provider.name}</p><input bind:value={name} />'
    expect(() => localize(source, 'Missing.svelte', {})).toThrow('Missing Vietnamese translation')
    expect(localize(source, 'Missing.svelte', { Settings: 'Cài đặt' })).toContain('{provider.name}')
  })

  test('localizes explicit display locales and retains concatenation whitespace', () => {
    const source = `<script>const options = { label: 'Delete ' }; const date = new Intl.DateTimeFormat('en-US')</script><p>Delete</p>`
    const output = localize(source, 'Spacing.svelte', { Delete: 'Xóa' })
    expect(output).toContain('label: "Xóa "')
    expect(output).toContain('Intl.DateTimeFormat("vi-VN")')
  })

  test('never translates comparisons, event handlers or CSS branches', () => {
    const source = `<script>let status = 'Active'</script><button class={status === 'Active' ? 'bg-red-500' : 'bg-blue-500'} onclick={() => status = 'Active'}>{status === 'Active' ? 'Enabled' : 'Disabled'}</button>`
    const targets = collect(source, 'Branches.svelte')
    expect(targets.map((t: { key: string }) => t.key).sort()).toEqual(['Disabled', 'Enabled'])
  })

  test('translates display branches nested inside a message template', () => {
    const source = '<script>function run(n) { alert(`${n} connection${n === 1 ? "" : "s"} saved`) }</script>'
    const vi = { '__VI_EXPR_0__ connection__VI_EXPR_1__ saved': 'Đã lưu __VI_EXPR_0__ kết nối__VI_EXPR_1__', s: '' }
    const output = localize(source, 'Plural.svelte', vi)
    expect(output).toContain('`Đã lưu ${n} kết nối${n === 1 ? "" : ""}`')
    compile(output, { filename: 'Plural.svelte' })
  })

  test('preserves utility classes stored under UI-like object keys', () => {
    const source = `<script>const theme = { title: 'text-red-900 dark:text-red-100', description: 'bg-amber-50 border-amber-200', label: 'Risk Notice' }</script><p>{theme.label}</p>`
    const targets = collect(source, 'Theme.svelte')
    expect(targets.map((t: { key: string }) => t.key)).toEqual(['Risk Notice'])
    const output = localize(source, 'Theme.svelte', { 'Risk Notice': 'Cảnh báo rủi ro' })
    expect(output).toContain("title: 'text-red-900 dark:text-red-100'")
    expect(output).toContain("description: 'bg-amber-50 border-amber-200'")
    compile(output, { filename: 'Theme.svelte' })
  })

  test('translates derived warnings, notice text and dynamic attributes without changing request text', () => {
    const source = `<script>
      let saved = true
      let unsafeReason = $derived(saved ? 'Change the default password' : 'Enable login')
      let selectedProviderLabel = $derived(saved ? 'All providers' : 'Selected provider')
      const backupNote = 'Backup saved'
      let notice = { type: 'success', text: 'Settings applied' }
      const payload = { type: 'text', text: 'Settings applied' }
    </script>
    <input placeholder={saved ? 'Keep saved token' : 'Enter a token'} />
    <p title={saved ? 'Settings applied' : 'Enable login'}>{unsafeReason} {notice.text} {backupNote}</p>`
    const output = localize(source, 'Notice.svelte', {
      'Change the default password': 'Hãy đổi mật khẩu mặc định',
      'Enable login': 'Bật đăng nhập', 'Backup saved': 'Đã lưu bản sao',
      'All providers': 'Mọi nhà cung cấp', 'Selected provider': 'Nhà cung cấp đã chọn',
      'Settings applied': 'Đã áp dụng cài đặt',
      'Keep saved token': 'Giữ token đã lưu', 'Enter a token': 'Nhập token',
    })
    expect(output).toContain('Hãy đổi mật khẩu mặc định')
    expect(output).toContain('saved ? "Mọi nhà cung cấp" : "Nhà cung cấp đã chọn"')
    expect(output).toContain('Đã lưu bản sao')
    expect(output).toContain('text: "Đã áp dụng cài đặt"')
    expect(output).toContain("const payload = { type: 'text', text: 'Settings applied' }")
    expect(output).toContain('placeholder={saved ? "Giữ token đã lưu" : "Nhập token"}')
    expect(output).toContain('title={saved ? "Đã áp dụng cài đặt" : "Bật đăng nhập"}')
    compile(output, { filename: 'Notice.svelte' })
  })

  test('can move a technical acronym after its translated label', () => {
    const source = '<p>{`${tool.category.toUpperCase()} tool`}</p>'
    const output = localize(source, 'Tool.svelte', { '__VI_EXPR_0__ tool': 'Công cụ __VI_EXPR_0__' })
    expect(output).toBe('<p>{`Công cụ ${tool.category.toUpperCase()}`}</p>')
    compile(output, { filename: 'Tool.svelte' })
  })

  test('translates KPI supporting text without changing numeric formatting', () => {
    const source = '<script>function fmtSuccessSubtext(total) { if (!total) return "No requests recorded"; return `${total.toLocaleString()} success` }</script><p>{fmtSuccessSubtext(0)}</p>'
    const output = localize(source, 'Summary.svelte', {
      'No requests recorded': 'Chưa ghi nhận yêu cầu nào',
      '__VI_EXPR_0__ success': '__VI_EXPR_0__ thành công',
    })
    expect(output).toContain('return "Chưa ghi nhận yêu cầu nào"')
    expect(output).toContain('`${total.toLocaleString()} thành công`')
    compile(output, { filename: 'Summary.svelte' })
  })

  test('rejects altered documented placeholders and shell commands remain verbatim', () => {
    const source = '<p>Use &#123;&#123;prompt&#125;&#125; here</p><button>git diff</button><input placeholder="us-east-1" />'
    expect(() => localize(source, 'Examples.svelte', { 'Use {{prompt}} here': 'Dùng {{lời nhắc}} tại đây' })).toThrow('Technical example changed')
    const output = localize(source, 'Examples.svelte', { 'Use {{prompt}} here': 'Dùng {{prompt}} tại đây' })
    expect(output).toContain('>git diff</button>')
    expect(output).toContain('placeholder="us-east-1"')
  })

  test('distinguishes a product display label from executable commands', () => {
    const source = '<script>const skill = { label: "9router-go (Entry)" }</script><p>{skill.label}</p><button>9router-go update</button><button>9router-go --port 20130</button>'
    const output = localize(source, 'Skill.svelte', { '9router-go (Entry)': '9router-go (Bắt đầu)' })
    expect(output).toContain('label: "9router-go (Bắt đầu)"')
    expect(output).toContain('>9router-go update</button>')
    expect(output).toContain('>9router-go --port 20130</button>')
    compile(output, { filename: 'Skill.svelte' })
  })

  test('translates scoped Svelte display constants while preserving status values and comparisons', () => {
    const source = `<script>let ci = { outcome: 'failed', credit: 0 }</script>
      {#if ci}
        {@const outcome = ci.outcome === 'failed' ? 'failed' : 'done'}
        {@const ciLabel = ci.outcome === 'done' ? \`+\${ci.credit}\` : 'Check in'}
        {@const countdownLabel = ci.credit ? \`in \${ci.credit}\` : \`expires in \${ci.credit}\`}
        <button title={countdownLabel}>{ciLabel}</button>
        <code>{#if ci}{@const exampleLabel = 'Check in'}{exampleLabel}{/if}</code>
      {/if}`
    const output = localize(source, 'Checkin.svelte', {
      'Check in': 'Điểm danh',
      'in __VI_EXPR_0__': 'sau __VI_EXPR_0__',
      'expires in __VI_EXPR_0__': 'hết hạn sau __VI_EXPR_0__',
    })
    expect(output).toContain(': "Điểm danh"}')
    expect(output).toContain('`hết hạn sau ${ci.credit}`')
    expect(output).toContain("outcome: 'failed'")
    expect(output).toContain("ci.outcome === 'failed' ? 'failed' : 'done'")
    expect(output).toContain("ci.outcome === 'done'")
    expect(output).toContain("<code>{#if ci}{@const exampleLabel = 'Check in'}{exampleLabel}{/if}</code>")
    compile(output, { filename: 'Checkin.svelte' })
  })

  test('translates capability descriptions and inline each metadata while preserving ids and commands', () => {
    const source = `<script>
      const capabilities = { vision: { label: 'Vision', desc: 'Supports image input' } }
      const commands = { desc: 'git diff, status, log, branch' }
    </script>
    <p>{capabilities.vision.desc}</p>
    {#each [{ id: 'standard', label: 'Standard', desc: 'Balanced savings', value: 'Balanced savings' }] as mode (mode.id)}
      <button value={mode.id} title={mode.desc}>{mode.label}</button>
    {/each}
    <code>{#each [{ id: 'example', desc: 'Supports image input' }] as sample (sample.id)}{sample.desc}{/each}</code>`
    const output = localize(source, 'Capabilities.svelte', {
      Vision: 'Thị giác', 'Supports image input': 'Hỗ trợ ảnh đầu vào',
      Standard: 'Tiêu chuẩn', 'Balanced savings': 'Cân bằng mức tiết kiệm',
    })
    expect(output).toContain('desc: "Hỗ trợ ảnh đầu vào"')
    expect(output).toContain("id: 'standard', label: \"Tiêu chuẩn\", desc: \"Cân bằng mức tiết kiệm\", value: 'Balanced savings'")
    expect(output).toContain("desc: 'git diff, status, log, branch'")
    expect(output).toContain("<code>{#each [{ id: 'example', desc: 'Supports image input' }]")
    compile(output, { filename: 'Capabilities.svelte' })
  })
})
