import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({headless:true,channel:'msedge'});
try {
 for(const width of [320,390,1280]) {
  const page=await browser.newPage({viewport:{width,height:800}});
  await page.goto('http://127.0.0.1:4380/game');
  const entry=page.getByRole('link',{name:'دخول الأدمن'});
  await entry.waitFor({state:'visible'});
  const box=await entry.boundingBox();assert.ok(box.width>=44&&box.height>=44);
  await entry.click();
  await page.locator('#hostPin').waitFor({state:'visible'});
  assert.equal(new URL(page.url()).searchParams.get('admin'),'1');
  console.log('PASS admin entry '+width);
  await page.close();
 }
} finally {await browser.close();}
