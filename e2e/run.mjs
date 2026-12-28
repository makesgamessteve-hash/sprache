// Walks through the built app in a phone-sized browser. Claude is simulated:
// no key is needed and nothing is spent. Needs `npm run build` and Playwright.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { preview } from 'vite'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

mkdirSync('e2e/shots', { recursive: true })
const server = await preview({ preview: { port: 4179 }, logLevel: 'error' })
const url = 'http://localhost:4179/'
const browser = await chromium.launch()
const problems = []
let requests = []
let fail = false

const LEMMAS = { era: 'essere', C: 'ci', volta: 'volta', pezzo: 'pezzo', legno: 'legno', dorme: 'dormire' }
const JA = [
  ['私', '私', 'わたし'], ['は', 'は', ''], ['昨日', '昨日', 'きのう'], ['図書館', '図書館', 'としょかん'], ['で', 'で', ''],
  ['本', '本', 'ほん'], ['を', 'を', ''], ['読みました', '読む', 'よみました'],
]
function answer(body) {
  const props = body.output_config.format.schema.properties
  const content = body.messages[0].content
  if (props.entries) {
    const words = [...content.split('<words>')[1].matchAll(/^(\d+)\. (.+?)(?: \(in the text.*)?$/gm)]
    return { entries: words.map(([, i, w]) => ({ i: +i, d: w === 'legno' ? 'il legno' : w, m: `meaning of ${w}`, p: 'noun', r: 'よみ' })) }
  }
  if (props.translation) return { translation: 'Once upon a time there was a piece of wood.' }
  if (/[\u3040-\u30ff]/.test(content)) return { words: JA.map(([s, l, r]) => ({ s, l, r, v: 5 })) }
  return {
    words: (content.match(/\p{L}+['’]?/gu) ?? []).map((s) => ({
      s, l: s === 'Pinocchio' ? '*' : (LEMMAS[s] ?? ''), v: ['un', 'di', 'una'].includes(s) ? 1 : 4,
    })),
  }
}

async function device() {
  const context = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block', acceptDownloads: true })
  await context.route('https://api.anthropic.com/**', async (route) => {
    const request = route.request()
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers })
    if (request.method() === 'GET') return route.fulfill({ headers, json: { id: 'x', type: 'model' } })
    if (fail) return route.fulfill({ status: 401, headers, json: { type: 'error', error: { type: 'authentication_error', message: 'x' } } })
    const body = request.postDataJSON()
    requests.push(body)
    await route.fulfill({
      headers,
      json: {
        id: 'm', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn',
        content: [{ type: 'text', text: JSON.stringify(answer(body)) }],
        usage: { input_tokens: 500, output_tokens: 500 },
      },
    })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/401/.test(m.text()) && problems.push(m.text()))
  await page.goto(url)
  return page
}
const shot = (page, name) => page.screenshot({ path: `e2e/shots/${name}.png` })
const button = (page, name) => page.getByRole('button', { name })
const settled = (page) => page.getByText(/finding the words|Looking up new/).waitFor({ state: 'detached' })

