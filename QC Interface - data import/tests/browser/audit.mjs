import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright-core';

const base = path.resolve('tests/browser');
const bundle = await build({
  entryPoints: ['src/ui/grid-entry.tsx'],
  bundle: true,
  write: false,
  outfile: 'app.js',
  alias: {
    '@airtable/blocks/interface/ui': path.join(base, 'interface.jsx'),
    '@airtable/blocks/interface/models': path.join(base, 'models.js'),
  },
});
const html =
  '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/app.css"><main></main><script src="/app.js"></script>';
const server = createServer((req, res) => {
  const asset = bundle.outputFiles.find((f) => '/' + path.basename(f.path) === req.url);
  res.setHeader(
    'content-type',
    asset ? (req.url.endsWith('.css') ? 'text/css' : 'text/javascript') : 'text/html',
  );
  res.end(asset ? asset.contents : html);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : chromium.executablePath()),
    headless: true,
    args: ['--disable-dev-shm-usage'],
  });
  const page = await browser.newPage({viewport: {width: 1080, height: 720}});
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('http://127.0.0.1:' + server.address().port);
  const button = (name) => page.getByRole('button', {name, exact: true});
  const cell = (row, col) =>
    page.locator('[role="gridcell"][data-record="r' + row + '"][data-field="f' + col + '"]');
  const dialog = (name) => page.getByRole('dialog', {name, exact: true});
  const visible = (selector) => selector.waitFor({state: 'visible'});
  const close = () => page.keyboard.press('Escape');
  const configure = (patch) =>
    page.evaluate((p) => {
      Object.assign(window.fixture, p);
      window.refresh();
    }, patch);
  const timing = () => page.evaluate(() => performance.now() - window.started);
  await visible(page.getByText('Choose the Cost Items table and map columns in the properties panel.'));
  await page.evaluate(() => {
    window.started = performance.now();
    window.fixture.configured = true;
    window.refresh();
  });
  await visible(cell(0, 0));
  const firstMs = await timing();
  const liveCells = await page.getByRole('gridcell').count();
  assert(liveCells < 400);
  assert.equal(await page.evaluate(() => fixture.loaded), 53);
  const tip = page.getByRole('tooltip');
  async function checkRowTint() {
    const background = (el) => el.evaluate((node) => getComputedStyle(node).backgroundColor);
    const row = cell(0, 0).locator('..');
    const tint = await background(row);
    assert.equal(await background(row.getByRole('rowheader')), tint);
    assert.equal(await background(cell(0, 1)), tint);
    assert.notEqual(await background(cell(0, 3)), tint);
    assert.notEqual(await background(cell(1, 1)), tint);
  }
  await cell(0, 0).hover();
  await checkRowTint();
  await visible(tip);
  assert.equal(await tip.getByRole('listitem').count(), 3);
  assert.match(await tip.innerText(), /Field 1 – Missing cost\nfrom Cost validation, Event validation/);
  assert.match(await tip.innerText(), /Field 4 – Check amount/);
  assert.match(await tip.innerText(), /\[Unmapped\] Follow up/);
  await cell(0, 3).focus();
  assert.equal(await tip.getByRole('listitem').count(), 1);
  await page.getByRole('img', {name: 'Row issues'}).first().focus();
  await visible(tip.getByText('[Unmapped] Follow up', {exact: false}));
  await cell(1, 0).focus();
  await tip.waitFor({state: 'detached'});
  await page.getByLabel('Validation diagnostics').click();
  assert(await button('Save').isDisabled());
  await page.getByText('Validation formula errors across all rows').click();
  await visible(page.getByText('Cost validation · 1 row', {exact: true}));
  await visible(page.getByText('Field 1 – Missing cost – 1 row', {exact: true}));
  await visible(page.getByText('Field 4 – Check amount – 20 rows', {exact: true}));
  await visible(page.getByText('Unmapped – Follow up – 1 row', {exact: true}));
  assert.equal(await page.getByLabel('Total rows', {exact: true}).innerText(), '2,000 rows');
  const footer = page.getByRole('group', {name: 'Unique values for filtered rows'});
  assert.equal(
    await footer.getByLabel('Unique values in Field 1', {exact: true}).innerText(),
    '2,000 unique',
  );
  await page.getByLabel('Validation diagnostics').click();
  await button('20 rows with issues').click();
  assert.equal(await page.locator('.qc-count').innerText(), '20 records');
  await button('20 rows with issues').click();

  await configure({quick: true, priorReports: [{}]});
  const quickOption = (field, name) => page.getByRole('group', {name: 'Quick filter by ' + field})
    .getByRole('button', {name, exact: true});
  await quickOption('Field 9', 'One').click();
  assert.equal(await page.locator('.qc-count').innerText(), '1,000 records');
  await quickOption('Field 11', 'Linked 0').click();
  assert.equal(await page.locator('.qc-count').innerText(), '500 records');
  assert.equal(await page.evaluate(() => fixture.loaded), 54);
  await page.getByLabel('Validation diagnostics').click();
  await visible(page.getByText('Validation issues by Region'));
  await visible(page.getByText('500 source rows · 20 rows with issues · 5 report rows'));
  await configure({hideDepartmentName: true});
  await visible(page.getByRole('alert').filter({hasText: 'Cannot read a linked Region name'}));
  assert(await button('Save').isDisabled());
  await configure({hideDepartmentName: false});
  const north = page.locator('.qc-report-group').filter({has: page.getByRole('heading', {name: 'North · 19 rows with issues'})});
  await visible(north.getByText('Field 4 – Check amount – 19 rows', {exact: true}));
  await visible(page.getByRole('heading', {name: 'West · 9 rows with issues'}));
  await visible(page.getByRole('heading', {name: '(Empty) · 1 row with issues'}));
  await configure({denyExport: true});
  await button('Save').click();
  await visible(page.getByText('Creation denied', {exact: true}));
  assert.equal(await page.evaluate(() => fixture.exports.length), 0);
  await configure({denyExport: false});
  await button('Save').click();
  await visible(page.getByText('Saved 5 records to QC reports.'));
  assert(await button('Save').isDisabled());
  const exported = await page.evaluate(() => fixture.exports);
  assert.equal(exported.length, 5);
  assert(exported.every((r) => r.reportSnapshotId === 1));
  assert(exported.some((r) => r.reportDepartment === 'North' && r.reportFieldName === 'Field 4' &&
    r.reportIssueText === 'Check amount' && r.reportRowCount === 19));
  assert(exported.some((r) => r.reportDepartment === 'West' && r.reportIssueText === 'Check amount' &&
    r.reportRowCount === 9));
  assert(exported.some((r) => !('reportDepartment' in r) && r.reportFieldName === 'Field 1' && r.reportRowCount === 1));
  await configure({manyIssues: true, rejectSmallBatch: true});
  await button('Save').click();
  await visible(page.getByText('50 of 59 records saved. Batch rejected'));
  await configure({rejectSmallBatch: false, priorReports: [{reportSnapshotId: 7}]});
  await button('Resume save').click();
  await visible(page.getByText('Saved 59 records to QC reports.'));
  assert.equal(await page.evaluate(() => fixture.exports.length), 64);
  assert(await page.evaluate(() => fixture.exports.slice(5).every((r) => r.reportSnapshotId === 2)));
  await configure({manyIssues: false});
  await configure({selectExport: true});
  await button('Save').click();
  await visible(page.getByText(/Add the option/));
  assert.equal(await page.evaluate(() => fixture.exports.length), 64);
  await configure({selectExport: false});
  await button('Save').click();
  await visible(page.getByText('Saved 5 records to QC reports. Snapshot ID 8.'));
  assert.deepEqual(await page.evaluate(() => fixture.exports.slice(64).map(row => row.reportSnapshotId)), [8, 8, 8, 8, 8]);
  await quickOption('Field 11', 'Linked 2').click();
  await visible(page.getByText('No issues in the filtered rows.'));
  await quickOption('Field 9', 'Two').click();
  await button('Clear filters').click();
  assert.equal(await page.locator('.qc-count').innerText(), '2,000 records');
  await page.getByLabel('Validation diagnostics').click();
  await quickOption('Field 9', 'One').click();
  await quickOption('Field 9', 'One').click();
  assert.equal(await quickOption('Field 9', 'All').getAttribute('aria-pressed'), 'true');
  await configure({quick: false});

  await button('Search').click();
  await page.getByLabel('Search visible columns').fill('r1999 field 1');
  await page.waitForFunction(() => document.querySelector('.qc-count').textContent === '1 record');
  await page.getByLabel('Search visible columns').fill('impossible phrase');
  await visible(button('Clear filters'));
  await button('Clear filters').click();
  await button('Filter').click();
  await button('Add condition').click();
  await page.getByLabel('Filter field', {exact: true}).selectOption('f3');
  await page.getByLabel('Filter operator').selectOption('≥');
  await page.getByLabel('Filter value').fill('1999');
  await visible(cell(1999, 0));
  await page.getByLabel('Filter field', {exact: true}).selectOption('f13');
  await page.getByLabel('Filter operator').selectOption('=');
  await page.getByLabel('Filter value').fill('2000');
  await visible(cell(1999, 0));
  assert.equal(await page.locator('.qc-count').innerText(), '1 record');
  for (const [field, option, count] of [
    ['f8', 'One', '1,000 records'],
    ['f9', 'Two', '2,000 records'],
    ['f10', 'link3', '500 records'],
  ]) {
    await page.getByLabel('Filter field', {exact: true}).selectOption(field);
    await page.getByRole('combobox', {name: 'Filter value', exact: true}).selectOption(option);
    assert.equal(await page.locator('.qc-count').innerText(), count);
  }
  await page.getByLabel('Filter field', {exact: true}).selectOption('f8');
  await page.getByLabel('Filter operator').selectOption('is any of');
  await page.getByLabel('Filter values', {exact: true}).click();
  await page.getByRole('checkbox', {name: 'One', exact: true}).check();
  await page.getByRole('checkbox', {name: 'Two', exact: true}).check();
  assert.equal(await page.locator('.qc-count').innerText(), '2,000 records');
  await button('Remove condition').click();
  await close();
  await button('Sort').click();
  await button('Add sort').click();
  await page.getByLabel('Sort field 1').selectOption('f3');
  await page.getByLabel('Sort order 1').selectOption('true');
  await visible(cell(1999, 0));
  await button('Remove Sort 1').click();
  await close();
  await button('Group').click();
  await button('Add group').click();
  await page.getByLabel('Group field 1').selectOption('f8');
  await button('Add group').click();
  await page.getByLabel('Group field 2').selectOption('f10');
  await page.getByLabel('Group value 1').selectOption('Two');
  await page.getByLabel('Group value 2').selectOption('link3');
  assert.equal(await page.locator('.qc-count').innerText(), '500 records');
  assert.equal(await page.getByLabel('Total rows', {exact: true}).innerText(), '500 of 2,000 rows');
  assert.equal(await footer.getByLabel('Unique values in Field 1', {exact: true}).innerText(), '500 unique');
  assert.equal(await page.getByLabel('Sum of Field 4', {exact: true}).first().innerText(), '500,500');
  const viewport = page.locator('.qc-viewport');
  await viewport.evaluate((el) => { el.scrollLeft = 1800; });
  const lookupSum = page.getByLabel('Sum of Field 14', {exact: true}).first();
  await visible(lookupSum);
  assert.equal(await lookupSum.innerText(), '€501,000.00');
  await viewport.evaluate((el) => { el.scrollLeft = 0; });
  await page.getByLabel('Group value 2').selectOption('');
  await page.getByLabel('Group value 1').selectOption('');
  assert.equal(
    await page.locator('.qc-group').first().getByLabel('Unique values in Field 1', {exact: true}).innerText(),
    '1,000 unique',
  );
  await button('Collapse all').click();
  assert.equal(await page.getByLabel('Total rows', {exact: true}).innerText(), '2,000 rows');
  assert.equal(await page.locator('.qc-data').count(), 0);
  await button('Expand all').click();
  assert((await page.locator('.qc-data').count()) > 0);
  await button('Remove Group 2').click();
  await button('Remove Group 1').click();
  await close();

  const widthGrip = page.getByRole('separator', {name: 'Resize Field 1', exact: true});
  await widthGrip.focus();
  await widthGrip.press('ArrowRight');
  assert.equal(await widthGrip.getAttribute('aria-valuenow'), '210');
  const vp = page.locator('.qc-viewport');
  // Sample visible row coverage after normal scroll increments.
  for (let step = 1; step <= 20; step++) {
    const covered = await vp.evaluate(async (el, step) => {
      el.scrollTop = step * 64;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rows = el.querySelectorAll('.qc-data');
      const rect = el.getBoundingClientRect();
      return (
        rows.length &&
        rows[0].getBoundingClientRect().top <= rect.top + 32 &&
        rows[rows.length - 1].getBoundingClientRect().bottom >= rect.bottom
      );
    }, step);
    assert(covered);
  }
  await vp.evaluate((el) => el.scrollTo(el.scrollWidth, el.scrollHeight));
  await visible(cell(1999, 49));
  assert.equal(Math.round((await cell(1999, 0).boundingBox()).x), 48);
  await cell(1999, 49).focus();
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => document.activeElement?.dataset.field === 'f48');
  await vp.evaluate((el) => el.scrollTo(0, 0));
  await visible(cell(0, 0));

  // Measure event-to-paint in the page, excluding automation round trips.
  async function measure(action) {
    return page.evaluate(async (action) => {
      const started = performance.now();
      if (action === 'filter') document.querySelector('button[title="Issues only"]').click();
      else {
        const select = document.querySelector('[aria-label="Group field 1"]');
        select.value = 'f8';
        select.dispatchEvent(new Event('change', {bubbles: true}));
      }
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return performance.now() - started;
    }, action);
  }
  const filterMs = await measure('filter');
  await button('20 rows with issues').click();
  await button('Group').click();
  await button('Add group').click();
  const groupMs = await measure('group');
  await button('Remove Group 1').click();
  await close();

  async function reveal(index) {
    for (let i = 0; i < 60 && !(await cell(0, index).count()); i++) {
      await vp.evaluate((el) => (el.scrollLeft += 250));
      await page.waitForTimeout(20);
    }
    await cell(0, index).scrollIntoViewIfNeeded();
  }
  async function edit(index, input, expected) {
    await reveal(index);
    await cell(0, index).dblclick();
    const editor = page.getByLabel('Edit Field ' + (index + 1), {exact: true});
    if (typeof input === 'boolean') await editor.setChecked(input);
    else if (Array.isArray(input)) await editor.selectOption(input);
    else await editor.fill(input);
    await editor.press('Enter');
    await page.waitForFunction(
      ({index}) => fixture.writes.at(-1)?.patch && 'f' + index in fixture.writes.at(-1).patch,
      {index},
    );
    assert.deepEqual(await page.evaluate(() => fixture.writes.at(-1)), {
      id: 'r0',
      patch: {['f' + index]: expected},
    });
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));
  }
  await cell(0, 0).focus();
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => document.activeElement?.dataset.field === 'f1');
  await page.keyboard.press('Shift+Tab');
  await page.waitForFunction(() => document.activeElement?.dataset.field === 'f0');
  await cell(0, 0).press('Enter');
  const rendersBeforeTyping = await page.evaluate(() => fixture.renders);
  await page.getByLabel('Edit Field 1', {exact: true}).fill('cancel');
  assert.equal(await page.evaluate(() => fixture.renders), rendersBeforeTyping);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => fixture.writes.length), 0);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.field), 'f0');
  await edit(0, 'Corrected', 'Corrected');
  await page.waitForFunction(() => !document.querySelector('[data-record="r0"][data-issue="f0"]'));
  await cell(0, 0).focus();
  await visible(tip.getByText('Field 4 – Check amount', {exact: false}));
  assert.equal(await tip.getByRole('listitem').count(), 1);
  await page.getByLabel('Validation diagnostics').click();
  assert.equal(await page.getByText('Field 1 – Missing cost – 1 row', {exact: true}).count(), 0);
  await visible(page.getByText('Field 4 – Check amount – 20 rows', {exact: true}));
  await page.getByLabel('Validation diagnostics').click();
  await edit(2, 'First\nSecond', 'First\nSecond');
  await edit(3, '250', 250);
  await edit(4, '99.5', 99.5);
  await edit(5, '12.5', 0.125);
  await edit(6, '2026-04-04', '2026-04-04');
  await edit(7, false, false);
  await edit(8, ['two'], {id: 'two'});
  await edit(9, ['two'], [{id: 'two'}]);
  await reveal(10);
  await cell(0, 10).dblclick();
  const picker = page.getByRole('dialog', {name: 'Edit Field 11'});
  await picker.getByLabel('Search linked records').fill('Linked 4');
  await picker.getByRole('checkbox', {name: 'Linked 4'}).check();
  await picker.getByRole('button', {name: 'Save links'}).click();
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));
  assert.deepEqual(await page.evaluate(() => fixture.writes.at(-1).patch), {
    f10: [{id: 'link0'}, {id: 'link4'}],
  });
  await configure({singleLink: true});
  await cell(0, 10).press('Enter');
  await picker.getByRole('radio', {name: 'Linked 2'}).check();
  await picker.getByRole('button', {name: 'Save links'}).click();
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));
  assert.deepEqual(await page.evaluate(() => fixture.writes.at(-1).patch), {f10: [{id: 'link2'}]});
  await configure({reject: true});
  await cell(0, 10).dblclick();
  await picker.getByRole('button', {name: 'Remove Linked 2'}).click();
  await picker.getByRole('button', {name: 'Save links'}).click();
  await visible(page.getByRole('alert').getByText('Sample save rejected', {exact: false}));
  assert.deepEqual(await page.evaluate(() => fixture.writes.at(-1).patch), {f10: []});
  assert.equal(await cell(0, 10).innerText(), 'Linked 2');
  await configure({reject: false, writeAllowed: false});
  await cell(0, 10).dblclick();
  assert.equal(await picker.count(), 0);
  await configure({writeAllowed: true});
  await vp.evaluate((el) => el.scrollTo(0, 0));
  await visible(cell(0, 1));
  await cell(0, 1).dblclick();
  await visible(page.getByRole('alert').getByText('This cell is read-only.', {exact: false}));
  for (const index of [13, 14]) {
    await reveal(index);
    await cell(0, index).dblclick();
    assert.equal(await page.locator('.qc-editor').count(), 0);
  }
  await vp.evaluate((el) => el.scrollTo(0, 0));
  await configure({writeAllowed: false});
  await cell(0, 0).dblclick();
  assert.equal(await page.locator('.qc-editor').count(), 0);
  await configure({writeAllowed: true, reject: true, delay: 400});
  await cell(0, 0).dblclick();
  await page.getByLabel('Edit Field 1', {exact: true}).fill('Transient');
  await page.keyboard.press('Enter');
  await visible(cell(0, 0).getByText('Transient'));
  await visible(page.getByRole('alert').getByText('Sample save rejected', {exact: false}));
  assert.equal(await cell(0, 0).innerText(), 'Corrected');
  await configure({last: false, dark: true});
  await page.waitForFunction(() => document.querySelector('[role=grid]').ariaColCount === '50');
  assert.equal(await page.locator('.qc-grid').getAttribute('data-theme'), 'dark');
  await checkRowTint();
  await configure({last: true});
  await button('Row height').click();
  await dialog('Row height').getByLabel('Row height').selectOption('tall');
  assert.equal(Math.round((await cell(0, 0).boundingBox()).height), 88);
  await close();
  await configure({count: 0});
  await visible(page.getByText('No records in this table.'));
  assert.deepEqual(errors, []);
  console.info(
    JSON.stringify({fixture: '2000 x 50', firstMs, filterMs, groupMs, liveCells, checks: 'passed'}),
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
