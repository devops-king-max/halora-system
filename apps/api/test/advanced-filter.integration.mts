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
import { advancedFilterFields, operatorsFor, matchesAdvancedFilter, HaloraApiClient, type AdvancedFilter, type FilterField, type FilterResource } from '@halora/api-client';
import { createApp } from '../src/app.ts';
import { Database, type Row } from '../src/core/db.ts';
import { root, settings } from '../src/core/config.ts';
import { compileAdvancedFilter } from '../src/core/advanced-filter.ts';

const require = createRequire(import.meta.url);
const configured = process.env.TEST_DATABASE_URL;
const cond = (field: string, operator: string, value?: unknown, not?: boolean): AdvancedFilter => ({ kind: 'condition', field, operator, ...(value !== undefined ? { value } : {}), ...(not !== undefined ? { not } : {}) } as AdvancedFilter);
const resources: Record<FilterResource, [string, string]> = {
  accounts: ['api_accounts', '/admin/accounts'], customers: ['api_customers', '/admin/customers'], employees: ['api_employees', '/admin/employees'], categories: ['categories', '/admin/categories'], brands: ['api_brands', '/admin/brands'], products: ['api_products', '/admin/products'], suppliers: ['suppliers', '/admin/suppliers'], orders: ['api_orders', '/admin/orders'], invoices: ['invoices', '/admin/invoices'], 'goods-receipts': ['goods_receipts', '/admin/goods-receipts'], 'inventory-adjustments': ['inventory_adjustments', '/admin/inventory-adjustments'], promotions: ['api_promotions', '/admin/promotions'], banners: ['api_banners', '/admin/banners'], balances: ['api_balances', '/admin/inventory/balances'], movements: ['stock_movements', '/admin/inventory/movements'],
};

