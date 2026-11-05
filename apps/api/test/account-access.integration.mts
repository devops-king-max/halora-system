import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { Client } from 'pg';
import request from 'supertest';
import { chromium } from 'playwright';
import { HaloraApiClient, type AccountAccess, type AccountAccessInput } from '@halora/api-client';
import { createApp } from '../src/app.ts';
import { Database, type Row } from '../src/core/db.ts';
import { root, settings } from '../src/core/config.ts';
import { installSchema } from '../scripts/schema-install.ts';
import { previousAccessSchema, upgradeAccountAccess } from '../scripts/upgrade-account-access.ts';

const require = createRequire(import.meta.url);
const configured = process.env.TEST_DATABASE_URL;

test('account access, additive conversion and admin interface', { skip:!configured, timeout:480000 }, async suite => {
  const name = 'halora_test_' + randomUUID().replaceAll('-','');
  const username = 'access_' + randomUUID().slice(0,8), password = randomUUID() + 'Aa1!';
  const url = new URL(configured!); url.pathname = '/postgres';
  const maintenance = new Client({connectionString:url.toString()}); await maintenance.connect();
  let app:Awaited<ReturnType<typeof createApp>> | undefined;
  try {
    await maintenance.query(`CREATE DATABASE "${name}"`);
    url.pathname = '/' + name; process.env.DATABASE_URL = url.toString(); process.env.VALIDATE_RESPONSES = 'true';
    const source = readFileSync(resolve(root,'database/schema.sql'),'utf8');
    const migration = new Client({connectionString:url.toString()}); await migration.connect();
    try {
      await suite.test('upgrade preserves every existing table and counter, rejects foreign baseline and runs once', async () => {
        await installSchema(migration,previousAccessSchema(source));
        const tables = (await migration.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'pgmigrations' ORDER BY tablename")).rows;
        const fingerprints = async () => {
          const hashes:string[] = [];
          for (const {tablename} of tables) hashes.push((await migration.query(`SELECT md5(COALESCE(string_agg(row_to_json(t)::text,',' ORDER BY row_to_json(t)::text),'')) AS hash FROM public."${tablename}" t`)).rows[0].hash);
          return hashes;
        };
        const before = await fingerprints();
        await assert.rejects(upgradeAccountAccess(migration,source,'0'.repeat(64)),/baseline differs/);
        assert.equal((await migration.query("SELECT to_regclass('public.account_permission_overrides') AS present")).rows[0].present,null);
        assert.equal(await upgradeAccountAccess(migration,source),true);
        assert.deepEqual(await fingerprints(),before);
        assert.equal(await upgradeAccountAccess(migration,source),false);
        assert.equal(await installSchema(migration,source),false);
      });
      // Only the random test database is changed; imported snapshot accounts cannot participate in last-admin tests.
      await migration.query("UPDATE accounts SET status='INACTIVE'");
    } finally { await migration.end(); }
    execFileSync(process.execPath,[require.resolve('tsx/cli'),resolve(root,'apps/api/scripts/bootstrap.ts')],{
      env:{...process.env,BOOTSTRAP_ADMIN_USERNAME:username,BOOTSTRAP_ADMIN_PASSWORD:password,BOOTSTRAP_ADMIN_EMAIL:username+'@example.test',BOOTSTRAP_ADMIN_FULL_NAME:'Quản trị kiểm chứng quyền',BOOTSTRAP_ADMIN_PHONE:'0900000000'},stdio:'pipe',windowsHide:true });
    app = await createApp(); await app.listen(0,'127.0.0.1');
    const db = app.get(Database), http = app.getHttpServer(), port = http.address().port;
    let adminToken = '';
    const call = (method:string,path:string,body?:unknown,token=adminToken) => {
      const action = request(http)[method.toLowerCase() as 'get']('/api/v1'+path).set('Authorization','Bearer '+token);
      return body === undefined ? action : action.send(body);
    };
    const ok = async (method:string,path:string,body?:unknown,token=adminToken):Promise<any> => {
      const r = await call(method,path,body,token); assert.ok(r.status<400,`${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`); return r.body.data;
    };
    const login = async (identifier:string) => ok('POST','/auth/staff/login',{identifier,password},'');
    adminToken = (await login(username)).accessToken;
    const me = await ok('GET','/auth/me');
    const roles = await ok('GET','/admin/roles') as Row[], permissions = await ok('GET','/admin/permissions') as Row[];
    const role = (code:string) => String(roles.find(r=>r.code===code)!.id);
    const permission = (code:string) => String(permissions.find(p=>p.code===code)!.id);
    const create = (suffix:string,roleIds:string[]=[]) => ok('POST','/admin/accounts',{realm:'STAFF',fullName:'Nhân viên '+suffix,phone:'0900000011',username:username+'_'+suffix,email:username+'_'+suffix+'@example.test',password,roleIds});
    const target = await create('sales');
    const get = (id=target.id):Promise<AccountAccess> => ok('GET',`/admin/accounts/${id}/access`);
    const put = (input:AccountAccessInput,id=target.id):Promise<AccountAccess> => ok('PUT',`/admin/accounts/${id}/access`,input);
    const input = (data:AccountAccess,patch:Partial<AccountAccessInput>={}):AccountAccessInput => ({roleIds:data.account.roleIds,permissionOverrides:data.permissionOverrides,version:data.version,...patch});
    let saved:AccountAccess;
    await suite.test('client round trip, union of roles, explicit grant and deny enforce real endpoints', async () => {
      const client = new HaloraApiClient({baseUrl:`http://127.0.0.1:${port}/api/v1`,realm:'STAFF'}); client.setAccessToken(adminToken);
      const baseline = await client.accounts.getAccess(target.id); assert.equal(baseline.employee.accountId,target.id);
      saved = await client.accounts.updateAccess(target.id,input(baseline,{roleIds:[role('SALES'),role('WAREHOUSE')],permissionOverrides:[{permissionId:permission('orders.read'),effect:'DENY'},{permissionId:permission('reports.read'),effect:'ALLOW'}]}));
      assert.ok(saved.effectivePermissionIds.includes(permission('reports.read'))); assert.ok(!saved.effectivePermissionIds.includes(permission('orders.read')));
      const logged = await login(target.username), token = logged.accessToken;
      assert.equal((await call('GET','/admin/orders',undefined,token)).status,403);
      assert.equal((await call('GET','/admin/reports/summary',undefined,token)).status,200);
      assert.ok(logged.principal.permissions.includes('reports.read')); assert.ok(!logged.principal.permissions.includes('orders.read'));
      const filtered = await call('GET',`/admin/accounts?realm=STAFF&roleId=${role('WAREHOUSE')}&limit=1&search=${target.username}`);
      assert.equal(filtered.body.meta.total,1); assert.equal(filtered.body.data[0].id,target.id);
      assert.equal((await call('PUT',`/admin/accounts/${target.id}/access`,input(saved),token)).status,403);
      assert.equal((await call('GET',`/admin/accounts/${target.id}/access`,undefined,token)).status,403);
    });
    await suite.test('no-op keeps version, audit and refresh session; legacy writes preserve overrides and revoke sessions on change', async () => {
      const logged = await call('POST','/auth/staff/login',{identifier:target.username,password},'');
      const token = logged.body.data.accessToken, cookie = logged.headers['set-cookie'][0].split(';')[0];
      const previous = await get();
      const audits = await db.query('SELECT id FROM audit_logs WHERE entity_id=$1',[target.id]);
      const unchanged = await put(input(previous,{permissionOverrides:previous.permissionOverrides.map(item=>({effect:item.effect,permissionId:item.permissionId}))}));
      assert.equal(unchanged.version,previous.version); assert.equal(unchanged.employee.version,previous.employee.version);
      assert.deepEqual(await db.query('SELECT id FROM audit_logs WHERE entity_id=$1',[target.id]),audits);
      assert.equal((await call('GET','/auth/me',undefined,token)).status,200);
      const refreshed = await request(http).post('/api/v1/auth/staff/refresh').set('Cookie',cookie).send({}); assert.equal(refreshed.status,200);
      const updated = await ok('PUT',`/admin/accounts/${target.id}/roles`,{roleIds:[role('SALES')],version:unchanged.version});
      assert.equal((await call('GET','/auth/me',undefined,refreshed.body.data.accessToken)).status,401);
      saved = await get(); assert.deepEqual(saved.permissionOverrides,previous.permissionOverrides); assert.equal(saved.version,previous.version+1);
      const legacy = await ok('PUT',`/admin/employees/${saved.employee.id}/roles`,{roleIds:[role('SALES')],version:saved.employee.version});
      assert.equal(legacy.version,saved.employee.version);
      assert.equal(updated.version,saved.version);
    });
    await suite.test('invalid data rolls back, CUSTOMER is isolated, stale versions and protected privileges are rejected', async () => {
      const baseline = await get();
      for (const patch of [
        {roleIds:[randomUUID()]},{roleIds:[role('CUSTOMER')]},
        {permissionOverrides:[{permissionId:randomUUID(),effect:'ALLOW'}]},
        {permissionOverrides:[{permissionId:permission('orders.read'),effect:'ALLOW'},{permissionId:permission('orders.read'),effect:'DENY'}]},
        ...['employees.assignRoles','employees.createAccount','accounts.update'].map(code=>({permissionOverrides:[{permissionId:permission(code),effect:'ALLOW'}]})),
        {permissionOverrides:[{permissionId:permission('orders.read'),effect:'INHERIT'}]},
      ]) assert.equal((await call('PUT',`/admin/accounts/${target.id}/access`,{...input(baseline),...patch})).status,400);
      assert.equal((await call('PUT',`/admin/accounts/${target.id}/access`,input(baseline,{version:baseline.version-1}))).status,409);
      assert.deepEqual(await get(),baseline);
      const customer = await ok('POST','/admin/accounts',{realm:'CUSTOMER',fullName:'Khách kiểm chứng',phone:'0900000012',username:username+'_customer',email:username+'_customer@example.test',password});
      assert.equal((await call('GET',`/admin/accounts/${customer.id}/access`)).status,403);
      assert.equal((await call('PUT',`/admin/accounts/${customer.id}/access`,{roleIds:[],permissionOverrides:[],version:customer.version})).status,403);
      await assert.rejects(db.query('INSERT INTO account_permission_overrides(account_id,permission_id,effect) VALUES($1,$2,$3)',[customer.id,permission('orders.read'),'ALLOW']));
    });
    await suite.test('ADMIN promotion clears overrides, receives all rights; removing roles can retain explicit grants', async () => {
      const admin = await put(input(await get(),{roleIds:[role('ADMIN')]}));
      assert.deepEqual(admin.permissionOverrides,[]); assert.equal(admin.effectivePermissionIds.length,permissions.length);
      saved = await put(input(admin,{roleIds:[],permissionOverrides:[{permissionId:permission('reports.read'),effect:'ALLOW'}]}));
      assert.deepEqual(saved.effectivePermissionIds,[permission('reports.read')]);
      const inherited = await put(input(saved,{roleIds:[role('SALES')],permissionOverrides:[]}));
      assert.ok(inherited.effectivePermissionIds.includes(permission('orders.read')));
    });

    await suite.test('browser drafts, conflict review, responsive layout, provisioning links and self change', {skip:process.env.HALORA_BROWSER_TEST!=='true',timeout:240000}, async () => {
      const origin = 'http://127.0.0.1:5191'; settings.origins.push(origin);
      const vite = resolve(dirname(require.resolve('vite/package.json',{paths:[resolve(root,'apps/admin')]})),'bin/vite.js');
      const server = spawn(process.execPath,[vite,'--host','127.0.0.1','--port','5191','--strictPort'],{cwd:resolve(root,'apps/admin'),env:{...process.env,VITE_API_BASE_URL:'/api/v1',API_PROXY_TARGET:`http://127.0.0.1:${port}`},stdio:'ignore',windowsHide:true});
      let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
      try {
        for(let i=0;i<150;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(done=>setTimeout(done,150));}
        browser = await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
        const page = await browser.newPage({viewport:{width:1600,height:1000}}); page.setDefaultTimeout(15000);
        const errors:string[]=[]; page.on('pageerror',error=>{errors.push(error.message);console.log('Browser error: '+error.message);});
        await page.goto(origin+'/login');
        await page.getByLabel('Tên đăng nhập hoặc Email').fill(username); await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
        await page.getByRole('button',{name:'Đăng nhập hệ thống'}).click(); await page.getByRole('heading',{name:'Tổng quan hệ thống'}).waitFor();
        await page.getByRole('link',{name:'Phân quyền',exact:true}).click();
        await page.getByLabel('Tìm tài khoản',{exact:true}).fill(target.username);
        const accountRow = page.getByRole('row').filter({has:page.getByRole('button',{name:target.code+' · '+target.username,exact:true})});
        // A user may select any cell, not just the account-name button.
        await accountRow.getByRole('cell').last().click();
        await page.waitForURL(url=>url.searchParams.get('accountId')===target.id,{timeout:5000});
        await page.getByRole('heading',{name:target.code+' · '+target.username,exact:true}).waitFor();
        await page.goBack();
        await page.getByText('Chọn một tài khoản để xem và chỉnh phân quyền',{exact:true}).waitFor();
        await accountRow.focus(); await accountRow.press('Enter');
        await page.getByRole('heading',{name:target.code+' · '+target.username,exact:true}).waitFor();
        assert.equal(await accountRow.getAttribute('aria-selected'),'true');
        const setPermission = async (label:string,mode:string) => { await page.locator('.access-permission-row').filter({has:page.getByRole('combobox',{name:label,exact:true})}).locator('.ant-select-selector').click(); await page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)').getByText(mode,{exact:true}).click(); };
        await setPermission('Xem · Báo cáo','Cho phép');
        assert.equal(await page.getByRole('button',{name:'Lưu phân quyền',exact:true}).isEnabled(),true);
        await page.getByRole('link',{name:'Nhân viên',exact:true}).click(); await page.getByRole('dialog',{name:'Thay đổi chưa được lưu'}).waitFor();
        await page.getByRole('button',{name:'Tiếp tục chỉnh',exact:true}).click();
        await put(input(await get(),{roleIds:[role('WAREHOUSE')]}));
        const conflictResponse = page.waitForResponse(r=>r.url().endsWith(`/admin/accounts/${target.id}/access`)&&r.request().method()==='PUT');
        await page.getByRole('button',{name:'Lưu phân quyền',exact:true}).click(); assert.equal((await conflictResponse).status(),409);
        await page.getByRole('button',{name:'Tải để đối chiếu',exact:true}).click(); await page.getByText('Đối chiếu cấu hình mới từ máy chủ',{exact:true}).waitFor();
        await page.getByRole('button',{name:'Giữ bản soạn trên phiên bản mới',exact:true}).click();
        const savedResponse = page.waitForResponse(r=>r.url().endsWith(`/admin/accounts/${target.id}/access`)&&r.request().method()==='PUT');
        await page.getByRole('button',{name:'Lưu phân quyền',exact:true}).click(); assert.equal((await savedResponse).status(),200);
        assert.ok((await get()).effectivePermissionIds.includes(permission('reports.read')));
        await setPermission('Xem · Đơn hàng','Chặn');
        await page.getByRole('button',{name:'Khôi phục kế thừa',exact:true}).click();
        assert.equal((await get()).permissionOverrides.length,1); // Restore remains a draft.
        await page.getByRole('button',{name:'Hủy thay đổi',exact:true}).click();
        await setPermission('Xem · Đơn hàng','Chặn');
        await page.context().setOffline(true);
        await page.getByRole('button',{name:'Lưu phân quyền',exact:true}).click();
        await page.getByText('Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng.',{exact:true}).waitFor();
        assert.equal(await page.locator('.access-permission-row').filter({has:page.getByRole('combobox',{name:'Xem · Đơn hàng',exact:true})}).getByText('Chặn',{exact:true}).count(),1);
        await page.context().setOffline(false);
        assert.equal((await get()).permissionOverrides.length,1);
        await page.getByRole('button',{name:'Hủy thay đổi',exact:true}).click();
        for(const width of [1600,1000,390]) {
          await page.setViewportSize({width,height:1000});
          if (width<768) await page.waitForFunction(()=>document.querySelector('.ant-layout-sider')!.getBoundingClientRect().width<2);
          await page.locator('.access-detail').evaluate(el=>{el.scrollTop=0;});
          await page.evaluate(()=>window.scrollTo(0,0));
          const layout = await page.locator('.access-page').evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth,overflow:[...el.querySelectorAll('*')].filter(item=>item.getBoundingClientRect().right>el.getBoundingClientRect().right+1).slice(0,5).map(item=>({tag:item.tagName,cls:item.className,width:item.getBoundingClientRect().width}))})); assert.ok(layout.scroll<=layout.width,JSON.stringify({viewport:width,...layout}));
          await page.screenshot({path:resolve(root,`.local/account-access-${width}.png`)});
        }
        await page.getByRole('button',{name:'Danh sách tài khoản',exact:true}).click();
        assert.equal(await page.getByLabel('Tìm tài khoản',{exact:true}).inputValue(),target.username);
        await accountRow.getByText(target.email,{exact:true}).click();
        await page.getByRole('heading',{name:target.code+' · '+target.username,exact:true}).waitFor();
        await page.getByRole('button',{name:'Danh sách tài khoản',exact:true}).click();
        await accountRow.focus(); await accountRow.press('Space');
        await page.getByRole('heading',{name:target.code+' · '+target.username,exact:true}).waitFor();
        await page.setViewportSize({width:1600,height:1000});
        const employee = await ok('POST','/admin/employees',{fullName:'Nhân viên cấp quyền mới',phone:'0900000019',email:username+'_new@example.test',status:'ACTIVE'});
        await page.goto(origin+`/employees/${employee.id}`);
        await page.getByRole('button',{name:'Cấp tài khoản đăng nhập',exact:true}).click();
        await page.getByLabel('Tên đăng nhập',{exact:true}).fill(username+'_new');
        await page.getByLabel('Mật khẩu khởi tạo',{exact:true}).fill(password);
        await page.getByRole('button',{name:'Tạo tài khoản',exact:true}).click();
        await page.waitForURL(/\/roles\?accountId=/); await page.getByRole('heading',{name:new RegExp(username+'_new')}).waitFor();
        // Independent web administrator demonstrates forced sign-in after editing own rights.
        const webAdmin = await create('webadmin',[role('ADMIN')]);
        await page.getByRole('link',{name:'Nhân viên',exact:true}).click();
        await page.context().clearCookies();
        await page.goto(origin+'/login');
        await page.getByLabel('Tên đăng nhập hoặc Email').fill(webAdmin.username); await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
        await page.getByRole('button',{name:'Đăng nhập hệ thống'}).click(); await page.getByRole('heading',{name:'Tổng quan hệ thống'}).waitFor();
        await page.goto(origin+`/roles?accountId=${webAdmin.id}`);
        await page.getByRole('checkbox',{name:'Quản trị viên',exact:true}).uncheck();
        await page.getByRole('checkbox',{name:'Bán hàng',exact:true}).check();
        await page.getByRole('button',{name:'Lưu phân quyền',exact:true}).click(); await page.waitForURL(origin+'/login');
        assert.deepEqual(errors,[]);
      } catch (error) {
        const failedPage = browser?.contexts()[0]?.pages()[0];
        if (failedPage) { await failedPage.screenshot({path:resolve(root,'.local/account-access-failure.png'),fullPage:true}); console.log((await failedPage.locator('body').innerText()).slice(0,1200)); }
        throw error;
      } finally {
        await browser?.close();
        if(server.exitCode===null){const stopped=once(server,'exit');server.kill();await stopped;}
      }
    });
    await suite.test('concurrent self-demotion leaves one active ADMIN and rollback preserves the survivor session', async () => {
      const second = await create('admin2',[role('ADMIN')]);
      const secondToken = (await login(second.username)).accessToken;
      const first = await get(me.accountId), other = await get(second.id);
      const outcomes = await Promise.all([
        call('PUT',`/admin/accounts/${me.accountId}/access`,input(first,{roleIds:[]}),adminToken),
        call('PUT',`/admin/accounts/${second.id}/access`,input(other,{roleIds:[]}),secondToken),
      ]);
      assert.deepEqual(outcomes.map(r=>r.status).sort(),[200,409]);
      const survivor = outcomes[0].status===409 ? {id:me.accountId,token:adminToken} : {id:second.id,token:secondToken};
      assert.equal((await call('GET','/auth/me',undefined,survivor.token)).status,200);
      const account = await ok('GET',`/admin/accounts/${survivor.id}`,undefined,survivor.token);
      assert.equal((await call('PATCH',`/admin/accounts/${survivor.id}`,{status:'LOCKED',version:account.version},survivor.token)).status,409);
      assert.equal((await call('GET','/auth/me',undefined,survivor.token)).status,200);
    });
  } finally {
    await app?.close();
    await maintenance.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1',[name]);
    await maintenance.query(`DROP DATABASE IF EXISTS "${name}"`); await maintenance.end();
  }
});
