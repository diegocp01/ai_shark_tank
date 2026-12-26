import {test,expect,waitForStudio} from './fixtures.mjs';

test('reaction shots preserve the speaker, pause, and clear when replaying a decision',async ({page})=>{
  const errors=[],starts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',req=>{if(req.method()==='POST')starts.push(req.postDataJSON().mode);});
  await page.addInitScript(()=>{
    for(const [key,value] of Object.entries({voice:false,sound:false,graphics:true,mutedCaptions:true})) {
      localStorage.setItem('ai-shark-tank:'+key,String(value));
    }
  });
  await page.goto('/?pitch=barklight&seed=1&quality=low');
  await page.locator('#test-button').click();
  await waitForStudio(page);
  const stage=page.locator('#stage');
  await expect(page.locator('body')).toHaveAttribute('data-playback','playing');
  await expect(stage).toHaveAttribute('data-action','teaser');
  await expect(page.locator('#teaser-title')).toBeVisible();
  await page.getByRole('slider',{name:'Jump to line'}).fill('6');
  await expect(stage).toHaveAttribute('data-shot','notebook');
  await page.keyboard.press('Space');
  await expect(page.locator('body')).toHaveAttribute('data-playback','paused');
  await expect(page.locator('#sub-name')).toContainText('Founder');
  await expect(stage).toHaveAttribute('data-focus','wes');
  await page.getByRole('button',{name:'Skip to verdict'}).click();
  await expect(stage).toHaveAttribute('data-action','');
  await page.getByRole('button',{name:'Replay counteroffer'}).click();
  await expect(page.locator('#transcript li')).toHaveCount(21);
  await expect(stage).toHaveAttribute('data-shot','founder-close');
  await expect(page.locator('#verdict')).toBeHidden();
  expect(starts).toEqual(['test']);
  expect(errors).toEqual([]);
});