test('advanced filters on a disposable PostgreSQL 18 database', { skip: !configured, timeout: 240000 }, async suite => {
  const databaseName = `halora_test_${randomUUID().replaceAll('-', '')}`;
  const username = `filter_${randomUUID().slice(0, 8)}`, password = randomUUID() + 'Aa1!';
  const url = new URL(configured!); url.pathname = '/postgres';
  const maintenance = new Client({ connectionString: url.toString() });
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  await maintenance.connect();
  try {
    await maintenance.query(`CREATE DATABASE "${databaseName}"`);
    url.pathname = '/' + databaseName;
    process.env.DATABASE_URL = url.toString(); process.env.VALIDATE_RESPONSES = 'true';
    const env = { ...process.env, BOOTSTRAP_ADMIN_USERNAME: username, BOOTSTRAP_ADMIN_PASSWORD: password, BOOTSTRAP_ADMIN_EMAIL: username + '@example.test', BOOTSTRAP_ADMIN_FULL_NAME: 'Người kiểm chứng bộ lọc', BOOTSTRAP_ADMIN_PHONE: '0900000000' };
    for (const file of ['migrate.ts', 'bootstrap.ts']) execFileSync(process.execPath, [require.resolve('tsx/cli'), resolve(root, 'apps/api/scripts', file)], { env, stdio: 'pipe', windowsHide: true });
    app = await createApp(); await app.listen(0, '127.0.0.1');
    const db = app.get(Database);
    const login = await request(app.getHttpServer()).post('/api/v1/auth/staff/login').send({ identifier: username, password });
    assert.equal(login.status, 200);
    const token = login.body.data.accessToken;
    const get = (path: string, filter?: unknown, extra: Record<string, unknown> = {}) => request(app!.getHttpServer()).get('/api/v1' + path).set('Authorization', 'Bearer ' + token).query({ ...(filter !== undefined ? { advancedFilter: JSON.stringify(filter) } : {}), limit: 100, ...extra });
    const post = async (path: string, body: unknown, access = token): Promise<any> => {
      const response = await request(app!.getHttpServer()).post('/api/v1' + path).set('Authorization', 'Bearer ' + access).set('Idempotency-Key', randomUUID()).send(body);
      assert.ok(response.status < 400, `${path}: ${response.status} ${JSON.stringify(response.body)}`);
      return response.body.data;
    };
    // These additional records exist only in the random test database and are removed with it.
    const marker = randomUUID();
    await db.query("INSERT INTO categories(name,description) SELECT $1||n,CASE WHEN n%2=0 THEN NULL ELSE 'ĐỎ %_ '||n END FROM generate_series(1,105) n", [marker]);
    // Exercise document lists with real transactions, not an empty result or fabricated UI response.
    const category = await post('/admin/categories', { name: 'Loại đối chiếu ' + randomUUID(), description: null, status: 'ACTIVE' });
    const brand = await post('/admin/brands', { name: 'Thương hiệu đối chiếu ' + randomUUID(), description: null, status: 'ACTIVE' });
    const product = await post('/admin/products', { name: 'Sản phẩm đối chiếu ' + randomUUID(), slug: randomUUID(), categoryId: category.id, brandId: brand.id, description: null, ingredients: null, benefits: null, isFeatured: false, status: 'ACTIVE', initialVariant: { salePrice: '200000', referenceCostPrice: null, lowStockThreshold: 0 } });
    const variants = await get(`/admin/products/${product.id}/variants`); assert.equal(variants.status, 200); const variant = variants.body.data[0];
    const supplier = await post('/admin/suppliers', { name: 'Nhà cung cấp đối chiếu ' + randomUUID(), contactName: 'Liên hệ đối chiếu', phone: '0900000002', email: 'filter_supplier_' + randomUUID() + '@example.test', address: 'Địa chỉ cung ứng đối chiếu', status: 'ACTIVE' });
    await post(`/admin/suppliers/${supplier.id}/variants`, { variantId: variant.id, quotedCostPrice: '100000', status: 'ACTIVE' });
    const receipt = await post('/admin/goods-receipts', { supplierId: supplier.id, receivedAt: new Date().toISOString(), items: [{ variantId: variant.id, quantity: 5 }] });
    await post(`/admin/goods-receipts/${receipt.id}/post`, { version: receipt.version });
    const adjustment = await post('/admin/inventory-adjustments', { reason: 'Đối chiếu bộ lọc biến động', items: [{ variantId: variant.id, quantityDelta: -1 }] });
    await post(`/admin/inventory-adjustments/${adjustment.id}/post`, { version: adjustment.version });
    const customerName = 'filter_customer_' + randomUUID().slice(0, 8);
    await post('/admin/accounts', { realm: 'CUSTOMER', username: customerName, email: customerName + '@example.test', password, fullName: 'Khách hàng đối chiếu', phone: '0900000003' });
    const customerLogin = await post('/auth/customer/login', { identifier: customerName, password, sessionTransport: 'COOKIE' });
    const customerToken = customerLogin.accessToken;
    const address = await post('/me/addresses', { recipientName: 'Người nhận đối chiếu', recipientPhone: '0900000003', addressLine: 'Địa chỉ đối chiếu', provinceName: 'Thành phố Hồ Chí Minh', wardName: 'Phường đối chiếu', isDefault: true }, customerToken);
    for (let index = 0; index < 2; index++) {
      const input = { addressId: address.id, paymentMethod: 'COD', items: [{ variantId: variant.id, quantity: 1 }] };
      const quote = await post('/me/checkout/quote', input, customerToken);
      let order = await post('/me/orders', { ...input, quoteToken: quote.quoteToken }, customerToken);
      order = await post(`/admin/orders/${order.id}/confirm`, { version: order.version });
      order = await post(`/admin/orders/${order.id}/dispatch`, { version: order.version });
      const payment = await post(`/admin/orders/${order.id}/payments`, { method: 'COD', amount: order.totalAmount });
      await post(`/admin/payments/${payment.id}/confirm`, {});
      const latestOrder = await request(app!.getHttpServer()).get(`/api/v1/admin/orders/${order.id}`).set('Authorization', 'Bearer ' + token); assert.equal(latestOrder.status, 200); order = latestOrder.body.data;
      order = await post(`/admin/orders/${order.id}/complete`, { version: order.version });
      const invoice = await post(`/admin/orders/${order.id}/invoice`, {});
      if (index === 1) await post(`/admin/invoices/${invoice.id}/post`, { version: invoice.version });
    }

    await suite.test('every allowed field/operator agrees with RAM evaluation and total count', async () => {
      let cases = 0;
      for (const [resource, [view, path]] of Object.entries(resources) as [FilterResource, [string, string]][]) {
        const response = await get(path); assert.equal(response.status, 200, path + ' ' + JSON.stringify(response.body));
        let rows: Row[] = (await db.query(`SELECT * FROM "${view}"`));
        if (resource === 'accounts') {
          const roles = await db.query('SELECT id,code FROM roles');
          rows = rows.map(row => ({ ...row, roleCode: (row.roleIds as string[]).map(id => roles.find(role => role.id === id)!.code) }));
        }
        if (resource === 'employees') rows = rows.map(row => ({ ...row, hasAccount: row.accountId != null }));
        if (resource === 'products') {
          const categories = await db.query('SELECT id,name FROM categories'), brands = await db.query('SELECT id,name FROM brands');
          rows = response.body.data.map((row: Row) => ({ ...row, ...(row.variantSummary as Row), sku: row.searchSkus, categoryName: categories.find(item => item.id === row.categoryId)?.name, brandName: brands.find(item => item.id === row.brandId)?.name }));
        }
        if (resource === 'promotions') rows = rows.map(row => ({ ...row, validity: row.status !== 'ACTIVE' ? 'INACTIVE' : Date.now() < Date.parse(String(row.startsAt)) ? 'UPCOMING' : Date.now() > Date.parse(String(row.endsAt)) ? 'EXPIRED' : 'EFFECTIVE' }));
        for (const field of advancedFilterFields[resource] as FilterField[]) {
          const sample = rows.map(row => row[field.key]).find(value => value != null && (!Array.isArray(value) || value.length));
          const value = field.options?.[0].value ?? (field.kind === 'boolean' ? false : field.kind === 'date' ? '2026-10-29' : field.kind === 'money' || field.kind === 'integer' ? String(sample ?? '0') : Array.isArray(sample) ? String(sample[0]) : String(sample ?? 'x'));
          for (const operator of operatorsFor(field)) {
            const filter = cond(field.key, operator, operator === 'isNull' || operator === 'notNull' ? undefined : value);
            const actual = await get(path, filter);
            assert.equal(actual.status, 200, `${resource}.${field.key}.${operator}: ${JSON.stringify(actual.body)}`);
            const expected = rows.filter(row => matchesAdvancedFilter(resource, filter, row));
            assert.equal(actual.body.meta.total, expected.length, `${resource}.${field.key}.${operator}`);
            const key = resource === 'balances' ? 'variantId' : 'id';
            assert.ok(actual.body.data.every((row: Row) => expected.some(item => item[key] === row[key])), `${resource}.${field.key}.${operator} returned a wrong row`);
            cases++;
          }
        }
      }
      console.log(`Compared ${cases} SQL/RAM field-operator cases across 15 lists.`);
    });
    await suite.test('nested NOT/OR and existing filters apply before pagination; wildcards stay literal', async () => {
      const filter: AdvancedFilter = { kind: 'group', logic: 'AND', children: [cond('name', 'contains', marker), { kind: 'group', logic: 'OR', not: true, children: [cond('description', 'isNull'), cond('description', 'contains', '%_ 1')] }] };
      const first = await get('/admin/categories', filter, { limit: 1, page: 1, status: 'ACTIVE' });
      const second = await get('/admin/categories', filter, { limit: 1, page: 2, status: 'ACTIVE' });
      assert.equal(first.status, 200); assert.ok(first.body.meta.total > 1);
      assert.equal(second.body.meta.total, first.body.meta.total); assert.notEqual(first.body.data[0].id, second.body.data[0].id);
      const none = await get('/admin/categories', filter, { search: 'never_' + marker }); assert.equal(none.body.meta.total, 0);
      const literal = await get('/admin/categories', { kind: 'group', logic: 'AND', children: [cond('name', 'contains', marker), cond('description', 'contains', 'đỏ %_')] });
      assert.equal(literal.status, 200); assert.equal(literal.body.meta.total, 53);
    });
    await suite.test('invalid trees are rejected; authorization and public endpoints cannot be widened', async () => {
      for (const filter of [cond('passwordHash', 'eq', 'x'), cond('name', 'gt', 'x'), { kind: 'group', logic: 'XOR', children: [cond('name', 'eq', 'x')] }]) assert.equal((await get('/admin/categories', filter)).status, 400);
      const injection = await get('/admin/categories', cond('name', 'eq', "' OR 1=1; --")); assert.equal(injection.status, 200); assert.equal(injection.body.meta.total, 0);
      assert.equal((await request(app!.getHttpServer()).get('/api/v1/admin/categories').query({ advancedFilter: JSON.stringify(cond('name', 'eq', 'x', true)) })).status, 401);
      assert.equal((await request(app!.getHttpServer()).get('/api/v1/categories').query({ advancedFilter: JSON.stringify(cond('name', 'eq', 'x')) })).status, 400);
      assert.equal((await request(app!.getHttpServer()).get('/api/v1/admin/categories').set('Authorization', 'Bearer ' + token).query({ advancedFilter: '{broken' })).status, 400);
      const restricted = 'restricted_' + randomUUID().slice(0, 8);
      const created = await request(app!.getHttpServer()).post('/api/v1/admin/accounts').set('Authorization', 'Bearer ' + token).send({ realm: 'STAFF', username: restricted, email: restricted + '@example.test', password, fullName: 'Nhân viên kiểm chứng quyền', phone: '0900000001', roleIds: [] });
      assert.equal(created.status, 201);
      const signedIn = await request(app!.getHttpServer()).post('/api/v1/auth/staff/login').send({ identifier: restricted, password }); assert.equal(signedIn.status, 200);
      const denied = await request(app!.getHttpServer()).get('/api/v1/admin/accounts').set('Authorization', 'Bearer ' + signedIn.body.data.accessToken).query({ advancedFilter: JSON.stringify({ kind: 'group', logic: 'OR', not: true, children: [cond('username', 'eq', 'x')] }) });
      assert.equal(denied.status, 403);
    });
    await suite.test('SQL scalar boundaries preserve big integers, day boundaries and code sequences', async () => {
      for (const [field, operator, expectedValue, actualValue, cast] of [
        ['totalAmount', 'gt', '9007199254740992', '9007199254740993', 'numeric'],
        ['invoiceCode', 'gt', 'HD99', 'HD100', 'text'],
        ['issuedAt', 'eq', '2026-10-29', '2026-10-28T17:00:00Z', 'timestamptz'],
      ]) {
        const args: unknown[] = [actualValue];
        const expression = await compileAdvancedFilter('invoices', JSON.stringify(cond(field, operator, expectedValue)), args);
        const column = field.replace(/[A-Z]/g, letter => '_' + letter.toLowerCase());
        const result = await db.one(`SELECT ${expression} AS matched FROM (SELECT $1::${cast} AS ${column}) AS input`, args);
        assert.equal(result.matched, true, field);
      }
    });
    await suite.test('shared API client sends a real advanced filter request successfully', async () => {
      const address = app!.getHttpServer().address() as { port: number };
      const client = new HaloraApiClient({ baseUrl: `http://127.0.0.1:${address.port}/api/v1`, getAccessToken: () => token });
      const response = await client.categories.listAdmin({ advancedFilter: cond('name', 'contains', marker), limit: 1 });
      assert.equal(response.meta.total, 105); assert.equal(response.data.length, 1);
    });

    await suite.test('browser: builder, all lists, invoice main-sub and product memory requests', { skip: process.env.HALORA_BROWSER_TEST !== 'true', timeout: 120000 }, async () => {
      const address = app!.getHttpServer().address() as { port: number }, origin = 'http://127.0.0.1:5186';
      settings.origins.push(origin);
      const vite = resolve(dirname(require.resolve('vite/package.json', { paths: [resolve(root, 'apps/admin')] })), 'bin/vite.js');
      const server = spawn(process.execPath, [vite, '--host', '127.0.0.1', '--port', '5186', '--strictPort'], { cwd: resolve(root, 'apps/admin'), env: { ...process.env, API_PROXY_TARGET: `http://127.0.0.1:${address.port}` }, stdio: 'ignore', windowsHide: true });
      let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
      try {
        for (let i = 0; i < 150; i++) { try { if ((await fetch(origin)).ok) break; } catch { /* starting Vite */ } await new Promise(done => setTimeout(done, 100)); }
        browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'chrome' } : {}) });
        const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }); page.setDefaultTimeout(15000);
        const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
        await page.goto(origin + '/login'); await page.getByLabel('Tên đăng nhập hoặc Email').fill(username); await page.getByLabel('Mật khẩu', { exact: true }).fill(password); await page.getByRole('button', { name: 'Đăng nhập hệ thống' }).click(); await page.getByRole('heading', { name: 'Tổng quan hệ thống' }).waitFor();
        for (const path of ['/accounts', '/customers', '/employees', '/categories', '/brands', '/suppliers', '/orders', '/invoices', '/goods-receipts', '/inventory-adjustments', '/promotions', '/banners', '/roles', '/inventory']) {
          console.log(`Browser list: ${path}`);
          await page.locator(`a[href="${path}"]`).first().click();
          const panel = page.getByRole('region', { name: 'Tìm kiếm nâng cao', exact: true }).first();
          // <section aria-label> is exposed as region in the accessibility tree.
          await panel.getByRole('button', { name: 'Tìm kiếm nâng cao', exact: true }).click();
          await panel.getByRole('button', { name: 'Thêm điều kiện', exact: true }).click();
          await panel.getByRole('button', { name: 'Áp dụng', exact: true }).click();
          await panel.getByRole('alert').filter({ hasText: /Nhập giá trị|Chọn giá trị/ }).first().waitFor();
          await panel.getByLabel('Giá trị điều kiện 1', { exact: true }).fill('KHONGTIMTHAY' + marker);
          const applied = page.waitForResponse(response => response.url().includes('/admin/') && response.url().includes('advancedFilter'));
          await panel.getByRole('button', { name: 'Áp dụng', exact: true }).click(); assert.equal((await applied).status(), 200, path);
          await panel.getByRole('button', { name: 'Xóa điều kiện nâng cao', exact: true }).click();
        }
        await page.getByRole('tab', { name: /Lịch sử biến động nhập\/xuất/ }).click();
        const movementsPanel = page.getByRole('region', { name: 'Tìm kiếm nâng cao', exact: true });
        await movementsPanel.getByRole('button', { name: 'Tìm kiếm nâng cao', exact: true }).click();
        await movementsPanel.getByRole('button', { name: 'Thêm điều kiện', exact: true }).click();
        await movementsPanel.getByLabel('Giá trị điều kiện 1', { exact: true }).fill('SKU999999999');
        const movementApplied = page.waitForResponse(response => response.url().includes('/inventory/movements?') && response.url().includes('advancedFilter'));
        await movementsPanel.getByRole('button', { name: 'Áp dụng', exact: true }).click(); assert.equal((await movementApplied).status(), 200);
        await page.locator('a[href="/categories"]').first().click();
        const panel = page.getByRole('region', { name: 'Tìm kiếm nâng cao', exact: true });
        await panel.getByRole('button', { name: 'Tìm kiếm nâng cao', exact: true }).click(); await panel.getByRole('button', { name: 'Thêm điều kiện', exact: true }).click();
        await panel.getByLabel('Giá trị điều kiện 1', { exact: true }).fill('LSP999999999');
        const pending = page.waitForResponse(response => response.url().includes('/admin/categories?') && response.url().includes('advancedFilter'));
        await panel.getByRole('button', { name: 'Áp dụng', exact: true }).click(); assert.equal((await pending).status(), 200);
        await page.getByText('Không tìm thấy loại sản phẩm nào phù hợp', { exact: true }).waitFor();
        await panel.getByRole('button', { name: 'Thêm nhóm', exact: true }).click();
        await panel.getByRole('combobox', { name: 'Kết hợp nhóm 2', exact: true }).press('ArrowDown');
        await page.locator('.ant-select-dropdown:visible').getByText('Ít nhất một điều kiện (OR)', { exact: true }).click();
        await panel.getByLabel('Giá trị điều kiện 2.1', { exact: true }).fill('LSP999999999');
        await panel.getByRole('checkbox', { name: 'NOT', exact: true }).nth(0).check();
        await panel.getByRole('checkbox', { name: 'NOT', exact: true }).nth(1).check();
        const grouped = page.waitForResponse(response => response.url().includes('/admin/categories?') && response.url().includes('advancedFilter'));
        await panel.getByRole('button', { name: 'Áp dụng', exact: true }).click();
        const groupedResponse = await grouped; assert.equal(groupedResponse.status(), 200);
        const sent = JSON.parse(new URL(groupedResponse.url()).searchParams.get('advancedFilter')!);
        assert.equal(sent.children[1].logic, 'OR'); assert.equal(sent.children[0].not, true); assert.equal(sent.children[1].children[0].not, true);
        assert.ok((await groupedResponse.json()).meta.total >= 105);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: resolve(root, '.local/advanced-search-desktop.png') });
        await page.setViewportSize({ width: 900, height: 900 });
        assert.equal(await panel.evaluate(element => element.scrollWidth <= element.clientWidth), true);
        await page.screenshot({ path: resolve(root, '.local/advanced-search-narrow.png') });
        await page.locator('.ant-layout-header button').filter({ has: page.locator('.anticon-menu-fold') }).click();
        await page.setViewportSize({ width: 390, height: 844 });
        assert.equal(await panel.evaluate(element => element.scrollWidth <= element.clientWidth), true, 'Advanced filter panel overflows at 390px with collapsed sidebar');
        await page.screenshot({ path: resolve(root, '.local/advanced-search-phone.png') });
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.locator('.ant-layout-header button').filter({ has: page.locator('.anticon-menu-unfold') }).click();
        await page.locator('a[href="/products"]').first().click(); await page.locator('.ant-table-tbody tr[data-row-key]').first().waitFor();
        const requests: string[] = []; page.on('request', req => { if (/\/admin\/(products|brands|categories)\?/.test(req.url())) requests.push(req.url()); });
        const productsPanel = page.getByRole('region', { name: 'Tìm kiếm nâng cao', exact: true });
        await productsPanel.getByRole('button', { name: 'Tìm kiếm nâng cao', exact: true }).click(); await productsPanel.getByRole('button', { name: 'Thêm điều kiện', exact: true }).click(); await productsPanel.getByLabel('Giá trị điều kiện 1', { exact: true }).fill('SP999999999'); await productsPanel.getByRole('button', { name: 'Áp dụng', exact: true }).click();
        await page.getByText('Không tìm thấy sản phẩm nào', { exact: true }).waitFor(); assert.equal(requests.length, 0);
        await page.locator('a[href="/invoices"]').first().click();
        const rows = page.locator('.invoice-list-panel tr[data-row-key]');
        await rows.first().waitFor(); await rows.first().click(); await page.locator('.invoice-detail-panel .invoice-receipt').waitFor(); assert.equal(await page.locator('.invoice-selected-row').count(), 1);
        await rows.nth(1).click(); await page.locator('.invoice-detail-panel .invoice-receipt .ant-tag').getByText('Đã ghi nhận', { exact: true }).waitFor();
        await page.screenshot({ path: resolve(root, '.local/advanced-search-invoices.png') });
        assert.deepEqual(errors, []);
      } finally { await browser?.close(); if (server.exitCode === null) { const stopped = once(server, 'exit'); server.kill(); await stopped; } }
    });
  } finally {
    await app?.close();
    await maintenance.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()', [databaseName]);
    await maintenance.query(`DROP DATABASE IF EXISTS "${databaseName}"`); await maintenance.end();
  }
});