try {
  // Set up
  const page = await device()
  await shot(page, '1-start')
  await page.getByLabel('Claude API key').fill('sk-ant-test-secret')
  await page.getByLabel('Model').selectOption('claude-opus-5-6')
  await button(page, 'Save').click()
  await page.getByLabel('Language to learn').selectOption('it')
  await page.getByLabel('Your level').selectOption({ label: 'A1' })
  await button(page, 'Add language').click()

  // Add and read a text
  const story = "C'era una volta un pezzo di legno. Pinocchio dorme.\n\n" + 'Il gatto beve il latte. '.repeat(80)
  await page.getByLabel('or paste the text').fill(story)
  await page.getByLabel('Title', { exact: true }).fill('Pinocchio')
  await shot(page, '2-add')
  await button(page, 'Start reading').click()
  await page.locator('.text .new').first().waitFor()
  await settled(page)
  const status = (word) => page.locator('.text span', { hasText: new RegExp(`^${word}$`) }).first()
  assert.match(await status('legno').getAttribute('class'), /new/)
  assert.match(await status('un').getAttribute('class'), /known/, 'words below the level start as known')
  assert.match(await status('Pinocchio').getAttribute('class'), /ignored/)
  const shown = await page.locator('.text').textContent()
  assert.ok(story.startsWith(shown.trimEnd()), 'the text is shown unchanged')

  await status('legno').click()
  await page.getByText('meaning of legno').waitFor()
  assert.match(await status('legno').getAttribute('class'), /learning/)
  await button(page, 'Translate sentence').click()
  await page.getByText('Once upon a time').waitFor()
  await shot(page, '3-reader')
  await page.waitForTimeout(300)
  const asked = requests.length

  // Known words: a tap does nothing, a long press opens them
  await button(page, 'Close').click()
  await status('un').click()
  assert.equal(await page.locator('.panel').count(), 0)
  const box = await status('un').boundingBox()
  await page.mouse.move(box.x + 4, box.y + 8)
  await page.mouse.down()
  await page.waitForTimeout(600)
  await page.mouse.up()
  await button(page, 'I forgot this').click()
  await page.getByText('meaning of un').waitFor()
  assert.match(await status('un').getAttribute('class'), /learning/)
  await button(page, 'Close').click()

  // Finish the page, undo, finish again
  await button(page, /Mark the remaining/).click()
  await page.waitForFunction(() => !document.querySelector('.text .new'))
  await button(page, 'Undo').click()
  await page.locator('.text .new').first().waitFor()
  await button(page, /Mark the remaining/).click()
  await button(page, 'Next').click()
  await page.getByText('Page 2 of 2').waitFor()
  await settled(page)
  assert.equal(await page.locator('.text .new').count(), 0, 'known words need no help on the next page')
  assert.equal(requests.length, asked + 1, 'nothing is requested twice')

  // Reading position survives a restart
  await page.goto(url)
  await page.reload()
  await page.getByText('Page 2 of 2').waitFor()
  await page.waitForTimeout(200)
  await shot(page, '4-texts')

  // Practise
  await page.getByRole('link', { name: /Practise/ }).click()
  await page.locator('mark').waitFor()
  await button(page, 'Show answer').click()
  await shot(page, '5-practise')
  for (let i = 0; i < 12 && !(await page.getByText('Session finished').count()); i++) {
    if (await button(page, 'Show answer').count()) await button(page, 'Show answer').click()
    await button(page, /^(Good|Easy)/).last().click()
    await page.waitForTimeout(60)
  }
  await page.getByText('Session finished').waitFor()

  // Words
  await page.getByRole('link', { name: 'Words' }).click()
  await button(page, /il legno/).click()
  await page.getByLabel('Meaning', { exact: true }).fill('timber')
  await button(page, 'Save').click()
  await page.getByText('timber').waitFor()
  await shot(page, '6-words')

  // Japanese
  await page.getByRole('link', { name: 'Settings' }).click()
  await button(page, 'Add a language').click()
  await page.getByLabel('Language to learn').selectOption('ja')
  assert.ok(await page.getByLabel(/Show pronunciation/).isChecked())
  await button(page, 'Add language').click()
  await page.getByRole('link', { name: 'Read' }).click()
  await page.getByRole('link', { name: 'Add a text' }).click()
  await page.getByLabel('Text file').setInputFiles({ name: '日記.txt', mimeType: 'text/plain', buffer: Buffer.from('私は昨日図書館で本を読みました。') })
  await button(page, 'Start reading').click()
  await page.locator('ruby').first().waitFor()
  await settled(page)
  assert.deepEqual(await page.locator('rt').allTextContents(), ['わたし', 'きのう', 'としょかん', 'ほん', 'よ'])
  await status('図書館').or(page.locator('.text span', { hasText: '図書館' })).first().click()
  await button(page, 'I know this').click()
  await page.waitForFunction(() => document.querySelectorAll('rt').length === 4)
  await page.locator('.text span', { hasText: '読' }).click()
  await shot(page, '7-japanese')

  // Export, then import on a second device
  await page.getByRole('link', { name: 'Settings' }).click()
  await shot(page, '8-settings')
  const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'Export backup').click()])
  const file = 'e2e/shots/backup.json'
  await download.saveAs(file)
  const backup = JSON.parse(readFileSync(file, 'utf8'))
  assert.ok(!readFileSync(file, 'utf8').includes('secret'), 'the key is not exported')
  assert.deepEqual([backup.languages.length, backup.texts.length], [2, 2])

  const second = await device()
  await button(second, 'Do this later').waitFor()
  await second.getByRole('link', { name: 'Import a backup' }).click()
  writeFileSync('e2e/shots/broken.json', '{"app":"sprache","format":1}')
  await second.getByLabel('Import backup').setInputFiles('e2e/shots/broken.json')
  await second.getByText('This backup is damaged').waitFor()
  await second.getByLabel('Import backup').setInputFiles(file)
  await second.getByText(/Italian, Japanese/).waitFor()
  await button(second, 'Add to this device').click()
  await second.getByText('Import finished').waitFor()
  await second.getByLabel('Current language').selectOption('it')
  await second.getByRole('link', { name: 'Words' }).click()
  await second.getByText('timber').waitFor()
  await second.getByRole('link', { name: 'Read' }).click()
  await second.getByRole('link', { name: 'Pinocchio' }).click()
  await second.getByText('Page 2 of 2').waitFor()

  // A deleted text stays deleted, unless you ask for it
  await second.getByRole('link', { name: '‹ Texts' }).click()
  second.on('dialog', (d) => d.accept())
  await button(second, 'Delete').click()
  await second.getByText('No texts yet').waitFor()
  for (const wanted of [false, true]) {
    await second.getByRole('link', { name: 'Settings', exact: true }).click()
    await second.getByLabel('Import backup').setInputFiles(file)
    if (wanted) await second.getByLabel(/Also bring back 1 text/).check()
    await button(second, 'Add to this device').click()
    await button(second, 'Add to this device').waitFor({ state: 'detached' })
    await second.getByRole('link', { name: 'Read' }).click()
    if (wanted) await second.getByRole('link', { name: 'Pinocchio' }).waitFor()
    else await second.getByText('No texts yet').waitFor()
  }

  // A rejected key gives a clear message and the text stays readable
  fail = true
  await page.getByRole('link', { name: 'Read' }).click()
  await page.getByRole('link', { name: 'Add a text' }).click()
  await page.getByLabel('or paste the text').fill('猫がいる。')
  await button(page, 'Start reading').click()
  await page.getByText('did not accept the API key').waitFor()
  await page.locator('.text', { hasText: '猫がいる。' }).waitFor()

  // Dark mode, and no screen wider than the phone
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.getByRole('link', { name: '‹ Texts' }).click()
  await page.getByRole('link', { name: '日記' }).click()
  await page.locator('ruby').first().waitFor()
  await shot(page, '9-dark')
  for (const h of ['', 'add', 'practise', 'words', 'settings']) {
    await page.goto(`${url}#/${h}`)
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.ok(wide <= 0, `#/${h} is ${wide}px too wide`)
  }

  assert.deepEqual(problems, [])
  console.log('e2e: all steps passed')
} catch (error) {
  for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await shot(p, `failed-${i}`)
  console.error(error, problems)
  process.exitCode = 1
} finally {
  await browser.close()
  await server.close()
}
