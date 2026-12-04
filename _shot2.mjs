import { browser, evaluate, shot, setViewport, sleep } from './_cdp.mjs'
const { send } = browser
await send('Page.enable')
await send('Runtime.enable')
await send('Page.bringToFront')
await send('Page.navigate', { url: 'file:///D:/aiwork/ai-work/site/index.html' })
await sleep(600)
await setViewport(1370, 1260)
await sleep(4200)
await evaluate(`(() => {
  const c = document.querySelectorAll('.card')[0]
  const r = c.getBoundingClientRect()
  c.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.left + r.width * 0.8, clientY: r.top + r.height * 0.2 }))
})()`)
await sleep(900)
console.log(await shot('site-full'))
await send('Browser.close')
