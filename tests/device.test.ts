import { expect, it } from 'vitest';
import { insideApp, isApple } from '../src/lib/device';

const CHROME = 'Mozilla/5.0 (Linux; Android 15; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const SAMSUNG = 'Mozilla/5.0 (Linux; Android 15; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const CHROME_ON_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const IPHONE_APP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const VIEW = 'Mozilla/5.0 (Linux; Android 15; SM-A155F Build/AP3A.240905.015.A2; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36';

it('knows the browsers of other apps, where no video can be saved', () => {
  for (const browser of [CHROME, SAMSUNG, SAFARI, CHROME_ON_IPHONE, MAC, WINDOWS]) expect(insideApp(browser, {}), browser).toBe(false);
  for (const app of [
    VIEW,
    `${VIEW} trill_360803 BytedanceWebview/d8a21c6`,
    `${VIEW} [FB_IAB/FB4A;FBAV/540.0.0.35.77;]`,
    `${IPHONE_APP} [FBAN/FBIOS;FBAV/540.0.0.35.77;]`,
    `${IPHONE_APP} Instagram 390.0.0.28.85 (iPhone15,2; iOS 18_5; en_US; en; scale=3.00; 1179x2556)`,
    `${IPHONE_APP} musical_ly_41.8.0 JsSdk/2.0 NetType/WIFI Channel/App Store`,
    `${IPHONE_APP} Barcelona 390.0.0.28.85`,
    `${IPHONE_APP} Snapchat/13.50.0.40`
  ])
    expect(insideApp(app, {}), app).toBe(true);
  expect(insideApp(CHROME, { TelegramWebview: {} })).toBe(true);
  expect(insideApp(SAFARI, { TelegramWebviewProxy: {} })).toBe(true);
});

it('knows an iPhone and an iPad, and does not take a Mac for one', () => {
  for (const [agent, fingers, apple] of [[SAFARI, 5, true], [CHROME_ON_IPHONE, 5, true], [MAC, 5, true], [MAC, 0, false], [CHROME, 5, false], [WINDOWS, 10, false]] as const)
    expect(isApple(agent, fingers), `${agent}, ${fingers} fingers`).toBe(apple);
});
