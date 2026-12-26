import {test,expect} from './fixtures.mjs';

// Deterministic local audio fixture: these browser tests never spend API credits.
function wav(){
 const samples=2400,buffer=Buffer.alloc(44+samples*2);
 buffer.write('RIFF');buffer.writeUInt32LE(buffer.length-8,4);buffer.write('WAVEfmt ',8);buffer.writeUInt32LE(16,16);buffer.writeUInt16LE(1,20);buffer.writeUInt16LE(1,22);buffer.writeUInt32LE(24000,24);buffer.writeUInt32LE(48000,28);buffer.writeUInt16LE(2,32);buffer.writeUInt16LE(16,34);buffer.write('data',36);buffer.writeUInt32LE(samples*2,40);
 for(let i=0;i<samples;i++)buffer.writeInt16LE(Math.sin(i/24000*440*2*Math.PI)*300,i*2+44);return buffer;
}
test('OpenAI idea flow, disclosure and server audio play without exposing credentials',async({page})=>{
 const errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  localStorage.setItem('ai-shark-tank:voice','true');
  const Original=window.AudioContext;window.__audioStarts=0;
  window.AudioContext=class extends Original{createBufferSource(){const source=super.createBufferSource();const start=source.start.bind(source);source.start=(...args)=>{window.__audioStarts++;return start(...args);};return source;}};
 });
 await page.route('**/api/config',async route=>{const response=await route.fetch();const config=await response.json();await route.fulfill({json:{...config,modes:{api:{available:true,reason:null},test:{available:true}},generation:{model:'gpt-6.2-sol',reasoning:'medium',serviceTier:'ultrafast'},speech:{provider:'openai'}}});});
 await page.route('**/api/episodes',async route=>{expect(route.request().postDataJSON()).toEqual({mode:'api'});const response=await route.fetch({postData:JSON.stringify({mode:'test'})});const payload=await response.json();await route.fulfill({json:{...payload,speech:{token:'local-test-session'}}});});
 await page.route('**/api/speech',route=>{requests.push(route.request().postDataJSON());return route.fulfill({contentType:'audio/wav',body:wav()});});
 await page.goto('/?quality=low');
 await expect(page.locator('#cast-models')).toContainText('GPT-6.2 Sol');
 await expect(page.locator('#cast-models')).toContainText('Claude Opus 5.5');
 await expect(page.locator('#lobby input:visible, #lobby textarea:visible')).toHaveCount(0);
 await page.getByText('Episodes', {exact:true}).click();
 await page.getByLabel('Pitch your own idea').fill('A Test-only idea');
 await page.getByLabel('Replay seed').fill('12');
 await page.keyboard.press('Escape');
 await expect(page.locator('#casting')).toBeHidden();
 await page.getByRole('button',{name:'API',exact:true}).click();
 await expect(page.locator('body')).toHaveAttribute('data-view','show');
 await expect.poll(()=>page.evaluate(()=>window.__audioStarts)).toBeGreaterThan(0);
 await page.getByRole('button',{name:'Pause',exact:true}).press('Enter');
 await expect(page.locator('body')).toHaveAttribute('data-playback','paused');
 await page.getByRole('button',{name:'Play',exact:true}).press('Enter');
 await expect(page.locator('body')).toHaveAttribute('data-playback','playing');
 await page.getByRole('button',{name:'Skip to verdict'}).press('Enter');
 await expect(page.locator('dialog.end-card')).toBeVisible();
 expect(requests.length).toBeGreaterThan(0);
 expect(requests.every(r=>Object.keys(r).sort().join(',')==='beatId,token')).toBe(true);
 expect(errors).toEqual([]);
});

test('Test uses browser voices and stays scripted even when API is available',async({page})=>{
 const posts=[];
 await page.addInitScript(()=>{
  localStorage.setItem('ai-shark-tank:voice','true');
  window.__testSpoken=[];
  window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
  Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{
   getVoices:()=>[{name:'Daniel',lang:'en-US',localService:true}],addEventListener(){},
   speak(utterance){window.__testSpoken.push(utterance.text);setTimeout(()=>utterance.onend?.(),0);},
   cancel(){},pause(){},resume(){}
  }});
 });
 await page.route('**/api/config',async route=>{
  const config=await(await route.fetch()).json();
  await route.fulfill({json:{...config,modes:{api:{available:true},test:{available:true}},speech:{provider:'openai'},generation:{model:'gpt-6.2-sol'}}});
 });
 page.on('request',r=>{if(r.method()==='POST')posts.push({url:r.url(),body:r.postDataJSON()});});
 await page.goto('/?quality=low');
 await expect(page.getByRole('button',{name:'API',exact:true})).toBeEnabled();
 await page.getByRole('button',{name:'Watch episode',exact:true}).click();
 await expect(page.locator('body')).toHaveAttribute('data-view','show');
 await expect.poll(()=>page.evaluate(()=>window.__testSpoken.length)).toBeGreaterThan(0);
 await page.getByRole('button',{name:'Skip to verdict'}).press('Enter');
 await expect(page.locator('dialog.end-card')).toBeVisible();
 expect(await page.evaluate(()=>window.__testSpoken.length)).toBeGreaterThan(0);
 expect(posts).toHaveLength(1);
 expect(posts[0].url).toMatch(/\/api\/episodes$/);
 expect(posts[0].body).toEqual({mode:'test'});
});


