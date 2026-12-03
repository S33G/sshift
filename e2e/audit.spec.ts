import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import type { PublicKey } from '../src/types'
const fixtures: PublicKey[] = JSON.parse(readFileSync(new URL('../src/fixtures/public-keys.json',import.meta.url),'utf8'))
const expected: {fingerprint:string}[] = JSON.parse(readFileSync(new URL('../src/fixtures/fingerprints.json',import.meta.url),'utf8'))
const keys = 'https://api.github.com/users/**'
const cors = {'access-control-allow-origin':'*','access-control-expose-headers':'link'}
test('prefills without a request, then audits, copies, shares and exports', async ({page,context,baseURL})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write'])
  let requests=0
  const unexpected: string[]=[]
  page.on('request',r=>{if(!r.url().startsWith(baseURL+'/')&&!r.url().startsWith('https://api.github.com/')) unexpected.push(r.url())})
  page.on('console',msg=>{if(msg.type()==='error'&&msg.text().includes('Content Security Policy')) unexpected.push(msg.text())})
  await page.route(keys, async route=>{
    requests++
    expect(route.request().method()).toBe('GET')
    expect(route.request().headers()['authorization']).toBeUndefined()
    expect(route.request().url()).toBe('https://api.github.com/users/fixture/keys?per_page=100')
    await route.fulfill({json:[...fixtures.slice(0,4),{id:666,key:'<img src=x onerror=alert(1)> malformed'}],headers:cors})
  })
  await page.goto('/?user=fixture')
  await expect(page.getByRole('textbox',{name:'GitHub username'})).toHaveValue('fixture')
  expect(requests).toBe(0)
  await expect(page.locator('input')).toHaveCount(1)
  await page.getByRole('textbox',{name:'GitHub username'}).press('Enter')
  await expect(page.getByRole('heading',{name:'@fixture'})).toBeFocused()
  await expect(page.getByText(expected[0].fingerprint)).toBeVisible()
  await expect(page.getByText(/0 unknown and 1 malformed/)).toBeVisible()
  await expect(page.locator('img')).toHaveCount(0)
  await page.getByRole('button',{name:'Copy fingerprint for key 1001'}).click()
  await expect(page.getByRole('status')).toHaveText('Fingerprint copied.')
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(expected[0].fingerprint)
  await page.getByRole('button',{name:'Share'}).click()
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toMatch(/\?user=fixture$/)
  for (const [name,ext] of [['JSON','json'],['Markdown','md']]) {
    const downloadPromise=page.waitForEvent('download')
    await page.getByRole('button',{name,exact:true}).click()
    const result=await downloadPromise
    expect(result.suggestedFilename()).toMatch(new RegExp('sshift-fixture-.*\\.'+ext+'$'))
    const stream=await result.createReadStream()
    const chunks=[]
    for await (const chunk of stream) chunks.push(chunk)
    expect(Buffer.concat(chunks).toString()).toContain('Do not delete or overwrite existing keys')
  }
  await page.evaluate(()=>{window.print=()=>{document.body.dataset.printed='true'}})
  await page.getByRole('button',{name:'Print / PDF'}).click()
  await expect(page.locator('body')).toHaveAttribute('data-printed','true')
  await page.emulateMedia({media:'print'})
  await expect(page.getByRole('heading',{name:'Limitations'})).toBeVisible()
  await expect(page.getByText('Keep your current access until the replacement works.',{exact:true}).first()).toBeVisible()
  expect(requests).toBe(1)
  expect(unexpected).toEqual([])
})
test('shows partial, empty and missing states and ignores cancelled late responses', async ({page})=>{
  let release:()=>void=()=>{}
  const held = new Promise<void>(r=>{release=r})
  await page.route(keys, async route=>{
    const url=new URL(route.request().url())
    if (url.pathname.includes('/slow/')) {await held; await route.fulfill({json:fixtures,headers:cors}).catch(()=>{});return}
    if (url.pathname.includes('/missing/')) {await route.fulfill({status:404,headers:cors});return}
    if (url.pathname.includes('/empty/')) {await route.fulfill({json:[],headers:cors});return}
    if (url.searchParams.has('page')) {await route.fulfill({status:429,headers:cors});return}
    await route.fulfill({json:fixtures.slice(0,1),headers:{...cors,link:'<https://api.github.com/users/partial/keys?per_page=100&page=2>; rel="next"'}})
  })
  await page.goto('/')
  const githubInput = page.getByRole('textbox',{name:'GitHub username'})
  const run=async(user:string)=>{await githubInput.fill(user); await githubInput.press('Enter')}
  await run('slow')
  await page.getByRole('button',{name:'Cancel'}).click()
  await expect(page.getByText('Audit cancelled.')).toBeVisible()
  await run('partial')
  await expect(page.getByText('Partial inventory',{exact:true})).toBeVisible()
  release()
  await expect(page.getByRole('heading',{name:'@partial'})).toBeVisible()
  await run('empty')
  await expect(page.getByText(/Percentage metrics are not applicable/)).toBeVisible()
  await run('missing')
  await expect(page.getByRole('alert')).toContainText('account not found')
})
test('audits pasted public keys without GitHub traffic or exposing the input', async ({page}) => {
  const githubRequests: string[] = []
  await page.route(keys, async route => {
    githubRequests.push(route.request().url())
    await route.abort()
  })
  await page.goto('/?user=fixture')
  const textarea = page.getByRole('textbox', {name:'OpenSSH public keys'})
  const githubTab = page.getByRole('tab', {name:'GitHub username'})
  const pasteTab = page.getByRole('tab', {name:'Paste keys'})
  await expect(githubTab).toHaveAttribute('aria-selected', 'true')
  await expect(textarea).toBeHidden()
  await githubTab.focus()
  await githubTab.press('ArrowRight')
  await expect(pasteTab).toBeFocused()
  await expect(pasteTab).toHaveAttribute('aria-selected', 'true')
  const analyse = page.getByRole('button', {name:'Analyse pasted keys'})
  await textarea.fill('# device inventory\n\n' + fixtures[0].key + ' local-comment\ninvalid-local-text\n' + fixtures[1].key)
  await githubTab.click()
  await expect(page.getByRole('textbox', {name:'GitHub username'})).toHaveValue('fixture')
  await expect(textarea).toBeHidden()
  await pasteTab.click()
  await expect(textarea).toHaveValue(/local-comment/)
  await analyse.click()
  await expect(page.getByRole('heading', {name:'Pasted key inventory'})).toBeFocused()
  await expect(page.getByText(expected[0].fingerprint)).toBeVisible()
  await expect(page.getByText('Line 3', {exact:true})).toBeVisible()
  await expect(page.getByText('Line 5', {exact:true})).toBeVisible()
  await expect(page.getByRole('region', {name:'Key inventory',exact:true})).not.toContainText(/invalid-local-text|local-comment/)
  await expect(page.getByRole('button', {name:'Share'})).toHaveCount(0)
  await expect(page).toHaveURL(/\?user=fixture$/)
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', {name:'JSON',exact:true}).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^sshift-pasted-keys-/)
  const chunks = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk)
  const json = Buffer.concat(chunks).toString()
  expect(JSON.parse(json)).toMatchObject({source:'pasted',keys:[{id:3},{id:4},{id:5}]})
  expect(json).not.toContain('local-comment')
  expect(json).not.toContain('invalid-local-text')
  expect(json).not.toContain(fixtures[0].key.split(' ')[1])
  await textarea.fill('-----BEGIN OPENSSH PRIVATE KEY-----\nplaceholder\n-----END OPENSSH PRIVATE KEY-----')
  await analyse.click()
  await expect(page.getByRole('alert')).toContainText('private-key material')
  await expect(textarea).toHaveValue('')
  await expect(page.getByRole('heading', {name:'Pasted key inventory'})).toHaveCount(0)
  expect(githubRequests).toEqual([])
})
test('mobile, light and dark themes, keyboard guide and axe checks', async ({page})=>{
  await page.setViewportSize({width:375,height:800})
  await page.emulateMedia({colorScheme:'dark'})
  await page.goto('/')
  let github=0
  page.on('request',r=>{if(r.url().startsWith('https://api.github.com/')) github++})
  const measure=()=>page.evaluate(()=>document.documentElement.scrollWidth)
  expect(await measure()).toBe(375)
  await page.getByRole('button',{name:'View an example report'}).click()
  await expect(page.getByRole('heading',{name:'Example inventory'})).toBeVisible()
  expect(github).toBe(0)
  expect(await measure()).toBe(375)
  const details = page.locator('summary').filter({hasText:'Retire superseded keys'})
  await details.focus()
  await details.press('Enter')
  await expect(page.getByText(/Only after testing all repository/)).toBeVisible()
  for (const theme of ['light','dark']) {
    const axe=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze()
    expect(axe.violations).toEqual([])
    await page.getByRole('button',{name:'Switch to '+theme+' theme'}).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme)
  }
})
