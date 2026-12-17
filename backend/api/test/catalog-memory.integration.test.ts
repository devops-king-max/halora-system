import { config } from 'dotenv';
import { randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { dirname, resolve } from 'node:path';
import { Client } from 'pg';
import request from 'supertest';
import { chromium, type Page } from 'playwright';
import type { INestApplication } from '@nestjs/common';
import { root, settings } from '../src/core/config';
import { createApp } from '../src/app/app';
import { Database, type Row } from '../src/core/db';

config({ path: resolve(root, '.env.test.local'), quiet: true });
const configured = process.env.TEST_DATABASE_URL;
(configured ? describe : describe.skip)('Product memory catalog on a disposable PostgreSQL database', () => {
  const databaseName = `halora_test_${randomUUID().replaceAll('-', '')}`;
  const username = `memory_${randomUUID().slice(0, 8)}`, password = randomUUID() + 'Aa1!';
  let app: INestApplication, maintenance: Client, db: Database, token: string;
  let category: Row, brand: Row, target: Row, active: Row, inactive: Row;
  const call = (path: string) => request(app.getHttpServer()).get('/api/v1' + path).set('Authorization', 'Bearer ' + token);
  beforeAll(async () => {
    const url = new URL(configured!); url.pathname = '/postgres';
    maintenance = new Client({ connectionString: url.toString() }); await maintenance.connect();
    await maintenance.query(`CREATE DATABASE "${databaseName}"`);
    url.pathname = '/' + databaseName;
    process.env.DATABASE_URL = url.toString(); process.env.VALIDATE_RESPONSES = 'true';
    const env = { ...process.env, BOOTSTRAP_ADMIN_USERNAME: username, BOOTSTRAP_ADMIN_PASSWORD: password,
      BOOTSTRAP_ADMIN_EMAIL: username + '@example.test', BOOTSTRAP_ADMIN_FULL_NAME: 'Người kiểm chứng tìm kiếm', BOOTSTRAP_ADMIN_PHONE: '0900000000' };
    for (const file of ['migrate.ts', 'bootstrap.ts']) execFileSync(process.execPath,
      [require.resolve('tsx/cli'), resolve(root, 'backend/api/scripts', file)], { env, stdio: 'pipe' });
    app = await createApp(); await app.listen(0, '127.0.0.1'); db = app.get(Database);
    const login = await request(app.getHttpServer()).post('/api/v1/auth/staff/login').send({ identifier: username, password });
    expect(login.status).toBe(200); token = login.body.data.accessToken;
    category = await db.insert('categories', { name: 'Loại kiểm chứng bộ nhớ' });
    brand = await db.insert('brands', { name: 'Thương hiệu Đỏ' });
    // All business records are confined to this random database, removed in afterAll.
    target = await db.insert('products', { name: 'Đỏ dưỡng ẩm % _', slug: randomUUID(), categoryId: category.id, brandId: brand.id });
    for (const status of ['ACTIVE', 'INACTIVE']) {
      const created = await request(app.getHttpServer()).post(`/api/v1/admin/products/${target.id}/variants`)
        .set('Authorization', 'Bearer ' + token).send({name: status === 'ACTIVE' ? 'Quy cách đang bán' : 'Quy cách ngừng bán',
          salePrice: status === 'ACTIVE' ? '900000' : '100000', status, color: null, volumeMl: null, weightGrams: null,
          referenceCostPrice: null, lowStockThreshold: 0});
      expect(created.status).toBe(201);
      if (status === 'ACTIVE') active = created.body.data; else inactive = created.body.data;
    }
    const adjustment = await request(app.getHttpServer()).post('/api/v1/admin/inventory-adjustments')
      .set('Authorization', 'Bearer ' + token).send({reason: 'Kiểm chứng tổng tồn danh sách', items: [{variantId: active.id, quantityDelta: 7}]});
    expect(adjustment.status).toBe(201);
    const posted = await request(app.getHttpServer()).post(`/api/v1/admin/inventory-adjustments/${adjustment.body.data.id}/post`)
      .set('Authorization', 'Bearer ' + token).set('Idempotency-Key', randomUUID()).send({version: adjustment.body.data.version});
    expect(posted.status).toBe(200);
    // Put the target outside the initial 100-product page, without altering source data.
    await db.query(`INSERT INTO products(name,slug,category_id,brand_id,created_at)
      SELECT 'Hàng kiểm chứng '||n,$1||'-'||n,$2,$3,now()+interval '1 minute'
      FROM generate_series(1,105) n`, [randomUUID(), category.id, brand.id]);
  }, 120000);
  afterAll(async () => {
    if (app) await app.close();
    if (maintenance) {
      await maintenance.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()', [databaseName]);
      await maintenance.query(`DROP DATABASE IF EXISTS "${databaseName}"`); await maintenance.end();
    }
  });

  it('returns list-only SKU projections and all-variant aggregates without leaking internal data publicly', async () => {
    const admin = await call(`/admin/products?search=${target.code}`);
    expect(admin.status).toBe(200);
    expect(admin.body.data[0]).toMatchObject({ searchSkus: expect.arrayContaining([active.sku, inactive.sku]),
      variantSummary: { variantCount: 2, stockQuantity: '7', minPrice: '100000', maxPrice: '900000' } });
    const publicList = await call(`/products?search=${inactive.sku}`);
    expect(publicList.status).toBe(200);
    expect(publicList.body.data.find((p: Row) => p.id === target.id).searchSkus).toContain(inactive.sku);
    expect(JSON.stringify(publicList.body)).not.toMatch(/variantSummary|referenceCostPrice|stockQuantity/);
    const first = await call('/products?limit=100&sortBy=createdAt&sortOrder=desc');
    expect(first.body.meta.total).toBeGreaterThan(100);
    expect(first.body.data.some((p: Row) => p.id === target.id)).toBe(false);
  });

  async function waitReady(origin: string) {
    for (let i = 0; i < 150; i++) {
      try { if ((await fetch(origin)).ok) return; } catch { /* wait for dev server */ }
      await new Promise(done => setTimeout(done, 200));
    }
    throw new Error('Dev server did not start');
  }
  async function withWeb(kind: 'admin' | 'storefront', port: number, action: (page: Page, requests: string[]) => Promise<void>) {
    const origin = `http://127.0.0.1:${port}`, address = app.getHttpServer().address() as { port: number };
    settings.origins.push(origin);
    const vite = resolve(dirname(require.resolve('vite/package.json', { paths: [resolve(root, 'apps', kind)] })), 'bin/vite.js');
    const server = spawn(process.execPath, [vite, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
      cwd: resolve(root, 'apps', kind), env: { ...process.env, VITE_API_BASE_URL: origin + '/api/v1', API_PROXY_TARGET: `http://127.0.0.1:${address.port}` },
      stdio: 'ignore', windowsHide: true,
    });
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    try {
      await waitReady(origin);
      browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? {executablePath: process.env.BROWSER_EXECUTABLE} : process.platform === 'win32' ? {channel: 'chrome'} : {}) });
      const page = await browser.newPage(); page.setDefaultTimeout(15000);
      const requests: string[] = [];
      page.on('request', r => { if (/\/api\/v1\/(?:admin\/)?(?:products|brands|categories)(?:[/?]|$)/.test(r.url())) requests.push(r.url()); });
      if (kind === 'admin') {
        await page.goto(origin + '/login');
        await page.getByLabel('Tên đăng nhập hoặc Email').fill(username);
        await page.getByLabel('Mật khẩu', {exact: true}).fill(password);
        await page.getByRole('button', {name: 'Đăng nhập hệ thống'}).click();
        await page.getByRole('heading', {name: 'Tổng quan hệ thống'}).waitFor();
        await page.locator('a[href="/products"]').first().click();
      } else await page.goto(origin + '/products');
      try {
        await action(page, requests);
        await page.screenshot({path: resolve(root, `.local/catalog-${kind}.png`), fullPage: true});
      } catch (error) {
        await page.screenshot({path: resolve(root, `.local/catalog-${kind}-failure.png`), fullPage: true});
        throw error;
      }
    } finally {
      await browser?.close();
      if (server.exitCode === null) { const stopped = once(server, 'exit'); server.kill(); await stopped; }
    }
  }
  (process.env.HALORA_BROWSER_TEST === 'true' ? it : it.skip)('filters admin products across all pages without new list or variant requests', async () => {
    await withWeb('admin', 5181, async (page, requests) => {
      const search = page.getByPlaceholder('Tìm theo tên, mã sản phẩm...');
      await page.getByRole('row').filter({hasText: 'Hàng kiểm chứng'}).first().waitFor();
      const before = requests.length;
      for (const word of ['do duong', String(inactive.sku), String(target.code), 'Thương hiệu Đỏ', '%', '_']) {
        await search.fill(word);
        await page.getByRole('row').filter({hasText: String(target.name)}).waitFor();
      }
      await search.fill('khongton_tai_123'); await page.getByText('Không tìm thấy sản phẩm nào', {exact: true}).waitFor();
      await search.fill(''); await page.getByRole('row').filter({hasText: 'Hàng kiểm chứng'}).first().waitFor();
      await page.locator('.ant-pagination-next button').click();
      await page.waitForTimeout(250); expect(requests.length).toBe(before);
      await page.getByRole('button', {name: 'Làm mới', exact: true}).click();
      await page.waitForFunction(() => !document.querySelector('.anticon-reload.anticon-spin'));
      expect(requests.length).toBeGreaterThan(before);
      await page.context().setOffline(true);
      await page.getByRole('button', {name: 'Làm mới', exact: true}).click();
      await page.getByText('Chưa cập nhật được danh sách. Đang hiển thị dữ liệu đã tải.', {exact: true}).waitFor();
      await search.fill(String(inactive.sku));
      await page.getByRole('row').filter({hasText: String(target.name)}).waitFor();
      await page.context().setOffline(false);
    });
  }, 90000);
  (process.env.HALORA_BROWSER_TEST === 'true' ? it : it.skip)('reuses the storefront catalog for header suggestions, Enter, filters, sorting and paging', async () => {
    await withWeb('storefront', 5182, async (page, requests) => {
      await page.locator('.catalog-products .product-card').first().waitFor();
      const before = requests.length;
      const header = page.getByRole('searchbox', {name: 'Tìm kiếm sản phẩm', exact: true});
      for (const word of ['do duong', String(inactive.sku), 'Thương hiệu Đỏ', '%', '_']) {
        await header.fill(word.length === 1 ? word + ' ' : word);
        if (word.length > 1 && word !== 'Thương hiệu Đỏ') await page.locator('.search-dropdown').getByText(String(target.name), {exact: true}).waitFor();
      }
      await header.fill(String(inactive.sku)); await header.press('Enter');
      await page.locator('.catalog-products').getByText(String(target.name), {exact: true}).waitFor();
      const search = page.getByPlaceholder('Tên hoặc mã sản phẩm');
      await search.fill('khongton_tai_123'); await search.press('Enter');
      await page.getByText('Không tìm thấy sản phẩm phù hợp. Hãy thử bỏ bớt bộ lọc hoặc đổi từ khóa.', {exact: true}).waitFor();
      await search.fill(''); await search.press('Enter');
      await page.getByRole('button', {name: /^Tìm kiếm nâng cao/}).click();
      const filters = page.getByRole('dialog', {name: 'Tìm kiếm nâng cao', exact: true});
      await filters.getByRole('checkbox', {name: String(category.name), exact: true}).check();
      await filters.getByRole('checkbox', {name: String(brand.name), exact: true}).check();
      await filters.getByRole('button', {name: 'Áp dụng', exact: true}).click();
      await filters.waitFor({state: 'hidden'});
      await page.getByLabel('Sắp xếp sản phẩm', {exact: true}).selectOption('priceFrom:asc');
      await page.getByRole('button', {name: 'Trang sau', exact: true}).click();
      await page.waitForTimeout(250); expect(requests.length).toBe(before);
      await page.getByRole('button', {name: 'Làm mới', exact: true}).click();
      await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Làm mới' && !b.disabled));
      expect(requests.length).toBeGreaterThan(before);
      await page.context().setOffline(true);
      await page.getByRole('button', {name: 'Làm mới', exact: true}).click();
      await page.getByText('Chưa cập nhật được danh sách. Đang hiển thị dữ liệu đã tải.', {exact: true}).first().waitFor();
      await search.fill(String(inactive.sku)); await search.press('Enter');
      await page.locator('.catalog-products').getByText(String(target.name), {exact: true}).waitFor();
      await page.context().setOffline(false);
    });
  }, 90000);
  (process.env.HALORA_MOBILE_BROWSER_TEST === 'true' ? it : it.skip)('reuses the app Home catalog when typing, submitting and paging', async () => {
    const origin = 'http://localhost:5183', address = app.getHttpServer().address() as { port: number };
    settings.origins.push(origin);
    const server = spawn(process.execPath, [resolve(root, 'halora-mobile/node_modules/expo/bin/cli'), 'start', '--host', 'localhost', '--port', '5183'], {
      cwd: resolve(root, 'halora-mobile'), stdio: 'ignore', windowsHide: true,
      env: { ...process.env, CI: '1', EXPO_OFFLINE: '1', EXPO_NO_TELEMETRY: '1', EXPO_PUBLIC_API_URL: `http://127.0.0.1:${address.port}/api/v1` },
    });
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    try {
      await waitReady(origin + '/status');
      browser = await chromium.launch({headless: true, ...(process.platform === 'win32' ? {channel: 'chrome'} : {})});
      const page = await browser.newPage({ viewport: {width: 390, height: 844} }); page.setDefaultTimeout(60000);
      const requests: string[] = [];
      page.on('request', r => { if (/\/api\/v1\/(?:products|brands|categories)(?:[/?]|$)/.test(r.url())) requests.push(r.url()); });
      await page.goto(origin, {timeout: 120000});
      await page.getByText(/^Hàng kiểm chứng/).first().waitFor();
      const before = requests.length;
      const search = page.getByLabel('Tìm sản phẩm', {exact: true});
      for (const word of ['do duong', String(inactive.sku), String(target.code), '%', '_']) {
        await search.fill(word); await search.press('Enter');
        await page.getByText(String(target.name), {exact: true}).waitFor();
      }
      await search.fill('khongton_tai_123'); await search.press('Enter');
      await page.getByText('Chưa tìm thấy sản phẩm', {exact: true}).waitFor();
      await page.getByRole('button', {name: 'Xóa từ khóa tìm kiếm', exact: true}).click();
      await page.getByRole('button', {name: 'Trang sau', exact: true}).click();
      await page.waitForTimeout(250); expect(requests.length).toBe(before);
      await page.getByRole('button', {name: 'Làm mới danh sách sản phẩm', exact: true}).click();
      await page.waitForFunction(() => [...document.querySelectorAll('[role="button"]')].some(b => b.textContent === 'Làm mới'));
      expect(requests.length).toBeGreaterThan(before);
      await page.screenshot({path: resolve(root, '.local/catalog-mobile-web.png'), fullPage: true});
      await page.context().setOffline(true);
      await page.getByRole('button', {name: 'Làm mới danh sách sản phẩm', exact: true}).click();
      await page.getByText('Chưa cập nhật được danh sách. Đang hiển thị dữ liệu đã tải.', {exact: true}).waitFor();
      await search.fill(String(inactive.sku)); await search.press('Enter');
      await page.getByText(String(target.name), {exact: true}).waitFor();
      await page.context().setOffline(false);
    } finally {
      await browser?.close();
      if (server.exitCode === null) { const stopped = once(server, 'exit'); server.kill(); await stopped; }
    }
  }, 240000);
});
