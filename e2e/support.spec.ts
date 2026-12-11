import {expect, test} from '@playwright/test';

test('offline Hinglish chat and sidebar navigation', async ({page}) => {
  await page.route('**/api/v1/chat/**', route => route.abort());
  await page.goto('/support');
  const sidebar = page.getByRole('navigation', {name: 'Journey progress'});
  const composer = page.getByRole('textbox', {name: 'Tell us what is happening'});
  await expect(sidebar.getByRole('button', {name: '2 Recommend'})).toBeDisabled();
  await sidebar.getByRole('button', {name: '1 Understand'}).click();
  await expect(composer).toBeFocused();
  await composer.fill('Meri fees ke liye paise nahi hain aur padhai pe dhyan nahi lag raha');
  await page.getByRole('button', {name: 'Send message'}).click();
  await expect(page.getByText('Maine kuch support categories', {exact: false})).toBeVisible();
  await sidebar.getByRole('button', {name: '2 Recommend'}).click();
  await expect(page.getByRole('heading', {name: 'My Support Map'})).toBeVisible();
  await page.getByRole('navigation', {name: 'Primary'}).getByRole('link', {name: 'Get Support'}).click();
  await sidebar.getByRole('button', {name: '4 Submit'}).click();
  await expect(page.locator('#submit-request')).toBeFocused();
  await expect(page.getByRole('button', {name: 'Submit Support Request'})).toBeDisabled();
});

test('Rahul submits two approved summaries and tracks staff acknowledgement', async ({page}) => {
  await page.goto('/support');
  await page.getByRole('textbox', {name: 'Tell us what is happening'}).fill(
    'Meri fees bharne ke paise nahi hain aur padhai pe dhyan nahi lag raha',
  );
  await page.getByRole('button', {name: 'Send message'}).click();
  await expect(page.getByRole('button', {name: 'Remove Financial difficulties'})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Remove Academic pressure'})).toBeVisible();
  await page.getByRole('button', {name: 'Find my support'}).click();
  await expect(page.getByRole('heading', {name: 'My Support Map'})).toBeVisible();
  await page.getByRole('button', {name: 'Review information sharing'}).click();
  const submit = page.getByRole('button', {name: 'Submit Support Request'});
  await expect(submit).toBeDisabled();
  await page.getByText('I agree to share the approved information').click();
  await submit.click();
  const track = page.getByRole('link', {name: 'Track My Request'});
  await expect(track).toBeVisible();
  const trackingPath = (await track.getAttribute('href'))!;
  const requestId = trackingPath.split('/').at(-1)!;
  await track.click();
  await page.getByRole('button', {name: 'Request follow-up'}).first().click();
  await expect(page.getByText('Follow-up requested', {exact: true})).toBeVisible();

  await page.goto('/staff/demo');
  await page.getByLabel('Staff demo password').fill('fictional-playwright-password');
  await page.getByRole('button', {name: 'Unlock department assignments'}).click();
  const assignment = page.getByRole('article').filter({hasText: requestId});
  await expect(assignment.getByRole('heading')).toHaveText('Financial Aid Office');
  await assignment.getByRole('button', {name: 'Acknowledged', exact: true}).click();
  await expect(assignment.getByRole('button', {name: 'Offer simulated appointment'})).toBeEnabled();
  await page.goto(trackingPath);
  await expect(page.getByText('Acknowledged', {exact: true}).first()).toBeVisible();
});

test('mobile service directory bypasses chat', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/services?service=career');
  await page.getByRole('button', {name: 'Request career support'}).click();
  await expect(page).toHaveURL(/\/review$/);
  await expect(page.getByRole('heading', {name: 'Career Guidance Centre'})).toBeVisible();
  await expect(page.getByRole('textbox', {name: 'Approved summary'})).not.toHaveValue('');
});

