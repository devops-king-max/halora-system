import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { Client } from 'pg';
import request from 'supertest';
import { chromium } from 'playwright';
import { HaloraApiClient, catalogPriceCeiling, priceAtSliderPosition, priceSliderState, loadCatalogSnapshot, selectCatalogProducts } from '@halora/api-client';
import { createApp } from '../src/app/app.ts';
import { Database, type Row } from '../src/core/db.ts';
import { root, settings } from '../src/core/config.ts';

const require = createRequire(import.meta.url);
const configured = process.env.TEST_DATABASE_URL;
test('customer product filters and admin removal on an isolated database', { skip: !configured, timeout: 480000 }, async suite => {
  const databaseName = `halora_test_${randomUUID().replaceAll('-', '')}`;
  const username = `search_${randomUUID().slice(0, 8)}`, password = randomUUID() + 'Aa1!';
  const marker = randomUUID().slice(0, 8);
  const url = new URL(configured!); url.pathname = '/postgres';
  const maintenance = new Client({ connectionString: url.toString() }); await maintenance.connect();
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  try {
    await maintenance.query(`CREATE DATABASE "${databaseName}"`);
    url.pathname = '/' + databaseName; process.env.DATABASE_URL = url.toString(); process.env.VALIDATE_RESPONSES = 'true';
    const env = { ...process.env, BOOTSTRAP_ADMIN_USERNAME: username, BOOTSTRAP_ADMIN_PASSWORD: password,
      BOOTSTRAP_ADMIN_EMAIL: username + '@example.test', BOOTSTRAP_ADMIN_FULL_NAME: 'Người kiểm chứng tìm kiếm', BOOTSTRAP_ADMIN_PHONE: '0900000000' };
    for (const file of ['migrate.ts', 'bootstrap.ts']) execFileSync(process.execPath, [require.resolve('tsx/cli'), resolve(root, 'backend/api/scripts', file)], { env, stdio: 'pipe', windowsHide: true });
    app = await createApp(); await app.listen(0, '127.0.0.1');
    const db = app.get(Database), address = app.getHttpServer().address() as { port: number };
    const login = await request(app.getHttpServer()).post('/api/v1/auth/staff/login').send({ identifier: username, password }); assert.equal(login.status, 200);
    const token = login.body.data.accessToken;
    const post = async (path: string, body: unknown): Promise<Row> => {
      const response = await request(app!.getHttpServer()).post('/api/v1' + path).set('Authorization', 'Bearer ' + token).set('Idempotency-Key', randomUUID()).send(body);
      assert.ok(response.status < 400, `${path}: ${response.status} ${JSON.stringify(response.body)}`); return response.body.data;
    };
    const categories: Row[] = [], brands: Row[] = [];
    for (const suffix of ['A', 'B']) {
      categories.push(await post('/admin/categories', { name: `Loại ${marker} ${suffix}`, description: null, status: 'ACTIVE' }));
      brands.push(await post('/admin/brands', { name: `Thương hiệu ${marker} ${suffix}`, description: null, status: 'ACTIVE' }));
    }
    const products: Record<string, Row> = {}, stock: { variantId: unknown; quantityDelta: number }[] = [];
    async function product(label: string, choices: [string, number, number, string?][], group = 0) {
      const row = await db.insert('products', { name: `Sản phẩm ${marker} ${label}`, slug: randomUUID(), categoryId: categories[group].id, brandId: brands[group].id });
      products[label] = row;
      for (const [salePrice, quantity, threshold, status = 'ACTIVE'] of choices) {
        const variant = await post(`/admin/products/${row.id}/variants`, { name: 'Quy cách ' + salePrice, salePrice, referenceCostPrice: null, lowStockThreshold: threshold, status, color: null, volumeMl: null, weightGrams: null });
        if (quantity) stock.push({ variantId: variant.id, quantityDelta: quantity });
      }
    }
    await product('Hai đầu', [['100000', 0, 0], ['900000', 7, 0]]);
    await product('Đúng giá hết hàng', [['500000', 0, 0], ['900000', 7, 0]]);
    await product('Phù hợp', [['500000', 7, 0], ['100000', 7, 0, 'INACTIVE']], 1);
    await product('Không biến thể', []);
    await product('Bằng ngưỡng', [['500000', 5, 5]]);
    await product('Số tiền lớn', [['9007199254740993', 1, 0]]);
    const adjustment = await post('/admin/inventory-adjustments', { reason: 'Đối chiếu khả năng mua', items: stock });
    await post(`/admin/inventory-adjustments/${adjustment.id}/post`, { version: adjustment.version });
    const promotion = await post('/admin/promotions', { name: `Ưu đãi ${marker}`, type: 'PRODUCT', status: 'ACTIVE', description: null, startsAt: '2020-01-01T00:00:00Z', endsAt: '2099-01-01T00:00:00Z', maxUses: null });
    await post(`/admin/promotions/${promotion.id}/product-rules`, { productId: products['Phù hợp'].id, variantId: null, discountType: 'PERCENT', discountPercent: '20.00', minQuantity: 1, maxDiscountAmount: null });
    const client = new HaloraApiClient({ baseUrl: `http://127.0.0.1:${address.port}/api/v1` });
    const snapshot = await loadCatalogSnapshot({ products: query => client.products.listPublic(query), categories: query => client.categories.listPublic(query), brands: query => client.brands.listPublic(query) }, { requirePublicFilters: true });
    await suite.test('public payload only exposes active variant price and purchasability', async () => {
      const row = snapshot.products.find(row => row.id === products['Phù hợp'].id)!;
      assert.deepEqual(row.filterVariants, [{ discountedPrice: '400000', inStock: true }]);
      assert.equal(snapshot.products.find(row => row.id === products['Bằng ngưỡng'].id)!.filterVariants[0].inStock, false);
      assert.deepEqual(snapshot.products.find(row => row.id === products['Không biến thể'].id)!.filterVariants, []);
      for (const item of snapshot.products) for (const variant of item.filterVariants) assert.deepEqual(Object.keys(variant).sort(), ['discountedPrice', 'inStock']);
      assert.doesNotMatch(JSON.stringify(snapshot.products), /"(?:stockQuantity|referenceCostPrice|lowStockThreshold|supplierId)"/);
    });
    await suite.test('effective prices, same variant stock, exclusions and large amounts match intended products', () => {
      const find = (query: Parameters<typeof selectCatalogProducts>[1]) => selectCatalogProducts(snapshot, { search: marker, ...query }).map(row => row.id).sort();
      assert.deepEqual(find({ minPrice: '400000', maxPrice: '600000', inStock: true }), [products['Phù hợp'].id]);
      assert.deepEqual(find({ minPrice: '500000', maxPrice: '500000' }), [products['Bằng ngưỡng'].id, products['Đúng giá hết hàng'].id].sort());
      assert.deepEqual(find({ minPrice: '500000', maxPrice: '500000', inStock: true }), []);
      assert.deepEqual(find({ minPrice: '9007199254740993', maxPrice: '9007199254740993', inStock: true }), [products['Số tiền lớn'].id]);
      assert.deepEqual(find({ categoryIds: [String(categories[0].id), String(categories[1].id)], brandIds: [String(brands[1].id)] }), [products['Phù hợp'].id]);
      assert.deepEqual(find({ categoryIds: [String(categories[1].id)], excludedBrandIds: [String(brands[1].id)] }), []);
    });
    const comparisons = [
      ['gt', '> Lớn hơn', ['Hai đầu','Đúng giá hết hàng','Số tiền lớn']],
      ['lt', '< Nhỏ hơn', ['Hai đầu','Phù hợp']],
      ['gte', '>= Lớn hơn hoặc bằng', ['Hai đầu','Đúng giá hết hàng','Bằng ngưỡng','Số tiền lớn']],
      ['lte', '<= Nhỏ hơn hoặc bằng', ['Hai đầu','Đúng giá hết hàng','Phù hợp','Bằng ngưỡng']],
      ['eq', '= Bằng', ['Đúng giá hết hàng','Bằng ngưỡng']],
      ['ne', '≠ Khác', ['Hai đầu','Đúng giá hết hàng','Phù hợp','Số tiền lớn']],
    ] as const;
    await suite.test('all operators evaluate actual discounted SKU prices before pagination', () => {
      for (const [priceOperator,,names] of comparisons) {
        const matches=selectCatalogProducts(snapshot,{search:marker,priceOperator,priceValue:'500000'}).map(row=>row.id).sort();
        assert.deepEqual(matches,names.map(name=>products[name].id).sort(),priceOperator);
      }
      assert.deepEqual(selectCatalogProducts(snapshot,{search:marker,priceOperator:'lt',priceValue:'500000',inStock:true}).map(row=>row.id),[products['Phù hợp'].id]);
      assert.equal(selectCatalogProducts(snapshot,{search:marker,priceOperator:'eq',priceValue:'500000',inStock:true}).length,0);
    });
    async function waitReady(origin: string) {
      for (let index = 0; index < 200; index++) { try { if ((await fetch(origin)).ok) return; } catch { /* starting */ } await new Promise(done => setTimeout(done, 200)); }
      throw new Error('Test server did not start');
    }
    await suite.test('web customer form, URL navigation, mobile layout and admin absence', { skip: process.env.HALORA_BROWSER_TEST !== 'true', timeout: 180000 }, async () => {
      const servers = [] as ReturnType<typeof spawn>[];
      const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) });
      try {
        for (const [kind, port] of [['storefront', 5187], ['admin', 5189]] as const) {
          const vite = resolve(dirname(require.resolve('vite/package.json', { paths: [resolve(root, 'apps', kind)] })), 'bin/vite.js');
          servers.push(spawn(process.execPath, [vite, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: resolve(root, 'apps', kind), env: { ...process.env, API_PROXY_TARGET: `http://127.0.0.1:${address.port}` }, stdio: 'ignore', windowsHide: true }));
          settings.origins.push(`http://127.0.0.1:${port}`); await waitReady(`http://127.0.0.1:${port}`);
        }
        const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }); page.setDefaultTimeout(15000);
        const errors: string[] = [], requests: string[] = []; page.on('pageerror', error => errors.push(error.message));
        page.on('request', req => { if (/\/api\/v1\/(?:products|categories|brands)(?:[/?]|$)/.test(req.url())) requests.push(req.url()); });
        await page.goto(`http://127.0.0.1:5187/products?search=${marker}`);
        await page.locator('.catalog-products .product-card').first().waitFor(); const before = requests.length;
        const open = async () => { await page.getByRole('button', { name: /^Tìm kiếm nâng cao/ }).click(); const dialog = page.getByRole('dialog', { name: 'Tìm kiếm nâng cao', exact: true }); await dialog.waitFor(); return dialog; };
        let dialog = await open();
        assert.equal(await dialog.getByRole('slider').count(), 2);
        for (const [field, label] of [['Giá thấp nhất (VND)', 'Chọn giá thấp nhất'], ['Giá cao nhất (VND)', 'Chọn giá cao nhất']]) {
          const input = dialog.getByLabel(field, { exact: true }), slider = dialog.getByRole('slider', { name: label, exact: true });
          await input.fill('777777');
          assert.equal(Number(await slider.inputValue()), priceSliderState(catalogPriceCeiling(snapshot.products), '777777').position);
          await slider.focus(); await slider.press('End');
          assert.equal(await input.inputValue(), catalogPriceCeiling(snapshot.products));
        }
        await dialog.getByLabel('Giá thấp nhất (VND)', { exact: true }).fill('600000'); await dialog.getByLabel('Giá cao nhất (VND)', { exact: true }).fill('400000');
        await dialog.getByRole('button', { name: 'Áp dụng', exact: true }).click(); await dialog.getByRole('alert').waitFor();
        assert.equal(await dialog.getByLabel('Giá thấp nhất (VND)', { exact: true }).evaluate(node => node === document.activeElement), true);
        await dialog.getByLabel('Giá thấp nhất (VND)', { exact: true }).fill('400000'); await dialog.getByLabel('Giá cao nhất (VND)', { exact: true }).fill('600000');
        await dialog.getByLabel('Chỉ sản phẩm còn hàng', { exact: true }).check();
        await page.keyboard.press('Escape'); dialog = await open();
        assert.equal(await dialog.getByLabel('Giá thấp nhất (VND)', { exact: true }).inputValue(), '400000');
        for (const [width, height] of [[1440, 1000], [900, 900], [390, 844]]) {
          await page.setViewportSize({ width, height });
          assert.equal(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth), true);
          assert.doesNotMatch(await dialog.innerText(), /\b(?:AND|OR|NOT|JSON)\b/);
          await page.screenshot({ path: resolve(root, `.local/customer-search-web-${width}.png`) });
        }
        await dialog.getByRole('button', { name: 'Áp dụng', exact: true }).click(); await dialog.waitFor({ state: 'hidden' });
        await page.locator('.catalog-products').getByText(String(products['Phù hợp'].name), { exact: true }).waitFor();
        assert.equal(await page.locator('.catalog-products .product-card').count(), 1);
        assert.match(await page.locator('.matched-variant-price').innerText(), /400\.000/);
        dialog = await open(); await dialog.getByLabel('Giá thấp nhất (VND)', { exact: true }).fill('900000');
        await dialog.getByRole('button', { name: 'Khôi phục bản đang áp dụng' }).click();
        assert.equal(await dialog.getByLabel('Giá thấp nhất (VND)', { exact: true }).inputValue(), '400000');
        await dialog.getByRole('checkbox', { name: String(categories[0].name), exact: true }).check(); await dialog.getByRole('checkbox', { name: String(categories[1].name), exact: true }).check();
        await dialog.getByRole('button', { name: 'Áp dụng', exact: true }).click(); await dialog.waitFor({ state: 'hidden' });
        assert.equal(new URL(page.url()).searchParams.getAll('categoryId').length, 2);
        await page.goBack(); assert.equal(new URL(page.url()).searchParams.getAll('categoryId').length, 0);
        await page.goForward(); await page.reload(); await page.locator('.catalog-products .product-card').first().waitFor();
        const afterReload = requests.length;
        dialog = await open(); await dialog.getByText('Loại trừ', { exact: true }).click();
        await dialog.locator('fieldset').filter({ has: page.getByText('Thương hiệu cần loại trừ', { exact: true }) }).getByRole('checkbox', { name: String(brands[1].name), exact: true }).check();
        await dialog.getByRole('button', { name: 'Áp dụng', exact: true }).click(); await dialog.waitFor({ state: 'hidden' });
        await page.getByText('Không tìm thấy sản phẩm phù hợp. Hãy thử bỏ bớt bộ lọc hoặc đổi từ khóa.', { exact: true }).waitFor();
        assert.equal(requests.length, afterReload); assert.ok(afterReload > before);
        dialog = await open(); await dialog.getByRole('button', { name: 'Xóa lọc nâng cao', exact: true }).click(); await dialog.waitFor({ state: 'hidden' });
        assert.equal(new URL(page.url()).searchParams.get('search'), marker);
        await page.locator('.catalog-products .product-card').first().waitFor();
        assert.equal(await page.locator('.catalog-products .product-card').count(), 6);
        const beforeComparisons=requests.length;
        for (const [operator,,names] of comparisons) {
          dialog=await open();
          await dialog.getByLabel('So sánh giá',{exact:true}).selectOption(operator);
          assert.equal(await dialog.getByLabel('Giá thấp nhất (VND)',{exact:true}).count(),0);
          await dialog.getByLabel('Giá cần so sánh (VND)',{exact:true}).fill('500000');
          await dialog.getByRole('button',{name:'Áp dụng',exact:true}).click();await dialog.waitFor({state:'hidden'});
          await page.waitForFunction(count=>document.querySelectorAll('.catalog-products .product-card').length===count,names.length);
          for (const name of names) await page.locator('.catalog-products').getByText(String(products[name].name),{exact:true}).waitFor();
          assert.equal(new URL(page.url()).searchParams.get('priceOperator'),operator);
          assert.equal(new URL(page.url()).searchParams.get('minPrice'),null);
        }
        assert.equal(requests.length,beforeComparisons);
        dialog=await open();
        const priceInput=dialog.getByLabel('Giá cần so sánh (VND)',{exact:true});
        const priceSlider=dialog.getByRole('slider',{name:'Chọn giá cần so sánh',exact:true});
        const ceiling=catalogPriceCeiling(snapshot.products)!;
        await priceInput.fill('777777');
        assert.equal(await priceInput.inputValue(),'777777');
        assert.equal(Number(await priceSlider.inputValue()),priceSliderState(ceiling,'777777').position);
        const expanded='999999999999999999';
        await priceInput.fill(expanded);assert.equal(await priceSlider.inputValue(),'1000');
        await priceSlider.scrollIntoViewIfNeeded();const bounds=(await priceSlider.boundingBox())!;
        await page.mouse.move(bounds.x+bounds.width*.25,bounds.y+bounds.height/2);await page.mouse.down();
        await page.mouse.move(bounds.x+bounds.width*.7,bounds.y+bounds.height/2,{steps:8});
        const tick=Number(await priceSlider.inputValue());assert.ok(tick>0&&tick<1000);
        assert.equal(await priceInput.inputValue(),priceAtSliderPosition(expanded,tick));
        await page.mouse.up();
        assert.equal(requests.length,beforeComparisons); // Dragging only edits the draft.
        await page.screenshot({path:resolve(root,'.local/price-slider-web-390.png')});
        await priceInput.fill('');assert.equal(await priceInput.inputValue(),'');
        await priceSlider.focus();await priceSlider.press('Home');assert.equal(await priceInput.inputValue(),'0');
        await priceInput.fill('');
        await dialog.getByRole('button',{name:'Áp dụng',exact:true}).click();await dialog.getByRole('alert').waitFor();
        assert.equal(await dialog.getByLabel('Giá cần so sánh (VND)',{exact:true}).evaluate(node=>node===document.activeElement),true);
        await dialog.getByRole('button',{name:'Khôi phục bản đang áp dụng',exact:true}).click();
        assert.equal(await dialog.getByLabel('So sánh giá',{exact:true}).inputValue(),'ne');
        assert.equal(await dialog.getByLabel('Giá cần so sánh (VND)',{exact:true}).inputValue(),'500000');
        for(const width of [1440,390]) {
          await page.setViewportSize({width,height:900});
          assert.equal(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth),true);
          await page.screenshot({path:resolve(root,`.local/price-operators-web-${width}.png`)});
        }
        await page.getByRole('button',{name:'Đóng tìm kiếm nâng cao',exact:true}).click();
        await page.getByRole('button',{name:/^Bỏ lọc Giá ≠/}).click();
        assert.equal(new URL(page.url()).searchParams.has('priceOperator'),false);
        assert.equal(new URL(page.url()).searchParams.has('priceValue'),false);
        await page.waitForFunction(()=>document.querySelectorAll('.catalog-products .product-card').length===6);
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.goto('http://127.0.0.1:5189/login');
        await page.getByLabel('Tên đăng nhập hoặc Email').fill(username); await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
        await page.getByRole('button', { name: 'Đăng nhập hệ thống' }).click(); await page.getByRole('heading', { name: 'Tổng quan hệ thống' }).waitFor();
        const adminRequests: string[] = []; page.on('request', req => { if (req.url().includes('advancedFilter')) adminRequests.push(req.url()); });
        for (const path of ['/invoices', '/accounts', '/customers', '/employees', '/categories', '/brands', '/products', '/suppliers', '/orders', '/goods-receipts', '/inventory-adjustments', '/promotions', '/banners', '/roles', '/inventory']) {
          await page.locator(`a[href="${path}"]`).first().click();
          assert.equal(await page.getByRole('button', { name: /Tìm kiếm nâng cao/ }).count(), 0, path);
        }
        await page.getByRole('tab', { name: /Lịch sử biến động/ }).click();
        assert.equal(await page.getByRole('button', { name: /Tìm kiếm nâng cao/ }).count(), 0);
        assert.deepEqual(adminRequests, []); assert.deepEqual(errors, []);
      } catch (error) {
        const failedPage=browser.contexts()[0]?.pages()[0];
        if(failedPage){await failedPage.screenshot({path:resolve(root,'.local/price-operators-web-failure.png')});console.log((await failedPage.locator('body').innerText()).slice(-2000));}
        throw error;
      } finally {
        await browser.close();
        for (const server of servers) if (server.exitCode === null) { const stopped = once(server, 'exit'); server.kill(); await stopped; }
      }
    });
    await suite.test('Expo app uses the same variant filtering and keeps the draft', { skip: process.env.HALORA_MOBILE_BROWSER_TEST !== 'true', timeout: 240000 }, async () => {
      const origin = 'http://localhost:5188'; settings.origins.push(origin);
      const server = spawn(process.execPath, [resolve(root, 'halora-mobile/node_modules/expo/bin/cli'), 'start', '--host', 'localhost', '--port', '5188', '--max-workers', '2'], {
        cwd: resolve(root, 'halora-mobile'), stdio: 'ignore', windowsHide: true,
        env: { ...process.env, CI: '1', EXPO_OFFLINE: '1', EXPO_NO_TELEMETRY: '1', EXPO_PUBLIC_API_URL: `http://127.0.0.1:${address.port}/api/v1` },
      });
      let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
      try {
        await waitReady(origin + '/status');
        browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) });
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } }); page.setDefaultTimeout(60000);
        const errors: string[] = [], requests: string[] = []; page.on('pageerror', error => errors.push(error.message));
        page.on('request', req => { if (/\/api\/v1\/(?:products|categories|brands)(?:[/?]|$)/.test(req.url())) requests.push(req.url()); });
        await page.goto(origin, { timeout: 120000 }); await page.getByRole('button', { name: 'Tìm kiếm nâng cao', exact: true }).waitFor();
        await page.getByLabel('Tìm sản phẩm', { exact: true }).fill(marker); await page.getByLabel('Tìm sản phẩm', { exact: true }).press('Enter');
        await page.getByText(String(products['Phù hợp'].name), { exact: true }).waitFor(); const before = requests.length;
        await page.getByRole('button', { name: 'Tìm kiếm nâng cao', exact: true }).click();
        assert.equal(await page.getByRole('slider').count(), 2);
        for (const [field, label] of [['Giá thấp nhất (VND)', 'Chọn giá thấp nhất'], ['Giá cao nhất (VND)', 'Chọn giá cao nhất']]) {
          const input = page.getByLabel(field, { exact: true }), slider = page.getByRole('slider', { name: label, exact: true });
          const ceiling = catalogPriceCeiling(snapshot.products)!;
          await input.fill('777777');
          assert.equal(Number(await slider.getAttribute('aria-valuenow')), priceSliderState(ceiling, '777777').position);
          await slider.scrollIntoViewIfNeeded(); const bounds = (await slider.boundingBox())!;
          await page.mouse.move(bounds.x + bounds.width * .25, bounds.y + bounds.height / 2); await page.mouse.down();
          await page.mouse.move(bounds.x + bounds.width * .7, bounds.y + bounds.height / 2, { steps: 5 });
          const tick = Number(await slider.getAttribute('aria-valuenow')); assert.ok(tick > 0);
          assert.equal(await input.inputValue(), priceAtSliderPosition(ceiling, tick)); await page.mouse.up();
        }
        await page.getByLabel('Giá thấp nhất (VND)', { exact: true }).fill('400000'); await page.getByLabel('Giá cao nhất (VND)', { exact: true }).fill('600000');
        await page.getByRole('checkbox', { name: 'Chỉ sản phẩm còn hàng', exact: true }).click();
        await page.getByRole('button', { name: 'Đóng tìm kiếm nâng cao', exact: true }).click();
        await page.getByRole('button', { name: 'Tìm kiếm nâng cao', exact: true }).click();
        assert.equal(await page.getByLabel('Giá thấp nhất (VND)', { exact: true }).inputValue(), '400000');
        await page.waitForFunction(() => {
          const modal = document.querySelector('[aria-modal="true"]');
          return modal && Math.abs(modal.getBoundingClientRect().top) < 1 && modal.getBoundingClientRect().height >= window.innerHeight - 1;
        });
        assert.equal(await page.getByRole('dialog').evaluate(node => node.scrollWidth <= node.clientWidth), true);
        assert.doesNotMatch(await page.getByRole('dialog').innerText(), /\b(?:AND|OR|NOT|JSON)\b/);
        await page.screenshot({ path: resolve(root, '.local/customer-search-app.png') });
        await page.getByRole('button', { name: 'Áp dụng', exact: true }).click();
        await page.getByText('1 sản phẩm', { exact: true }).waitFor();
        await page.getByText(/Biến thể phù hợp:.*400/).waitFor();
        assert.equal(requests.length, before);
        for (const [,label,names] of comparisons) {
          await page.getByRole('button',{name:'Tìm kiếm nâng cao',exact:true}).click();
          assert.equal(await page.getByRole('radio').count(),7);
          await page.getByRole('radio',{name:label,exact:true}).click();
          await page.getByLabel('Giá cần so sánh (VND)',{exact:true}).fill('500000');
          const stock=page.getByRole('checkbox',{name:'Chỉ sản phẩm còn hàng',exact:true});
          await stock.uncheck();
          assert.equal(await stock.isChecked(),false);
          await page.getByRole('button',{name:'Áp dụng',exact:true}).click();
          await page.getByRole('dialog').waitFor({state:'hidden'});
          await page.getByText(`${names.length} sản phẩm`,{exact:true}).waitFor({timeout:15000});
          for(const name of names)await page.getByText(String(products[name].name),{exact:true}).waitFor();
        }
        assert.equal(requests.length,before);
        await page.getByRole('button',{name:'Tìm kiếm nâng cao',exact:true}).click();
        const priceInput=page.getByLabel('Giá cần so sánh (VND)',{exact:true});
        const priceSlider=page.getByRole('slider',{name:'Chọn giá cần so sánh',exact:true});
        const ceiling=catalogPriceCeiling(snapshot.products)!;
        await priceInput.fill('777777');assert.equal(await priceInput.inputValue(),'777777');
        assert.equal(Number(await priceSlider.getAttribute('aria-valuenow')),priceSliderState(ceiling,'777777').position);
        const expanded='999999999999999999';await priceInput.fill(expanded);
        assert.equal(await priceSlider.getAttribute('aria-valuenow'),'1000');
        await priceSlider.scrollIntoViewIfNeeded();const bounds=(await priceSlider.boundingBox())!;
        await page.mouse.move(bounds.x+bounds.width*.25,bounds.y+bounds.height/2);await page.mouse.down();
        await page.mouse.move(bounds.x+bounds.width*.7,bounds.y+bounds.height/2,{steps:8});
        const tick=Number(await priceSlider.getAttribute('aria-valuenow'));assert.ok(tick>0&&tick<1000);
        assert.equal(await priceInput.inputValue(),priceAtSliderPosition(expanded,tick));
        await page.mouse.up();assert.equal(requests.length,before);
        await page.screenshot({path:resolve(root,'.local/price-slider-app-390.png')});
        await priceInput.fill('');assert.equal(await priceInput.inputValue(),'');
        await priceSlider.scrollIntoViewIfNeeded();await priceSlider.click({position:{x:0,y:22}});
        assert.equal(await priceInput.inputValue(),'0');await priceInput.fill('');
        await page.getByRole('button',{name:'Áp dụng',exact:true}).click();await page.getByRole('alert').waitFor();
        await page.getByRole('button',{name:'Khôi phục bản đang áp dụng',exact:true}).click();
        assert.equal(await page.getByRole('radio',{name:'≠ Khác',exact:true}).isChecked(),true);
        assert.equal(await page.getByLabel('Giá cần so sánh (VND)',{exact:true}).inputValue(),'500000');
        await page.screenshot({path:resolve(root,'.local/price-operators-app-390.png')});
        await page.getByRole('radio',{name:'Trong khoảng',exact:true}).click();
        assert.equal(await page.getByLabel('Giá thấp nhất (VND)',{exact:true}).inputValue(),'500000');
        assert.equal(await page.getByLabel('Giá cần so sánh (VND)',{exact:true}).count(),0);
        assert.deepEqual(errors, []);
      } catch (error) {
        const failedPage=browser?.contexts()[0]?.pages()[0];
        if(failedPage){await failedPage.screenshot({path:resolve(root,'.local/price-operators-app-failure.png')});console.log((await failedPage.locator('body').innerText()).slice(-2200));}
        throw error;
      } finally { await browser?.close(); if (server.exitCode === null) { const stopped = once(server, 'exit'); server.kill(); await stopped; } }
    });
  } finally {
    await app?.close();
    await maintenance.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()', [databaseName]);
    await maintenance.query(`DROP DATABASE IF EXISTS "${databaseName}"`); await maintenance.end();
  }
});