test('OpenAI speech failure mutes the show without browser voice fallback', async ({page}) => {
 await page.addInitScript(() => {
  localStorage.setItem('ai-shark-tank:voice', 'true');
  window.__browserSpeechCalls = 0;
  Object.defineProperty(window, 'speechSynthesis', {configurable:true,value:{
   getVoices:()=>[{name:'Device',lang:'en-US',localService:true}], addEventListener(){},
   speak(){window.__browserSpeechCalls++;}, cancel(){}, pause(){}, resume(){}
  }});
 });
 await page.route('**/api/config', async route => {
  const config=await(await route.fetch()).json();
  await route.fulfill({json:{...config,modes:{api:{available:true},test:{available:true}},speech:{provider:'openai'}}});
 });
 await page.route('**/api/episodes', async route => {
  const payload=await(await route.fetch({postData:JSON.stringify({mode:'test'})})).json();
  await route.fulfill({json:{...payload,speech:{token:'mock-failed-audio'}}});
 });
 await page.route('**/api/speech', route => route.fulfill({status:503,json:{detail:'OpenAI voices unavailable (mock).'}}));
 await page.goto('/?quality=low');
 await page.getByRole('button',{name:'API',exact:true}).click();
 await expect(page.locator('#toast')).toContainText('OpenAI voices unavailable (mock).');
 await expect(page.locator('[data-action="voice"]')).toHaveAttribute('aria-pressed','false');
 expect(await page.evaluate(()=>window.__browserSpeechCalls)).toBe(0);
});

test("Budget test ignores saved pitch inputs and invents only after a click", async ({page}) => {
  const requests = [];
  await page.route("**/api/config", async route => {
    const config = await (await route.fetch()).json();
    config.modes.budget.available = true;
    await route.fulfill({json: config});
  });
  await page.route("**/api/episodes", async route => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({status: 503, json: {detail: "Budget fixture reached"}});
  });
  await page.goto("/?mode=budget&pitch=sproutsy&seed=3&autoplay=1");
  const button = page.getByRole("button", {name: "Budget test", exact: true});
  await expect(button).toBeEnabled();
  expect(requests).toEqual([]);
  await button.click();
  await expect(page.getByRole("alert")).toHaveText("Budget fixture reached");
  expect(requests).toEqual([{mode: "budget"}]);
});

test("the lobby stays interactive and a slow Budget request can be cancelled before loading 3D", async ({page}) => {
  const models = [];
  page.on("request", req => {
    if (/\/models\/|\/vendor\/three|\/js\/studio\/studio.js/.test(req.url())) models.push(req.url());
  });
  await page.route("**/api/config", async route => {
    const config = await (await route.fetch()).json();
    config.modes.budget.available = true;
    await route.fulfill({json: config});
  });
  let release;
  const paused = new Promise(resolve => { release = resolve; });
  await page.route("**/api/episodes", async route => {
    await paused;
    await route.abort().catch(() => {});
  });
  await page.goto("/");
  const title = page.locator("#tonight-title");
  const previous = await title.innerText();
  await page.getByRole("button", {name: "Surprise me"}).click();
  await expect(title).not.toHaveText(previous);
  const budget = page.locator("#budget-button");
  try {
    await budget.click();
    await page.getByRole("button", {name: "Cancel preparation"}).click();
    await expect(budget).toBeEnabled();
    expect(models).toEqual([]);
  } finally { release(); }
});

test("the browser consumes Budget progress and restores the lobby on streamed failure", async ({page}) => {
  await page.route("**/api/config", async route => {
    const config = await (await route.fetch()).json();
    config.modes.budget.available = true;
    await route.fulfill({json:config});
  });
  await page.route("**/api/episodes", route => route.fulfill({contentType:"application/x-ndjson", body:
    '{"type":"progress","message":"Preparing an offer…"}\n{"type":"error","message":"Fixture rate limit"}\n'}));
  await page.goto("/");
  await page.locator("#budget-button").click();
  await expect(page.getByRole("alert")).toHaveText("Fixture rate limit");
  await expect(page.locator("#budget-button")).toBeEnabled();
});