test('late financial referral recovers with fresh consent', async ({page}, testInfo) => {
  await page.goto('/support');
  await page.getByRole('textbox', {name:'Tell us what is happening'}).fill(
    'My father recently lost his job and I am worried about paying my university fees. The payment deadline is in five days. I cannot concentrate on my studies.',
  );
  await page.getByRole('button',{name:'Send message'}).click();
  await page.getByLabel('Use my reported fee deadline of 5 days in the plan').check();
  await page.getByRole('button',{name:'Find my support'}).click();
  await expect(page.getByRole('heading',{name:'Smart Waiting-Time Bridge'})).toBeVisible();
  await expect(page.locator('.map-edges path').first()).toBeVisible();
  await page.locator('.map-canvas').getByRole('button',{name:/Financial Aid Office/}).click();
  await expect(page.locator('.map-detail')).toContainText('Simulated wait: 7');
  await page.getByRole('combobox',{name:'Pathway strategy'}).selectOption('online');
  await page.getByRole('button',{name:'Compare pathway'}).click();
  await page.getByRole('button',{name:'Use this pathway'}).click();
  await expect(page.getByRole('button',{name:'Use this pathway'})).not.toBeVisible();
  await page.getByText('Financial Assistance Help Desk · simulated 1 day(s)',{exact:true}).click();
  await page.getByRole('button',{name:'Save resource to my journey'}).click();
  await expect(page.locator('.map-canvas')).toContainText('Saved for later');
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:testInfo.outputPath('journey-dashboard.png'),fullPage:true,animations:'disabled'});
  await page.getByRole('button',{name:'Review information sharing'}).click();
  await page.getByRole('link',{name:'Back to your journey'}).click();
  await expect(page.getByRole('combobox',{name:'Pathway strategy'})).toHaveValue('online');
  await expect(page.locator('.map-canvas')).toContainText('Saved for later');
  await page.getByRole('button',{name:'Review information sharing'}).click();
  await page.locator('#summary-academic').fill('Student requests an academic study planning appointment.');
  await page.getByLabel('Include my reported fee deadline in the Financial Aid summary').check();
  await expect(page.locator('#summary-financial')).toHaveValue(/5 days/);
  await expect(page.locator('#summary-academic')).toHaveValue('Student requests an academic study planning appointment.');
  await page.getByText('Compare sharing by department',{exact:true}).click();
  await expect(page.getByRole('row',{name:/student reported fee deadline/})).toContainText('Excluded');
  await page.getByText('I agree to share the approved information').click();
  await page.getByRole('button',{name:'Submit Support Request'}).click();
  const track=page.getByRole('link',{name:'Track My Request'});
  await expect(track).toBeVisible();
  const path=(await track.getAttribute('href'))!;
  const id=path.split('/').at(-1)!;
  await page.goto('/staff/demo');
  await page.getByLabel('Staff demo password').fill('fictional-playwright-password');
  await page.getByRole('button',{name:'Unlock department assignments'}).click();
  const assignment=page.getByRole('article').filter({hasText:id});
  await assignment.getByRole('button',{name:'Simulate missed response target'}).click();
  await expect(assignment.getByRole('button',{name:'Missed target recorded'})).toBeDisabled();
  await page.goto(path);
  await page.getByRole('button',{name:'Explore alternative support'}).click();
  const submit=page.getByRole('button',{name:'Submit alternative referral'});
  await expect(submit).toBeDisabled();
  await page.getByText('I approve sharing this summary with the Help Desk.').click();
  await submit.click();
  await expect(page.getByText('Alternative referral approved',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Financial Assistance Help Desk'})).toBeVisible();
  await expect(page.locator('.map-edges [data-kind="recovery_alternative"]')).toBeVisible();
});

test('4-strategy comparison, Support Map list view, and sharing receipts', async ({page}) => {
  await page.goto('/support?demo=rahul');
  await expect(page.getByRole('button', {name: 'Remove Financial difficulties'})).toBeVisible();
  await page.getByRole('button', {name: 'Find my support'}).click();
  await page.getByRole('button', {name: 'Compare all 4 strategies'}).click();
  await expect(page.getByText('Dynamic Side-by-Side Pathway Comparison')).toBeVisible();
  await page.getByRole('button', {name: 'List view'}).click();
  await expect(page.getByRole('button', {name: 'Graph view'})).toBeVisible();
  await page.getByRole('button', {name: 'Graph view'}).click();
  await page.getByRole('button', {name: 'Review information sharing'}).click();
  await page.getByText('I agree to share the approved information').click();
  await page.getByRole('button', {name: 'Submit Support Request'}).click();
  await page.getByRole('link', {name: 'Track My Request'}).click();
  await expect(page.getByText('Privacy sharing records & consent receipts')).toBeVisible();
});

test('student registers, schedules via chatbot, and sees request in My Requests', async ({page}) => {
  await page.goto('/register');
  const email = `e2e-${Date.now()}@example.edu`;
  await page.getByLabel('Full name').fill('Priya Nair');
  await page.getByLabel('University email').fill(email);
  await page.getByLabel('Password', {exact: true}).fill('secret123');
  await page.getByLabel('Confirm password').fill('secret123');
  await page.getByRole('button', {name: 'Create Account'}).click();
  await expect(page).toHaveURL(/\/requests$/);
  await expect(page.getByRole('link', {name: 'Student profile: Priya Nair'})).toBeVisible();

  await page.goto('/support');
  await expect(page.getByText('Signed in: Priya Nair')).toBeVisible();
  await expect(page.getByText("Try Rahul's Demo Scenario")).not.toBeVisible();
  await page.getByRole('textbox', {name: 'Tell us what is happening'}).fill(
    'Please schedule support for my fees and academic studies.',
  );
  await page.getByRole('button', {name: 'Send message'}).click();
  await expect(page.getByText('Quick-Schedule & Track Request')).toBeVisible();
  await page.getByText('I agree to share these approved summaries with the selected services.').click();
  await page.getByRole('button', {name: 'Schedule & Track Request'}).click();
  await expect(page.getByText(/Scheduled in Track Section: CB-/)).toBeVisible();
  await page.getByRole('link', {name: 'View All My Requests'}).click();
  await expect(page).toHaveURL(/\/requests$/);
  await expect(page.getByRole('heading', {name: /CB-2026-/})).toBeVisible();
  await page.getByRole('link', {name: /View details/}).first().click();
  await expect(page.locator('.map-canvas')).toContainText('Priya Nair');
  await expect(page.locator('.map-canvas')).not.toContainText('Rahul Sharma');
});
