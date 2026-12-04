import { browser, evaluate, shot, setViewport, sleep } from './_cdp.mjs'
const { send } = browser

await send('Page.enable')
await send('Runtime.enable')
await send('Page.bringToFront')
await send('Page.navigate', { url: 'file:///D:/aiwork/ai-work/site/index.html' })
await sleep(600)
await setViewport(1370, 805)
await sleep(3600)

console.log(await evaluate(`(() => {
  const cards = [...document.querySelectorAll('.card')]
  return JSON.stringify({
    count: cards.length,
    chip: document.querySelector('#demo-count').textContent,
    live: document.querySelectorAll('.card.is-live').length,
    names: cards.map((c) => c.querySelector('h3').textContent),
    cols: getComputedStyle(document.querySelector('#demo-grid')).gridTemplateColumns,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    hrefs: cards.map((c) => c.getAttribute('href')),
    sheet: document.styleSheets.length,
    scripts: document.querySelectorAll('script[src], link[rel=stylesheet]').length,
  })
})()`))
console.log(await shot('site-hero'))

await evaluate(`document.querySelector('#demos').scrollIntoView({ block: 'start' })`)
await sleep(1400)
await evaluate(`(() => {
  const c = document.querySelectorAll('.card')[0]
  const r = c.getBoundingClientRect()
  c.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.left + r.width * 0.72, clientY: r.top + r.height * 0.28 }))
})()`)
await sleep(800)
console.log(await shot('site-cards'))

await evaluate(`document.querySelectorAll('.card')[1].scrollIntoView({ block: 'center' })`)
await sleep(1400)
console.log(await shot('site-cards-wrap'))

await evaluate('window.scrollTo(0, 0)')
await sleep(800)
await setViewport(390, 844)
await sleep(600)
console.log(await shot('site-mobile'))
await evaluate(`document.querySelector('#demos').scrollIntoView({ block: 'start' })`)
await sleep(1400)
console.log(await shot('site-mobile-cards'))

await send('Browser.close')
