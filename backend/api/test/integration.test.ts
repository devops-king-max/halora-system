import { config } from 'dotenv';
import { unlink } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { Client } from 'pg';
import { execFileSync, spawn } from 'node:child_process';
import { chromium, type Page } from 'playwright';
import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { root, settings } from '../src/core/config';
import { createApp } from '../src/app/app';
import { Database, Row } from '../src/core/db';
import { hashPassword } from '../src/modules/auth/auth.service';
import { StockService } from '../src/modules/inventory/stock.service';
import { Contract } from '../src/core/contract';
import { startSmtpCapture, smtpText } from './smtp-capture';

config({path:resolve(root,'.env.test.local'),quiet:true});
const configured=process.env.TEST_DATABASE_URL;
const suite=configured?describe:describe.skip;
suite('Real PostgreSQL API integration (isolated disposable database)',()=>{
  let app:INestApplication,db:Database,maintenance:Client;
  const name=`halora_test_${randomUUID().replaceAll('-','')}`;
  const password=randomUUID()+'Aa1!',username='integration_admin';
  let adminToken='',staffCookie='',customerToken='',secondToken='',customerId='',secondId='';
  let category:Row,brand:Row,product:Row,variant:Row,secondVariant:Row,address:Row,secondAddress:Row,supplier:Row;
  let order:Row,invoice:Row;
  const uploadedFiles:string[]=[];
  const categoryInput={name:`Loại ${name}`,description:null,status:'ACTIVE'};
  const brandInput={name:`Thương hiệu ${name}`,description:null,status:'ACTIVE'};
  const variantInput={sku:'SKU01',name:'Biến thể kiểm chứng',color:null,volumeMl:50,weightGrams:null,salePrice:'200000',referenceCostPrice:'100000',lowStockThreshold:0,status:'ACTIVE'};
  const endpoint=(method:string,path:string,body?:unknown,token=adminToken,key?:string)=>{
    const agent=request(app.getHttpServer());
    const req=method==='GET'?agent.get(`/api/v1${path}`):method==='POST'?agent.post(`/api/v1${path}`):method==='PATCH'?agent.patch(`/api/v1${path}`):method==='PUT'?agent.put(`/api/v1${path}`):agent.delete(`/api/v1${path}`);
    if(token)req.set('Authorization',`Bearer ${token}`);
    if(key)req.set('Idempotency-Key',key);
    return body===undefined?req:req.send(body as object);
  };
  const data=async(method:string,path:string,body?:unknown,token=adminToken,key?:string):Promise<Row>=>{
    const res=await endpoint(method,path,body,token,key);
    if(res.status>=400)throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body.data as Row;
  };
  const limitedStockProduct=async()=>{
    const item=await data('POST','/admin/products',{name:`Sản phẩm giới hạn mua ${randomUUID()}`,slug:`stock-limit-${randomUUID()}`,categoryId:category.id,brandId:brand.id,description:null,ingredients:null,benefits:null,isFeatured:false,status:'ACTIVE'});
    const config={name:'Quy cách giới hạn mua',color:null,volumeMl:null,weightGrams:null,salePrice:'1000',referenceCostPrice:null,lowStockThreshold:10,status:'ACTIVE'};
    const sku=await data('POST',`/admin/products/${item.id}/variants`,config);
    const document=await data('POST','/admin/inventory-adjustments',{reason:'Thiết lập tồn kiểm chứng ngưỡng cảnh báo',items:[{variantId:sku.id,quantityDelta:50}]});
    await data('POST',`/admin/inventory-adjustments/${document.id}/post`,{version:document.version},adminToken,randomUUID());
    return {product:item,variant:sku,config};
  };
  const withAdminPage=async(action:(page:Page)=>Promise<void>)=>{
    const address=app.getHttpServer().address() as {port:number};
    const origin='http://127.0.0.1:5175';settings.origins.push(origin);
    const vite=resolve(dirname(require.resolve('vite/package.json',{paths:[resolve(root,'frontend/admin')]})),'bin/vite.js');
    const server=spawn(process.execPath,[vite,'--host','127.0.0.1','--port','5175','--strictPort'],{cwd:resolve(root,'frontend/admin'),env:{...process.env,VITE_API_BASE_URL:'/api/v1',API_PROXY_TARGET:`http://127.0.0.1:${address.port}`},stdio:'ignore',windowsHide:true});
    let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
    try{
      for(let i=0;i<100;i++){try{if((await fetch(`${origin}/login`)).ok)break;}catch{}await new Promise(ok=>setTimeout(ok,100));}
      browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:process.platform==='win32'?{channel:'chrome'}:{})});
      const page=await browser.newPage();
      page.setDefaultTimeout(10000);
      await page.goto(`${origin}/login`);
      await page.getByLabel('Tên đăng nhập hoặc Email').fill(username);
      await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
      const loaded=page.waitForResponse(r=>r.url().includes('/admin/dashboard')&&r.status()===200);
      await page.getByRole('button',{name:'Đăng nhập hệ thống'}).click();await loaded;
      await page.getByRole('heading',{name:'Tổng quan hệ thống'}).waitFor();
      try{await action(page);}catch(error){await page.screenshot({path:resolve(root,'.local/admin-optional-failure.png'),fullPage:true});throw error;}
    }finally{
      if(browser)await browser.close();
      if(server.exitCode===null){const stopped=once(server,'exit');server.kill();await stopped;}
    }
  };
  const browserSave=async(page:Page,method:string,suffix:string,action:()=>Promise<unknown>,status=200):Promise<Row>=>{
    const pending=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith(suffix)&&r.request().method()===method);
    await action();const response=await pending;
    if(response.status()!==status)throw new Error(`${method} ${suffix}: ${response.status()} ${await response.text()}`);
    return (await response.json()).data as Row;
  };
  beforeAll(async()=>{
    const url=new URL(configured!);url.pathname='/postgres';
    maintenance=new Client({connectionString:url.toString()});await maintenance.connect();
    expect(/^halora_test_[a-f0-9]{32}$/.test(name)).toBe(true);
    await maintenance.query(`CREATE DATABASE "${name}"`);
    url.pathname=`/${name}`;process.env.DATABASE_URL=url.toString();process.env.VALIDATE_RESPONSES='true';
    execFileSync(process.execPath,[require.resolve('tsx/cli'),resolve(root,'backend/api/scripts/migrate.ts')],{env:{...process.env,DATABASE_URL:url.toString()},stdio:'pipe'});
    execFileSync(process.execPath,[require.resolve('tsx/cli'),resolve(root,'backend/api/scripts/bootstrap.ts')],{env:{...process.env,BOOTSTRAP_ADMIN_USERNAME:username,BOOTSTRAP_ADMIN_EMAIL:`admin-${name}@example.test`,BOOTSTRAP_ADMIN_PASSWORD:password,BOOTSTRAP_ADMIN_FULL_NAME:'Nhân sự kiểm chứng',BOOTSTRAP_ADMIN_PHONE:'0900000000'},stdio:'pipe'});
    app=await createApp();await app.listen(0,'127.0.0.1');db=app.get(Database);
    settings.publicBaseUrl=`http://127.0.0.1:${(app.getHttpServer().address() as {port:number}).port}`;
    const login=await endpoint('POST','/auth/staff/login',{identifier:username,password},'');
    expect(login.status).toBe(200);adminToken=login.body.data.accessToken;staffCookie=String(login.headers['set-cookie'][0]).split(';')[0];
    for(const second of [false,true]){
      const loginName=second?'integration_customer2':'integration_customer1';
      const registration=await data('POST','/auth/customer/register',{fullName:loginName,username:loginName,email:`${loginName}-${name}@example.test`,phone:'0900000001',password},'');
      const loginCustomer=await data('POST','/auth/customer/login',{identifier:loginName,password},'');
      const token=String(loginCustomer.accessToken);
      const saved=await data('POST','/me/addresses',{recipientName:loginName,recipientPhone:'0900000001',addressLine:'Địa chỉ kiểm chứng',provinceName:'Tỉnh kiểm chứng',wardName:'Phường kiểm chứng',isDefault:true},token);
      if(second){secondToken=token;secondId=String(registration.customerId);secondAddress=saved;}else{customerToken=token;customerId=String(registration.customerId);address=saved;}
    }
    category=await data('POST','/admin/categories',categoryInput);brand=await data('POST','/admin/brands',brandInput);
    product=await data('POST','/admin/products',{name:'Sản phẩm kiểm chứng',slug:`integration-${name}`,categoryId:category.id,brandId:brand.id,description:null,ingredients:null,benefits:null,isFeatured:true,status:'ACTIVE'});
    variant=await data('POST',`/admin/products/${product.id}/variants`,variantInput);
    secondVariant=await data('POST',`/admin/products/${product.id}/variants`,{...variantInput,sku:'SKU02',name:'Biến thể thứ hai'});
    const adjustment=await data('POST','/admin/inventory-adjustments',{reason:'Thiết lập số dư cho kiểm chứng tích hợp',items:[{variantId:variant.id,quantityDelta:1},{variantId:secondVariant.id,quantityDelta:10}]});
    await data('POST',`/admin/inventory-adjustments/${adjustment.id}/post`,{version:adjustment.version},adminToken,randomUUID());
  },120000);
  afterAll(async()=>{
    if(app)await app.close();
    if(maintenance){
      await maintenance.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()',[name]);
      await maintenance.query(`DROP DATABASE IF EXISTS "${name}"`);await maintenance.end();
    }
    delete process.env.DATABASE_URL;
    for(const file of uploadedFiles)if(/^[a-f0-9-]+\.png$/.test(file))await unlink(resolve(settings.uploadDir,file));
  });

  it('recovers after PostgreSQL closes an idle pooled connection without losing login',async()=>{
    const client=await db.pool.connect();
    const result=await client.query<{pid:number}>('SELECT pg_backend_pid() AS pid');
    client.release();
    const disconnected=once(db.pool,'error',{signal:AbortSignal.timeout(5000)});
    const terminated=await maintenance.query('SELECT pg_terminate_backend(pid) AS terminated FROM pg_stat_activity WHERE pid=$1 AND datname=$2',[result.rows[0].pid,name]);
    expect(terminated.rows[0]?.terminated).toBe(true);
    await disconnected;
    expect((await endpoint('GET','/ready',undefined,'')).status).toBe(200);
    const login=await endpoint('POST','/auth/staff/login',{identifier:username,password},'');
    expect(login.status).toBe(200);expect(login.body.data.accessToken).toBeTruthy();
  });
  it('covers every documented operation and validates basic request safety',async()=>{
    expect(new Contract().routes.length).toBeGreaterThan(120);
    const bad=await endpoint('POST','/admin/categories',{...categoryInput,unexpected:true});expect(bad.status).toBe(400);
    expect((await endpoint('GET','/admin/products','',customerToken)).status).toBe(403);
    expect((await endpoint('GET','/admin/products?sortBy=pg_sleep(10)')).status).toBe(400);
    expect((await endpoint('GET','/products/not-a-uuid',undefined,'')).status).toBe(400);
    const publicProduct=await data('GET',`/products/${product.id}`,undefined,'');
    expect(JSON.stringify(publicProduct)).not.toContain('referenceCostPrice');
    expect((publicProduct.variants as Row[])[0].salePrice).toBe('200000');
  });
  it('keeps the low-stock threshold when adding, quoting, placing and editing customer orders',async()=>{
    const fixture=await limitedStockProduct(),id=fixture.variant.id;
    const input={items:[{variantId:id,quantity:40}],addressId:address.id,paymentMethod:'COD'};
    const detail=await data('GET',`/products/${fixture.product.id}`,undefined,'');
    expect((detail.variants as Row[])[0]).toMatchObject({stockQuantity:50,availableQuantity:40});
    const cart=await data('POST','/me/cart/items',{variantId:id,quantity:40},customerToken);
    const line=(cart.items as Row[]).find(item=>item.variantId===id)!;
    expect(line).toMatchObject({quantity:40,stockQuantity:50,availableQuantity:40,isAvailable:true});
    const quote=await data('POST','/me/checkout/quote',input,customerToken);
    const before=await db.one('SELECT count(*)::integer AS count FROM orders');
    try{
      for(let quantity=41;quantity<=50;quantity++){
        const request={...input,items:[{variantId:id,quantity}]};
        for(const path of ['/me/cart/quote','/me/checkout/quote','/me/orders']){
          const body=path==='/me/cart/quote'?{items:request.items}:path==='/me/orders'?{...request,quoteToken:quote.quoteToken}:request;
          const rejected=await endpoint('POST',path,body,customerToken,path==='/me/orders'?randomUUID():undefined);
          expect({path,quantity,status:rejected.status,code:rejected.body.error?.code}).toEqual({path,quantity,status:409,code:'INSUFFICIENT_STOCK'});
          expect(rejected.body.error.message).toContain('40');
        }
      }
      expect(await db.one('SELECT count(*)::integer AS count FROM orders')).toEqual(before);
      const added=await endpoint('POST','/me/cart/items',{variantId:id,quantity:1},customerToken);
      expect(added.status).toBe(409);expect(added.body.error.code).toBe('INSUFFICIENT_STOCK');
      const changed=await endpoint('PATCH',`/me/cart/items/${line.id}`,{quantity:41,version:cart.version},customerToken);
      expect(changed.status).toBe(409);expect((await data('GET','/me/cart',undefined,customerToken)).version).toBe(cart.version);
      let pending=await data('POST','/me/orders',{...input,quoteToken:quote.quoteToken},customerToken,randomUUID());
      expect(pending.status).toBe('PENDING_CONFIRMATION');expect((await db.one('SELECT stock_quantity FROM inventory_balances WHERE variant_id=$1',[id])).stockQuantity).toBe(50);
      const editQuote=await data('POST','/me/checkout/quote',{...input,orderId:pending.id},customerToken);
      const edited=await endpoint('PATCH',`/me/orders/${pending.id}`,{...input,items:[{variantId:id,quantity:41}],version:pending.version,quoteToken:editQuote.quoteToken},customerToken,randomUUID());
      expect(edited.status).toBe(409);expect(edited.body.error.code).toBe('INSUFFICIENT_STOCK');
      let variant=await data('PATCH',`/admin/products/${fixture.product.id}/variants/${id}`,{...fixture.config,lowStockThreshold:11,version:fixture.variant.version});
      expect((await endpoint('POST','/me/orders',{...input,quoteToken:quote.quoteToken},customerToken,randomUUID())).body.error.code).toBe('INSUFFICIENT_STOCK');
      expect((await endpoint('POST',`/admin/orders/${pending.id}/confirm`,{version:pending.version},adminToken,randomUUID())).body.error.code).toBe('INSUFFICIENT_STOCK');
      variant=await data('PATCH',`/admin/products/${fixture.product.id}/variants/${id}`,{...fixture.config,lowStockThreshold:50,version:variant.version});
      expect(((await data('GET',`/products/${fixture.product.id}`,undefined,'')).variants as Row[])[0]).toMatchObject({stockQuantity:50,availableQuantity:0});
      const filtered=await endpoint('GET',`/products?inStock=true&search=${encodeURIComponent(String(fixture.product.name))}`,undefined,'');
      expect(filtered.status).toBe(200);expect(filtered.body.data).toEqual([]);
      const noStock=await endpoint('POST','/me/cart/items',{variantId:id,quantity:1},customerToken);
      expect(noStock.status).toBe(409);expect(noStock.body.error.message).toContain('hết hàng');
      await data('PATCH',`/admin/products/${fixture.product.id}/variants/${id}`,{...fixture.config,lowStockThreshold:0,version:variant.version});
      const all={...input,items:[{variantId:id,quantity:50}]};
      expect((await endpoint('POST','/me/checkout/quote',all,customerToken)).status).toBe(200);
      pending=await data('GET',`/me/orders/${pending.id}`,undefined,customerToken);
      await data('POST',`/me/orders/${pending.id}/cancel`,{version:pending.version,reason:'Kết thúc kiểm chứng ngưỡng'},customerToken,randomUUID());
    }finally{
      await db.query('DELETE FROM cart_items WHERE variant_id=$1',[id]);
    }
  });
  it('serializes competing confirmations without selling the low-stock threshold and restores stock once',async()=>{
    const fixture=await limitedStockProduct(),id=fixture.variant.id;
    const orders:Row[]=[];
    for(const [token,shipTo] of [[customerToken,address],[secondToken,secondAddress]] as [string,Row][]){
      const input={items:[{variantId:id,quantity:40}],addressId:shipTo.id,paymentMethod:'COD'};
      const quote=await data('POST','/me/checkout/quote',input,token);
      orders.push(await data('POST','/me/orders',{...input,quoteToken:quote.quoteToken},token,randomUUID()));
    }
    const confirmations=await Promise.all(orders.map(order=>endpoint('POST',`/admin/orders/${order.id}/confirm`,{version:order.version},adminToken,randomUUID())));
    expect(confirmations.map(result=>result.status).sort()).toEqual([200,409]);
    expect(confirmations.find(result=>result.status===409)!.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect((await db.one('SELECT stock_quantity FROM inventory_balances WHERE variant_id=$1',[id])).stockQuantity).toBe(10);
    expect((await db.one("SELECT count(*)::integer AS count FROM stock_movements WHERE variant_id=$1 AND type='SALE'",[id])).count).toBe(1);
    const soldOut=await data('GET',`/products/${fixture.product.id}`,undefined,'');
    expect((soldOut.variants as Row[])[0]).toMatchObject({stockQuantity:10,availableQuantity:0});
    for(const result of confirmations){
      const current=result.status===200?result.body.data:await data('GET',`/admin/orders/${orders[confirmations.indexOf(result)].id}`);
      const key=randomUUID(),path=`/admin/orders/${current.id}/cancel`,body={version:current.version,reason:'Kết thúc kiểm chứng cạnh tranh ngưỡng'};
      await data('POST',path,body,adminToken,key);await data('POST',path,body,adminToken,key);
    }
    expect((await db.one('SELECT stock_quantity FROM inventory_balances WHERE variant_id=$1',[id])).stockQuantity).toBe(50);
    expect((await db.one("SELECT count(*)::integer AS count FROM stock_movements WHERE variant_id=$1 AND type='CANCELLATION'",[id])).count).toBe(1);
    expect(await app.get(StockService).assertLedger()).toEqual([]);
  });
  (process.env.HALORA_BROWSER_TEST==='true'?it:it.skip)('blocks storefront purchases above the low-stock threshold and rechecks a stale cart',async()=>{
    const fixture=await limitedStockProduct();
    const origin='http://127.0.0.1:5176',address=app.getHttpServer().address() as {port:number};settings.origins.push(origin);
    const vite=resolve(dirname(require.resolve('vite/package.json',{paths:[resolve(root,'frontend/storefront')]})),'bin/vite.js');
    const server=spawn(process.execPath,[vite,'--host','127.0.0.1','--port','5176','--strictPort'],{cwd:resolve(root,'frontend/storefront'),env:{...process.env,API_PROXY_TARGET:`http://127.0.0.1:${address.port}`},stdio:'ignore',windowsHide:true});
    let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
    try{
      for(let i=0;i<100;i++){try{if((await fetch(`${origin}/login`)).ok)break;}catch{}await new Promise(ok=>setTimeout(ok,100));}
      browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:process.platform==='win32'?{channel:'chrome'}:{})});
      const page=await browser.newPage();page.setDefaultTimeout(10000);
      await page.goto(`${origin}/login`);
      await page.getByLabel('Tên đăng nhập hoặc email',{exact:true}).fill('integration_customer1');
      await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
      await page.getByRole('button',{name:'Đăng nhập vào Halora',exact:true}).click();
      await page.getByRole('heading',{name:'Tài khoản của tôi',exact:true}).waitFor();
      await page.goto(`${origin}/products/${fixture.product.id}`);
      const quantity=page.getByLabel('Số lượng',{exact:true}),add=page.getByRole('button',{name:'Thêm vào giỏ hàng',exact:true});
      await quantity.waitFor();expect(await quantity.getAttribute('max')).toBe('40');
      for(const count of ['41','50']){
        await quantity.fill(count);expect(await add.isDisabled()).toBe(true);
        await page.getByRole('alert').filter({hasText:'Chỉ có thể mua tối đa 40 sản phẩm'}).waitFor();
      }
      await quantity.fill('40');await add.click();await page.getByRole('status').filter({hasText:'Đã thêm sản phẩm'}).waitFor();
      await page.goto(`${origin}/cart`);
      const increase=page.getByRole('button',{name:`Tăng số lượng ${fixture.product.name}`,exact:true});
      await increase.waitFor();expect(await increase.isDisabled()).toBe(true);
      const document=await data('POST','/admin/inventory-adjustments',{reason:'Kiểm chứng giỏ hàng khi tồn khả dụng giảm',items:[{variantId:fixture.variant.id,quantityDelta:-5}]});
      await data('POST',`/admin/inventory-adjustments/${document.id}/post`,{version:document.version},adminToken,randomUUID());
      await page.reload();await page.getByText('Chỉ có thể mua tối đa 35 sản phẩm. Vui lòng giảm số lượng.',{exact:true}).waitFor();
      await page.getByRole('checkbox',{name:`Chọn ${fixture.product.name}`,exact:true}).check();
      const checkout=page.getByRole('button',{name:'Tiến hành thanh toán',exact:true});expect(await checkout.isDisabled()).toBe(true);
      {
        const saved=page.waitForResponse(r=>r.url().includes('/me/cart/items/')&&r.request().method()==='PATCH');
        const refreshed=page.waitForResponse(r=>r.url().endsWith('/me/cart')&&r.request().method()==='GET');
        await page.getByRole('button',{name:`Giảm số lượng ${fixture.product.name}`,exact:true}).click();
        expect((await saved).status()).toBe(200);await refreshed;
      }
      await checkout.click();await page.getByRole('heading',{name:'Thanh toán đơn hàng',exact:true}).waitFor();
      const placed=page.waitForResponse(r=>r.url().endsWith('/me/orders')&&r.request().method()==='POST');
      await page.getByRole('button',{name:'Xác nhận đặt hàng',exact:true}).click();
      const response=await placed;expect(response.status()).toBe(201);
      const order=(await response.json()).data;
      await data('POST',`/admin/orders/${order.id}/confirm`,{version:order.version},adminToken,randomUUID());
      await page.goto(`${origin}/products/${fixture.product.id}`);
      await page.getByRole('alert').filter({hasText:'Sản phẩm đã hết hàng.'}).waitFor();
      expect(await page.getByRole('button',{name:'Thêm vào giỏ hàng',exact:true}).isDisabled()).toBe(true);
      await page.screenshot({path:resolve(root,'.local/storefront-low-stock-limit.png'),fullPage:true});
    }finally{
      if(browser)await browser.close();
      if(server.exitCode===null){const stopped=once(server,'exit');server.kill();await stopped;}
    }
  },150000);
  it('lets administrators edit their own profile without changing roles or losing the session',async()=>{
    const profile=await data('GET','/auth/profile');
    const input={fullName:'Quản trị đã cập nhật',phone:'0900000088',email:`updated-admin-${name}@example.test`,version:profile.version};
    const updated=await data('PATCH','/auth/profile',input);
    expect(updated.accountId).toBe(profile.accountId);expect(updated.fullName).toBe(input.fullName);expect(updated.version).toBe(Number(profile.version)+1);
    const principal=await data('GET','/auth/me');expect(principal.displayName).toBe(input.fullName);expect(principal.email).toBe(input.email);expect(principal.roles).toEqual(['ADMIN']);
    const employee=await db.one('SELECT full_name,email,phone FROM employees WHERE account_id=$1',[profile.accountId]);expect(employee.email).toBe(input.email);expect(employee.phone).toBe(input.phone);
    expect((await endpoint('PATCH','/auth/profile',input)).status).toBe(409);
    for(const extra of [{accountId:randomUUID()},{status:'LOCKED'},{roleIds:[]},{position:'Quản lý'}])expect((await endpoint('PATCH','/auth/profile',{...input,version:updated.version,...extra})).status).toBe(400);
    expect((await endpoint('PATCH','/auth/profile',{...input,fullName:'   ',version:updated.version})).status).toBe(400);
    expect((await endpoint('PATCH','/auth/profile',{...input,email:'invalid',version:updated.version})).status).toBe(400);
    expect((await endpoint('GET','/auth/profile',undefined,'')).status).toBe(401);
  });
  it('supports personal edits for unprivileged staff and customers, with ownership and atomic email uniqueness',async()=>{
    const employee=await data('POST','/admin/employees',{fullName:'Nhân sự tự quản hồ sơ',phone:'0900000003',email:`self-staff-${name}@example.test`,position:'Nhân viên',status:'ACTIVE'});
    await data('POST',`/admin/employees/${employee.id}/account`,{username:'integration_self_staff',email:`self-staff-${name}@example.test`,password});
    const login=await data('POST','/auth/staff/login',{identifier:'integration_self_staff',password},'');
    const token=String(login.accessToken),profile=await data('GET','/auth/profile',undefined,token);
    expect((login.principal as Row).permissions).toEqual([]);
    const saved=await data('PATCH','/auth/profile',{fullName:'Tên nhân viên đã sửa',email:`self-edited-${name}@example.test`,phone:'0900000018',version:profile.version},token);
    expect(saved.fullName).toBe('Tên nhân viên đã sửa');
    expect((await endpoint('GET','/admin/employees',undefined,token)).status).toBe(403);
    expect((await endpoint('PATCH',`/admin/employees/${employee.id}`,{fullName:'Vượt quyền',phone:'0900000018',email:saved.email,position:'Quản lý',status:'ACTIVE',version:saved.version},token)).status).toBe(403);
    const before=await data('GET','/auth/profile',undefined,customerToken);
    const second=await data('GET','/auth/profile',undefined,secondToken);
    const edited=await data('PATCH','/auth/profile',{fullName:'Khách hàng đã sửa',email:`edited-customer-${name}@example.test`,phone:'0900000028',version:second.version},secondToken);
    expect(edited.realm).toBe('CUSTOMER');expect(edited.accountId).toBe(second.accountId);
    const customer=await data('GET','/me/profile',undefined,secondToken);expect(customer.fullName).toBe(edited.fullName);expect(customer.email).toBe(edited.email);
    expect((await endpoint('PATCH','/auth/profile',{fullName:'Trùng email',email:before.email,phone:'0900000029',version:edited.version},secondToken)).status).toBe(409);
    expect(await data('GET','/auth/profile',undefined,secondToken)).toEqual(edited);
    expect((await endpoint('PATCH','/auth/profile',{fullName:'Sửa người khác',email:edited.email,phone:edited.phone,version:edited.version,accountId:before.accountId},secondToken)).status).toBe(400);
    expect(await data('GET','/auth/profile',undefined,customerToken)).toEqual(before);
  });
  it('preserves ownership and one default address under concurrent updates',async()=>{
    expect((await endpoint('PATCH',`/me/addresses/${address.id}`,{recipientName:'Người khác',recipientPhone:'0900000001',addressLine:'Địa chỉ',provinceName:'Tỉnh',wardName:'Phường',isDefault:false,version:address.version},secondToken)).status).toBe(404);
    const input={recipientName:'Người nhận',recipientPhone:'0900000001',addressLine:'Địa chỉ kiểm chứng',provinceName:'Tỉnh',wardName:'Phường',isDefault:true};
    await Promise.all([data('POST','/me/addresses',input,secondToken),data('POST','/me/addresses',input,secondToken)]);
    const list=await data('GET','/me/addresses',undefined,secondToken);
    // The array response is unwrapped by the helper.
    expect((list as unknown as Row[]).filter(a=>a.isDefault)).toHaveLength(1);
    const own=await data('GET','/me/profile',undefined,customerToken);expect(own.id).toBe(customerId);
  });
  it('reports missing or inactive supplier links as receipt field errors without changing documents or stock',async()=>{
    const source=await data('POST','/admin/suppliers',{name:'Nhà cung cấp kiểm tra liên kết',contactName:'Liên hệ',phone:'0900000092',email:'receipt-link-errors@example.test',address:'Địa chỉ liên hệ',status:'ACTIVE'});
    const body={supplierId:source.id,receivedAt:new Date().toISOString(),items:[{variantId:variant.id,quantity:20}]};
    const before=await db.one('SELECT count(*)::integer AS count FROM goods_receipts');
    const stocks=await db.query('SELECT variant_id,stock_quantity FROM inventory_balances ORDER BY variant_id');
    let response=await endpoint('POST','/admin/goods-receipts',body);
    expect(response.status).toBe(400);expect(response.body.error.fieldErrors['items.0.variantId'][0]).toContain('chưa được liên kết');
    await data('POST',`/admin/suppliers/${source.id}/variants`,{variantId:variant.id,quotedCostPrice:'150000',status:'ACTIVE'});
    const two={...body,items:[...body.items,{variantId:secondVariant.id,quantity:8}]};
    response=await endpoint('POST','/admin/goods-receipts',two);
    expect(response.status).toBe(400);expect(response.body.error.fieldErrors['items.1.variantId'][0]).toContain(String(secondVariant.sku));
    const link=await data('POST',`/admin/suppliers/${source.id}/variants`,{variantId:secondVariant.id,quotedCostPrice:'150000',status:'INACTIVE'});
    response=await endpoint('POST','/admin/goods-receipts',two);
    expect(response.status).toBe(400);expect(response.body.error.fieldErrors['items.1.variantId'][0]).toContain('ngừng cung ứng');
    response=await endpoint('POST','/admin/goods-receipts',{...body,supplierId:randomUUID()});
    expect(response.status).toBe(400);expect(response.body.error.fieldErrors.supplierId).toBeDefined();
    response=await endpoint('POST','/admin/goods-receipts',{...body,items:[{...body.items[0],variantId:randomUUID()}]});
    expect(response.status).toBe(400);expect(response.body.error.fieldErrors['items.0.variantId']).toBeDefined();
    expect(await db.one('SELECT count(*)::integer AS count FROM goods_receipts')).toEqual(before);
    await data('PATCH',`/admin/suppliers/${source.id}/variants/${link.id}`,{version:link.version,status:'ACTIVE'});
    const receipt=await data('POST','/admin/goods-receipts',two);
    response=await endpoint('PATCH',`/admin/goods-receipts/${receipt.id}`,{...body,version:receipt.version,supplierId:randomUUID()});
    expect(response.status).toBe(400);expect((await data('GET',`/admin/goods-receipts/${receipt.id}`)).items).toEqual(receipt.items);
    await data('PATCH',`/admin/suppliers/${source.id}`,{name:source.name,contactName:source.contactName,phone:source.phone,email:source.email,address:source.address,version:source.version,status:'INACTIVE'});
    response=await endpoint('POST','/admin/goods-receipts',body);expect(response.status).toBe(400);expect(response.body.error.fieldErrors.supplierId).toBeDefined();
    expect(await db.query('SELECT variant_id,stock_quantity FROM inventory_balances ORDER BY variant_id')).toEqual(stocks);
  });

  it('posts receipts once, preserves historical supplier links and rejects a version conflict',async()=>{
    supplier=await data('POST','/admin/suppliers',{name:'Nhà cung cấp kiểm chứng',contactName:'Người liên hệ',phone:'0900000002',email:`supplier-${name}@example.test`,address:'Địa chỉ cung ứng',status:'ACTIVE'});
    const supply=await data('POST',`/admin/suppliers/${supplier.id}/variants`,{variantId:secondVariant.id,quotedCostPrice:'100000',status:'ACTIVE'});
    const receipt=await data('POST','/admin/goods-receipts',{supplierId:supplier.id,receivedAt:new Date().toISOString(),items:[{variantId:secondVariant.id,quantity:2}]});
    const key=randomUUID();const posted=await data('POST',`/admin/goods-receipts/${receipt.id}/post`,{version:receipt.version},adminToken,key);
    const repeated=await data('POST',`/admin/goods-receipts/${receipt.id}/post`,{version:receipt.version},adminToken,key);expect(repeated.id).toBe(posted.id);
    expect((await endpoint('POST',`/admin/goods-receipts/${receipt.id}/post`,{version:receipt.version},adminToken,randomUUID())).status).toBe(409);
    expect((await endpoint('DELETE',`/admin/suppliers/${supplier.id}/variants/${supply.id}`)).status).toBe(409);
    expect((await endpoint('DELETE',`/admin/goods-receipts/${receipt.id}`)).status).toBe(409);
    const balances=await endpoint('GET','/admin/inventory/balances');expect(balances.body.data.find((b:Row)=>b.variantId===secondVariant.id).stockQuantity).toBe(12);
    expect((await endpoint('PATCH',`/admin/categories/${category.id}`,{...categoryInput,version:0})).status).toBe(400);
  });
  it('defaults receipt costs to the supplier quote, accepts entered costs and syncs official costs on posting',async()=>{
    const item=await data('POST','/admin/products',{name:'Mặt hàng đối chiếu giá nhập',slug:`receipt-cost-${randomUUID()}`,categoryId:category.id,brandId:brand.id,description:null,ingredients:null,benefits:null,isFeatured:false,status:'ACTIVE'});
    const sku=await data('POST',`/admin/products/${item.id}/variants`,{name:'Quy cách giá nhập',color:null,volumeMl:null,weightGrams:null,salePrice:'300000',referenceCostPrice:'90000',lowStockThreshold:0,status:'ACTIVE'});
    const sources:Row[]=[];
    for(const label of ['A','B'])sources.push(await data('POST','/admin/suppliers',{name:`Nhà cung cấp đối chiếu giá ${label}`,contactName:'Liên hệ',phone:'0900000095',email:`receipt-cost-${label}@example.test`,address:'Địa chỉ cung ứng',status:'ACTIVE'}));
    let link=await data('POST',`/admin/suppliers/${sources[0].id}/variants`,{variantId:sku.id,quotedCostPrice:'150000',status:'ACTIVE'});
    await data('POST',`/admin/suppliers/${sources[1].id}/variants`,{variantId:sku.id,quotedCostPrice:'170000',status:'ACTIVE'});
    const body={supplierId:sources[0].id,receivedAt:new Date().toISOString(),items:[{variantId:sku.id,quantity:2}]};
    // The quoted cost is enterable on a new receipt; it must not touch any price until posting.
    const entered=await data('POST','/admin/goods-receipts',{...body,items:[{...body.items[0],unitCost:'160000'}]});
    expect((entered.items as Row[])[0]).toMatchObject({unitCost:'160000',lineTotal:'320000'});
    expect((await endpoint('POST','/admin/goods-receipts',{...body,items:[{...body.items[0],unitCost:'-1'}]})).status).toBe(400);
    let receipt=await data('POST','/admin/goods-receipts',body);
    expect(receipt.totalAmount).toBe('300000');expect((receipt.items as Row[])[0]).toMatchObject({variantId:sku.id,unitCost:'150000',lineTotal:'300000'});
    expect((await db.one('SELECT stock_quantity FROM inventory_balances WHERE variant_id=$1',[sku.id])).stockQuantity).toBe(0);
    const other=await data('POST','/admin/goods-receipts',{...body,supplierId:sources[1].id});
    expect(other.totalAmount).toBe('340000');expect((other.items as Row[])[0].unitCost).toBe('170000');
    link=await data('PATCH',`/admin/suppliers/${sources[0].id}/variants/${link.id}`,{quotedCostPrice:'200000',version:link.version});
    expect((await data('GET',`/admin/goods-receipts/${receipt.id}`)).items).toEqual(receipt.items);
    receipt=await data('PATCH',`/admin/goods-receipts/${receipt.id}`,{...body,version:receipt.version,items:[{variantId:sku.id,quantity:4}]});
    expect(receipt.totalAmount).toBe('800000');expect((receipt.items as Row[])[0]).toMatchObject({unitCost:'200000',quantity:4,lineTotal:'800000'});
    link=await data('PATCH',`/admin/suppliers/${sources[0].id}/variants/${link.id}`,{quotedCostPrice:'250000',version:link.version});
    const posted=await data('POST',`/admin/goods-receipts/${receipt.id}/post`,{version:receipt.version},adminToken,randomUUID());
    expect(posted.totalAmount).toBe('800000');expect(posted.items).toEqual(receipt.items);
    expect((await db.one('SELECT stock_quantity FROM inventory_balances WHERE variant_id=$1',[sku.id])).stockQuantity).toBe(4);
    // Posting makes the posted unit cost the official one: supplier quote and variant reference cost.
    const quoteRow=await db.one('SELECT quoted_cost_price::text AS cost FROM supplier_variants WHERE id=$1',[link.id]);
    const referenceRow=await db.one('SELECT reference_cost_price::text AS cost FROM product_variants WHERE id=$1',[sku.id]);
    expect(quoteRow.cost).toBe('200000');expect(referenceRow.cost).toBe('200000');
    link=await data('PATCH',`/admin/suppliers/${sources[0].id}/variants/${link.id}`,{quotedCostPrice:'0',version:(await db.one('SELECT version FROM supplier_variants WHERE id=$1',[link.id])).version});
    expect((await data('GET',`/admin/goods-receipts/${receipt.id}`)).items).toEqual(posted.items);
    const free=await data('POST','/admin/goods-receipts',body);
    expect(free.totalAmount).toBe('0');expect((free.items as Row[])[0]).toMatchObject({unitCost:'0',lineTotal:'0'});
    expect((await endpoint('PATCH',`/admin/goods-receipts/${receipt.id}`,{...body,version:posted.version})).status).toBe(409);
  });
  it('reserves the last voucher once, prices exactly and removes only purchased cart lines',async()=>{
    const promotion=await data('POST','/admin/promotions',{type:'PRODUCT',name:'Ưu đãi kiểm chứng',description:null,startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+86400000).toISOString(),status:'ACTIVE'});
    await data('POST',`/admin/promotions/${promotion.id}/product-rules`,{productId:product.id,variantId:variant.id,discountPercent:'10.00',minQuantity:1,maxDiscountAmount:null});
    const orderPromotion=await data('POST','/admin/promotions',{type:'ORDER',name:'Ưu đãi hóa đơn kiểm chứng',description:null,startsAt:promotion.startsAt,endsAt:promotion.endsAt,status:'ACTIVE'});
    const voucherPromotion=await data('POST','/admin/promotions',{type:'VOUCHER',name:'Ưu đãi voucher kiểm chứng',description:null,startsAt:promotion.startsAt,endsAt:promotion.endsAt,status:'ACTIVE'});
    await data('POST',`/admin/promotions/${orderPromotion.id}/order-rules`,{minOrderAmount:'0',discountPercent:'5.00',maxDiscountAmount:null});
    await data('POST',`/admin/promotions/${voucherPromotion.id}/vouchers`,{code:'VC01',discountPercent:'10.00',minOrderAmount:'0',maxDiscountAmount:null,maxUses:1,perCustomerLimit:1,status:'ACTIVE'});
    await data('POST','/me/cart/items',{variantId:variant.id,quantity:1},customerToken);
    await data('POST','/me/cart/items',{variantId:secondVariant.id,quantity:2},customerToken);
    const input={items:[{variantId:variant.id,quantity:1}],addressId:address.id,paymentMethod:'COD',voucherCode:'VC01'};
    const other={...input,addressId:secondAddress.id};
    const quote=await data('POST','/me/checkout/quote',input,customerToken),otherQuote=await data('POST','/me/checkout/quote',other,secondToken);
    expect((quote.amounts as Row).totalAmount).toBe('183900');
    const key=randomUUID(),body={...input,quoteToken:quote.quoteToken};
    order=await data('POST','/me/orders',body,customerToken,key);
    expect((await data('POST','/me/orders',body,customerToken,key)).id).toBe(order.id);
    expect((await endpoint('POST','/me/orders',{...body,note:'Khác nội dung'},customerToken,key)).status).toBe(409);
    const rejected=await endpoint('POST','/me/orders',{...other,quoteToken:otherQuote.quoteToken},secondToken,randomUUID());
    expect(rejected.status).toBe(409);expect(rejected.body.error.code).toBe('VOUCHER_LIMIT_REACHED');
    const cart=await data('GET','/me/cart',undefined,customerToken);expect((cart.items as Row[])).toHaveLength(1);expect((cart.items as Row[])[0].variantId).toBe(secondVariant.id);
    expect((await endpoint('GET',`/me/orders/${order.id}`,undefined,secondToken)).status).toBe(404);
    expect((await endpoint('PATCH',`/admin/promotions/${promotion.id}`,{type:'PRODUCT',name:'Đổi thời gian',description:null,status:'ACTIVE',startsAt:new Date(Date.now()-120000).toISOString(),endsAt:promotion.endsAt,version:promotion.version})).status).toBe(409);
  });
  it('uses one stock issue, records payments once, completes and posts a gross-value invoice',async()=>{
    order=await data('POST',`/admin/orders/${order.id}/confirm`,{version:order.version},adminToken,randomUUID());
    const failed=await data('POST',`/admin/orders/${order.id}/payments`,{method:'COD',amount:'1000'});
    await data('POST',`/admin/payments/${failed.id}/fail`,{note:'Kiểm chứng thanh toán thất bại'});
    order=await data('GET',`/admin/orders/${order.id}`);expect(order.paidAmount).toBe('0');
    expect((await endpoint('POST',`/admin/orders/${order.id}/invoice`,{})).status).toBe(409);
    order=await data('POST',`/admin/orders/${order.id}/dispatch`,{version:order.version});
    expect((await endpoint('POST',`/admin/orders/${order.id}/complete`,{version:order.version})).status).toBe(409);
    const payment=await data('POST',`/admin/orders/${order.id}/payments`,{method:'COD',amount:order.totalAmount});
    const key=randomUUID();await data('POST',`/admin/payments/${payment.id}/confirm`,{},adminToken,key);await data('POST',`/admin/payments/${payment.id}/confirm`,{},adminToken,key);
    order=await data('GET',`/admin/orders/${order.id}`);expect(order.paidAmount).toBe('183900');
    order=await data('POST',`/admin/orders/${order.id}/complete`,{version:order.version});
    invoice=await data('POST',`/admin/orders/${order.id}/invoice`,{});expect(invoice.totalAmount).toBe('200000');
    invoice=await data('POST',`/admin/invoices/${invoice.id}/post`,{version:invoice.version},adminToken,randomUUID());
    expect((await endpoint('DELETE',`/admin/invoices/${invoice.id}`)).status).toBe(409);
    const balance=await db.one('SELECT stock_quantity FROM inventory_balances WHERE variant_id=$1',[variant.id]);expect(balance.stockQuantity).toBe(0);
  });
  it('keeps transaction snapshots when product prices and customer addresses change',async()=>{
    variant=await data('PATCH',`/admin/products/${product.id}/variants/${variant.id}`,{...variantInput,salePrice:'210000',version:variant.version});
    address=await data('PATCH',`/me/addresses/${address.id}`,{recipientName:'Người nhận mới',recipientPhone:'0900000001',addressLine:'Địa chỉ mới',provinceName:'Tỉnh mới',wardName:'Phường mới',isDefault:true,version:address.version},customerToken);
    const saved=await data('GET',`/admin/orders/${order.id}`);expect(saved.addressLine).toBe('Địa chỉ kiểm chứng');expect((saved.items as Row[])[0].unitPrice).toBe('200000');
    const oldInvoice=await data('GET',`/admin/invoices/${invoice.id}`);expect(oldInvoice.totalAmount).toBe('200000');
  });
  it('serializes competing orders for the last unit and restores stock once on cancellation',async()=>{
    const adjustment=await data('POST','/admin/inventory-adjustments',{reason:'Kiểm chứng cạnh tranh tồn kho',items:[{variantId:variant.id,quantityDelta:1}]});
    await data('POST',`/admin/inventory-adjustments/${adjustment.id}/post`,{version:adjustment.version},adminToken,randomUUID());
    const create=async(token:string,addressId:unknown)=>{const input={items:[{variantId:variant.id,quantity:1}],addressId,paymentMethod:'BANK_TRANSFER'};const quote=await data('POST','/me/checkout/quote',input,token);return data('POST','/me/orders',{...input,quoteToken:quote.quoteToken},token,randomUUID());};
    const a=await create(customerToken,address.id),b=await create(secondToken,secondAddress.id);
    const result=await Promise.all([endpoint('POST',`/admin/orders/${a.id}/confirm`,{version:a.version},adminToken,randomUUID()),endpoint('POST',`/admin/orders/${b.id}/confirm`,{version:b.version},adminToken,randomUUID())]);
    expect(result.map(r=>r.status).sort()).toEqual([200,409]);
    const winner=result.find(r=>r.status===200)!.body.data;
    const payment=await data('POST',`/admin/orders/${winner.id}/payments`,{method:'BANK_TRANSFER',amount:winner.totalAmount,reference:`TRANSFER-${name}`});
    await data('POST',`/admin/payments/${payment.id}/confirm`,{},adminToken,randomUUID());
    const updated=await data('GET',`/admin/orders/${winner.id}`);
    const cancelled=await data('POST',`/admin/orders/${winner.id}/cancel`,{version:updated.version,reason:'Kiểm chứng hoàn kho và hoàn tiền'});
    expect((await endpoint('POST',`/admin/orders/${winner.id}/cancel`,{version:cancelled.version,reason:'Lặp'})).status).toBe(409);
    const refund=(cancelled.refunds as Row[])[0],key=randomUUID();await data('POST',`/admin/refunds/${refund.id}/confirm`,{},adminToken,key);await data('POST',`/admin/refunds/${refund.id}/confirm`,{},adminToken,key);
    const final=await data('GET',`/admin/orders/${winner.id}`);expect(final.refundedAmount).toBe(final.paidAmount);
    expect((await db.one('SELECT stock_quantity FROM inventory_balances WHERE variant_id=$1',[variant.id])).stockQuantity).toBe(1);
    expect(await app.get(StockService).assertLedger()).toEqual([]);
  });
  it('exports actual reports, PDF and XLSX and reconciles separate invoice/order amounts',async()=>{
    const summary=await data('GET','/admin/reports/summary?grain=RANGE&from=2020-01-01&to=2030-12-31');
    expect(((summary.rows as Row[]).find(m=>m.key==='income')?.total as Row).amount).toBe('200000');
    const dashboard=await data('GET','/admin/dashboard');
    expect((dashboard.metrics as Row[]).find(m=>m.key==='completedOrderAmount')?.value).toBe('183900');
    for(const kind of ['sales','payments','inventory','purchases','promotions','activity'])expect((await endpoint('GET',`/admin/reports/${kind}`)).status).toBe(404);
    const pdf=await endpoint('GET',`/admin/invoices/${invoice.id}/export?format=pdf`);expect(pdf.status).toBe(200);expect(pdf.headers['content-type']).toContain('application/pdf');expect(pdf.body.subarray(0,4).toString()).toBe('%PDF');
    const excel=await endpoint('GET','/admin/reports/summary/export?format=xlsx');expect(excel.status).toBe(200);expect(excel.headers['content-type']).toContain('spreadsheetml');
    expect((await endpoint('GET','/admin/reports/summary?grain=RANGE&from=2026-10-15&to=2026-10-01')).status).toBe(400);
  });
  it('enforces permissions, revokes locked staff sessions and protects the last administrator',async()=>{
    const employee=await data('POST','/admin/employees',{fullName:'Nhân sự kho kiểm chứng',phone:'0900000003',email:`warehouse-${name}@example.test`,position:'Kho',status:'ACTIVE'});
    const account=await data('POST',`/admin/employees/${employee.id}/account`,{username:'integration_warehouse',email:`warehouse-${name}@example.test`,password});
    const roles=await data('GET','/admin/roles') as unknown as Row[];
    const fresh=await data('GET',`/admin/employees/${employee.id}`);
    await data('PUT',`/admin/employees/${employee.id}/roles`,{version:fresh.version,roleIds:[roles.find(r=>r.code==='WAREHOUSE')!.id]});
    const login=await data('POST','/auth/staff/login',{identifier:'integration_warehouse',password},'');
    expect((await endpoint('GET','/admin/reports/summary',undefined,String(login.accessToken))).status).toBe(403);
    const current=await data('GET',`/admin/accounts/${account.id}`);
    await data('PATCH',`/admin/accounts/${account.id}`,{status:'LOCKED',version:current.version});
    expect((await endpoint('GET','/auth/me',undefined,String(login.accessToken))).status).toBe(401);
    const principal=await data('GET','/auth/me'),admin=await data('GET',`/admin/accounts/${principal.accountId}`);
    expect((await endpoint('PATCH',`/admin/accounts/${admin.id}`,{status:'LOCKED',version:admin.version})).status).toBe(409);
    expect((await endpoint('GET','/auth/me')).status).toBe(200);
  });
  it('assigns fixed roles by account, revokes sessions, checks versions and protects customer/admin roles',async()=>{
    const matrix=await db.query('SELECT * FROM role_permissions ORDER BY role_id,permission_id');
    const roles=await data('GET','/admin/roles') as unknown as Row[];
    const sales=roles.find(r=>r.code==='SALES')!,warehouse=roles.find(r=>r.code==='WAREHOUSE')!,customer=roles.find(r=>r.code==='CUSTOMER')!;
    const employee=await data('POST','/admin/employees',{fullName:'Gán vai trò theo tài khoản',phone:'0900000012',email:`assign-${name}@example.test`,position:'Nhân viên',status:'ACTIVE'});
    const account=await data('POST',`/admin/employees/${employee.id}/account`,{username:'integration_assign',email:`assign-${name}@example.test`,password});
    expect(account.code).toMatch(/^TK[0-9]{2,}$/);expect(account.roleIds).toEqual([]);
    const assigned=await data('PUT',`/admin/accounts/${account.id}/roles`,{roleIds:[sales.id],version:account.version});
    expect(assigned.roleIds).toEqual([sales.id]);
    const logged=await data('POST','/auth/staff/login',{identifier:'integration_assign',password},'');
    expect((await endpoint('GET','/admin/orders',undefined,String(logged.accessToken))).status).toBe(200);
    expect((await endpoint('GET','/admin/reports/summary',undefined,String(logged.accessToken))).status).toBe(403);
    expect((await endpoint('PUT',`/admin/accounts/${account.id}/roles`,{roleIds:[warehouse.id],version:assigned.version},String(logged.accessToken))).status).toBe(403);
    expect((await endpoint('PUT',`/admin/accounts/${account.id}/roles`,{roleIds:[warehouse.id],version:account.version})).status).toBe(409);
    expect((await endpoint('PUT',`/admin/accounts/${account.id}/roles`,{roleIds:[customer.id],version:assigned.version})).status).toBe(400);
    await data('PUT',`/admin/accounts/${account.id}/roles`,{roleIds:[warehouse.id],version:assigned.version});
    expect((await endpoint('GET','/auth/me',undefined,String(logged.accessToken))).status).toBe(401);
    const profile=await data('GET','/auth/me',undefined,customerToken);
    const customerAccount=await data('GET',`/admin/accounts/${profile.accountId}`);
    expect((await endpoint('PUT',`/admin/accounts/${profile.accountId}/roles`,{roleIds:[sales.id],version:customerAccount.version})).status).toBe(403);
    expect((await endpoint('PATCH',`/admin/roles/${sales.id}/permissions`,{permissionIds:[],version:sales.version})).status).toBe(404);
    const me=await data('GET','/auth/me'),admin=await data('GET',`/admin/accounts/${me.accountId}`);
    expect((await endpoint('PUT',`/admin/accounts/${admin.id}/roles`,{roleIds:[],version:admin.version})).status).toBe(409);
    expect((await endpoint('GET','/auth/me')).status).toBe(200);
    expect(await db.query('SELECT * FROM role_permissions ORDER BY role_id,permission_id')).toEqual(matrix);
  });
  it('allocates independent business codes concurrently and never truncates numbers at 100',async()=>{
    const codes=await Promise.all(Array.from({length:110},()=>db.one('SELECT halora_code($1) AS code',['ZZ'])));
    expect(new Set(codes.map(row=>row.code)).size).toBe(110);
    expect(codes.some(row=>row.code==='ZZ01')).toBe(true);expect(codes.some(row=>row.code==='ZZ100')).toBe(true);expect(codes.some(row=>row.code==='ZZ110')).toBe(true);
    const created=await data('POST',`/admin/products/${product.id}/variants`,{name:'SKU cấp tự động',color:null,volumeMl:10,weightGrams:null,salePrice:'100000',referenceCostPrice:null,lowStockThreshold:5,status:'ACTIVE'});
    expect(created.sku).toMatch(/^SKU[0-9]{2,}$/);
  });
  it('sorts visible business codes numerically across filtered paginated results',async()=>{
    const marker=`Thứ tự ${randomUUID()}`;
    const created:Row[]=[];
    try{
      // Insert out of sequence to distinguish code order from creation time and UUIDs.
      for(const code of ['LSP100','LSP98','LSP101','LSP99'])created.push(await db.insert('categories',{code,name:`${marker} ${code}`,status:'ACTIVE'}));
      const search=encodeURIComponent(marker);
      const first=await endpoint('GET',`/admin/categories?search=${search}&sortBy=code&sortOrder=asc&limit=2&page=1`);
      const second=await endpoint('GET',`/admin/categories?search=${search}&sortBy=code&sortOrder=asc&limit=2&page=2`);
      expect(first.status).toBe(200);expect(second.status).toBe(200);
      expect(first.body.data.map((row:Row)=>row.code)).toEqual(['LSP98','LSP99']);
      expect(second.body.data.map((row:Row)=>row.code)).toEqual(['LSP100','LSP101']);
      expect(first.body.meta.total).toBe(4);expect(first.body.meta.totalPages).toBe(2);
      const descending=await endpoint('GET',`/admin/categories?search=${search}&sortBy=code&sortOrder=desc`);
      expect(descending.status).toBe(200);
      expect(descending.body.data.map((row:Row)=>row.code)).toEqual(['LSP101','LSP100','LSP99','LSP98']);
    }finally{
      await db.query('DELETE FROM categories WHERE id=ANY($1::uuid[])',[created.map(row=>row.id)]);
    }
  });
  it('accepts visible-code sorting for every admin list and nested SKU/order table',async()=>{
    const lists:[string,string][]=[
      ...['accounts','brands','categories','customers','employees','products','suppliers','promotions','banners'].map(path=>[`/admin/${path}`,'code'] as [string,string]),
      ['/admin/orders','orderCode'],['/admin/invoices','invoiceCode'],['/admin/goods-receipts','receiptCode'],
      ['/admin/inventory-adjustments','adjustmentCode'],['/admin/inventory/balances','sku'],
      [`/admin/products/${product.id}/variants`,'sku'],[`/admin/suppliers/${supplier.id}/variants`,'sku'],
      [`/admin/customers/${customerId}/orders`,'orderCode'],
    ];
    const collator=new Intl.Collator('en',{numeric:true});
    for(const [path,field] of lists){
      const response=await endpoint('GET',`${path}?sortBy=${field}&sortOrder=asc`);
      expect({path,status:response.status}).toEqual({path,status:200});
      const codes=response.body.data.map((row:Row)=>String(row[field]));
      expect(codes).toEqual([...codes].sort(collator.compare));
    }
  });
  it('serializes the final voucher redemption and releases it when a pending order is cancelled',async()=>{
    const p=await data('POST','/admin/promotions',{type:'VOUCHER',name:'Voucher cạnh tranh',description:null,startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+86400000).toISOString(),status:'ACTIVE'});
    const voucher=await data('POST',`/admin/promotions/${p.id}/vouchers`,{code:'VC02',discountPercent:'1.00',minOrderAmount:'0',maxDiscountAmount:null,maxUses:1,perCustomerLimit:1,status:'ACTIVE'});
    const a={items:[{variantId:secondVariant.id,quantity:1}],addressId:address.id,paymentMethod:'COD',voucherCode:voucher.code};
    const b={...a,addressId:secondAddress.id};
    const qa=await data('POST','/me/checkout/quote',a,customerToken),qb=await data('POST','/me/checkout/quote',b,secondToken);
    const results=await Promise.all([endpoint('POST','/me/orders',{...a,quoteToken:qa.quoteToken},customerToken,randomUUID()),endpoint('POST','/me/orders',{...b,quoteToken:qb.quoteToken},secondToken,randomUUID())]);
    expect(results.map(r=>r.status).sort()).toEqual([201,409]);
    const winner=results.find(r=>r.status===201)!.body.data,winnerToken=winner.customerId===customerId?customerToken:secondToken;
    await data('POST',`/me/orders/${winner.id}/cancel`,{version:winner.version,reason:'Giải phóng lượt voucher'},winnerToken);
    const index=results[0].status===409?0:1,body=index===0?a:b,quote=index===0?qa:qb,token=index===0?customerToken:secondToken;
    const retried=await data('POST','/me/orders',{...body,quoteToken:quote.quoteToken},token,randomUUID());expect(retried.status).toBe('PENDING_CONFIRMATION');
    await data('POST',`/me/orders/${retried.id}/cancel`,{version:retried.version,reason:'Kết thúc kiểm chứng'},token);
  });
  it('requires a fresh quote after the delivery address changes',async()=>{
    const input={items:[{variantId:secondVariant.id,quantity:1}],addressId:address.id,paymentMethod:'COD'};
    const quote=await data('POST','/me/checkout/quote',input,customerToken);
    address=await data('PATCH',`/me/addresses/${address.id}`,{recipientName:'Người nhận mới',recipientPhone:'0900000001',addressLine:'Địa chỉ sau báo giá',provinceName:'Tỉnh mới',wardName:'Phường mới',isDefault:true,version:address.version},customerToken);
    const rejected=await endpoint('POST','/me/orders',{...input,quoteToken:quote.quoteToken},customerToken,randomUUID());
    expect(rejected.status).toBe(409);expect(rejected.body.error.code).toBe('QUOTE_CHANGED');
    const refreshed=await data('POST','/me/checkout/quote',input,customerToken);
    const created=await data('POST','/me/orders',{...input,quoteToken:refreshed.quoteToken},customerToken,randomUUID());
    expect(created.addressLine).toBe('Địa chỉ sau báo giá');
    await data('POST',`/me/orders/${created.id}/cancel`,{version:created.version,reason:'Kết thúc kiểm chứng báo giá'},customerToken);
  });
  it('validates image contents and stores an actual upload',async()=>{
    const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM1sAAAAASUVORK5CYII=','base64');
    const result=await request(app.getHttpServer()).post('/api/v1/admin/media').set('Authorization',`Bearer ${adminToken}`).attach('file',image,{filename:'upload-check.png',contentType:'image/png'});
    expect(result.status).toBe(201);expect(result.body.data.mimeType).toBe('image/png');expect(result.body.data.url).toMatch(/\/media\/[a-f0-9-]+\.png$/);
    uploadedFiles.push(new URL(result.body.data.url).pathname.split('/').pop()!);
    const mediaId=result.body.data.id,url=result.body.data.url;
    const currentProduct=await data('GET',`/admin/products/${product.id}`),currentBrand=await data('GET',`/admin/brands/${brand.id}`);
    const selectedProduct=await data('PUT',`/admin/products/${product.id}/thumbnail`,{mediaId,version:currentProduct.version});
    const selectedBrand=await data('PUT',`/admin/brands/${brand.id}/thumbnail`,{mediaId,version:currentBrand.version});
    expect(selectedProduct.thumbnailUrl).toBe(url);expect(selectedBrand.thumbnailUrl).toBe(url);
    expect((await data('GET',`/products/${product.id}`,undefined,'')).thumbnailUrl).toBe(url);
    const publicBrands=await endpoint('GET','/brands',undefined,'');expect(publicBrands.body.data.find((row:Row)=>row.id===brand.id).thumbnailUrl).toBe(url);
    expect((await endpoint('PUT',`/admin/products/${product.id}/thumbnail`,{mediaId,version:currentProduct.version})).status).toBe(409);
    expect((await endpoint('PUT',`/admin/brands/${brand.id}/thumbnail`,{mediaId:randomUUID(),version:selectedBrand.version})).status).toBe(404);
    expect((await endpoint('PUT',`/admin/products/${product.id}/thumbnail`,{mediaId,version:selectedProduct.version},customerToken)).status).toBe(403);
    expect((await endpoint('PUT',`/admin/products/${product.id}/thumbnail`,{mediaId,version:selectedProduct.version,url:'https://example.test/forged.png'})).status).toBe(400);
    const imageResponse=await request(app.getHttpServer()).get(new URL(url).pathname);expect(imageResponse.status).toBe(200);expect(imageResponse.headers['content-type']).toContain('image/png');
    const cleared=await data('PUT',`/admin/brands/${brand.id}/thumbnail`,{mediaId:null,version:selectedBrand.version});expect(cleared.thumbnailMediaId).toBeNull();expect(cleared.thumbnailUrl).toBeNull();
    const createdBrand=await data('POST','/admin/brands',{name:`Ảnh thương hiệu ${name}`,description:null,status:'ACTIVE',thumbnailMediaId:mediaId});expect(createdBrand.thumbnailUrl).toBe(url);
    const filtered=await endpoint('GET',`/admin/products?search=SKU01`);expect(filtered.status).toBe(200);expect(filtered.body.data.some((row:Row)=>row.id===product.id)).toBe(true);
    expect((await endpoint('GET','/products?minPrice=1&inStock=true',undefined,'')).status).toBe(200);
    const invalid=await request(app.getHttpServer()).post('/api/v1/admin/media').set('Authorization',`Bearer ${adminToken}`).attach('file',Buffer.from('<svg></svg>'),{filename:'not-an-image.png',contentType:'image/png'});
    expect(invalid.status).toBe(400);
  });
  it('enforces one promotion type in HTTP, direct SQL and concurrent edits',async()=>{
    const header={name:'Kiểm tra một loại ưu đãi',description:null,startsAt:new Date().toISOString(),endsAt:new Date(Date.now()+86400000).toISOString(),status:'DRAFT'};
    expect((await endpoint('POST','/admin/promotions',header)).status).toBe(400);
    expect((await endpoint('POST','/admin/promotions',{...header,type:'ALL'})).status).toBe(400);
    const p=await data('POST','/admin/promotions',{...header,type:'PRODUCT'});
    expect(p).toMatchObject({type:'PRODUCT',hasConditions:false});
    const productInput={productId:product.id,variantId:null,discountPercent:'10',minQuantity:1,maxDiscountAmount:null};
    expect((await endpoint('POST',`/admin/promotions/${p.id}/order-rules`,{minOrderAmount:'0',discountPercent:'10',maxDiscountAmount:null})).status).toBe(409);
    const empty=await data('PATCH',`/admin/promotions/${p.id}`,{...header,type:'VOUCHER',version:p.version});
    await data('POST',`/admin/promotions/${p.id}/vouchers`,{discountPercent:'10',minOrderAmount:'0',maxDiscountAmount:null,maxUses:1,perCustomerLimit:1,status:'ACTIVE'});
    expect((await data('GET',`/admin/promotions/${p.id}`)).hasConditions).toBe(true);
    expect((await endpoint('PATCH',`/admin/promotions/${p.id}`,{...header,type:'PRODUCT',version:empty.version})).status).toBe(409);
    expect((await endpoint('POST',`/admin/promotions/${p.id}/product-rules`,productInput)).status).toBe(409);
    await expect(db.pool.query('INSERT INTO product_promotion_rules(promotion_id,product_id,discount_percent,min_quantity) VALUES($1,$2,10,1)',[p.id,product.id])).rejects.toMatchObject({code:'23503'});
    expect((await endpoint('GET','/admin/promotions?type=VOUCHER')).body.data.every((row:Row)=>row.type==='VOUCHER')).toBe(true);
    const racing=await data('POST','/admin/promotions',{...header,type:'PRODUCT'});
    const results=await Promise.all([
      endpoint('PATCH',`/admin/promotions/${racing.id}`,{...header,type:'ORDER',version:racing.version}),
      endpoint('POST',`/admin/promotions/${racing.id}/product-rules`,productInput),
    ]);
    expect([[200,409],[409,201]]).toContainEqual(results.map(r=>r.status));
    const final=await data('GET',`/admin/promotions/${racing.id}`);
    expect(final.type).toBe(results[0].status===200?'ORDER':'PRODUCT');
    await data('DELETE',`/admin/promotions/${racing.id}`);await data('DELETE',`/admin/promotions/${p.id}`);
  });
  it('combines different single-type programs, preserves snapshots and accounts vouchers at confirmation/cancellation',async()=>{
    const header={type:'PRODUCT',name:'Chương trình theo sản phẩm',description:null,startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+86400000).toISOString(),status:'ACTIVE'};
    const p=await data('POST','/admin/promotions',header);
    const orderPromotion=await data('POST','/admin/promotions',{...header,type:'ORDER'});
    const voucherPromotion=await data('POST','/admin/promotions',{...header,type:'VOUCHER'});
    const genericInput={productId:product.id,variantId:null,discountPercent:'100.00',minQuantity:0,maxDiscountAmount:'10000'};
    const generic=await data('POST',`/admin/promotions/${p.id}/product-rules`,genericInput);
    const specificInput={...genericInput,variantId:secondVariant.id,discountPercent:'20.00',minQuantity:1,maxDiscountAmount:'25000'};
    const specific=await data('POST',`/admin/promotions/${p.id}/product-rules`,specificInput);
    const orderInput={minOrderAmount:'375000',discountPercent:'10.00',maxDiscountAmount:'30000'};
    const orderRule=await data('POST',`/admin/promotions/${orderPromotion.id}/order-rules`,orderInput);
    const voucherInput={discountPercent:'10.00',minOrderAmount:'345000',maxDiscountAmount:'20000',maxUses:1,perCustomerLimit:1,status:'ACTIVE'};
    const voucher=await data('POST',`/admin/promotions/${voucherPromotion.id}/vouchers`,voucherInput);
    expect(generic.code).toMatch(/^KMSP[0-9]{2,}$/);expect(orderRule.code).toMatch(/^KMHD[0-9]{2,}$/);
    expect(generic.hasUsage).toBe(false);expect(voucher.hasUsage).toBe(false);
    expect((await endpoint('POST',`/admin/promotions/${p.id}/product-rules`,{...genericInput,minQuantity:-1})).status).toBe(400);
    expect((await endpoint('POST',`/admin/promotions/${p.id}/product-rules`,{...genericInput,discountPercent:'100.01'})).status).toBe(400);
    expect((await endpoint('POST',`/admin/promotions/${orderPromotion.id}/order-rules`,{...orderInput,maxDiscountAmount:'-1'})).status).toBe(400);
    expect((await endpoint('POST',`/admin/promotions/${voucherPromotion.id}/vouchers`,{...voucherInput,maxUses:-1})).status).toBe(400);
    expect((await endpoint('POST','/admin/promotions',{...header,startsAt:header.endsAt,endsAt:header.startsAt})).status).toBe(400);
    const filtered=await endpoint('GET',`/admin/promotions?productId=${product.id}&from=${encodeURIComponent(header.startsAt)}&to=${encodeURIComponent(header.endsAt)}`);
    expect(filtered.status).toBe(200);expect(filtered.body.data.some((item:Row)=>item.id===p.id)).toBe(true);
    const futureFrom=new Date(Date.now()+2*86400000).toISOString(),futureTo=new Date(Date.now()+3*86400000).toISOString();
    expect((await endpoint('GET',`/admin/promotions?from=${futureFrom}&to=${futureTo}`)).body.data.some((item:Row)=>item.id===p.id)).toBe(false);
    expect((await endpoint('GET',`/admin/promotions?from=${futureTo}&to=${futureFrom}`)).status).toBe(400);
    const input={items:[{variantId:secondVariant.id,quantity:2}],addressId:address.id,paymentMethod:'COD',voucherCode:voucher.code};
    const quote=await data('POST','/me/checkout/quote',input,customerToken);
    expect(quote.amounts).toEqual({subtotalAmount:'400000',productDiscountAmount:'25000',orderDiscountAmount:'30000',voucherDiscountAmount:'20000',shippingFee:'30000',totalAmount:'355000'});
    expect((quote.items as Row[])[0].productPromotionRuleId).toBe(specific.id);
    expect((quote.discounts as Row[]).filter(item=>item.scope==='PRODUCT')).toHaveLength(1);
    expect(new Set((quote.discounts as Row[]).map(item=>item.promotionId)).size).toBe(3);
    const placedBody={...input,quoteToken:quote.quoteToken},placementKey=randomUUID();
    let placed=await data('POST','/me/orders',placedBody,customerToken,placementKey);
    expect((await data('POST','/me/orders',placedBody,customerToken,placementKey)).id).toBe(placed.id);
    const readVoucher=async()=>((await endpoint('GET',`/admin/promotions/${voucherPromotion.id}/vouchers?search=${voucher.code}`)).body.data[0] as Row);
    expect(await readVoucher()).toMatchObject({usedCount:0,reservedCount:1,hasUsage:true});
    const confirmKey=randomUUID(),confirmBody={version:placed.version};
    placed=await data('POST',`/admin/orders/${placed.id}/confirm`,confirmBody,adminToken,confirmKey);
    expect(await readVoucher()).toMatchObject({usedCount:1,reservedCount:0});
    expect((await endpoint('PATCH',`/admin/promotions/${voucherPromotion.id}/vouchers/${voucher.id}`,{...voucherInput,maxUses:0,version:voucher.version})).status).toBe(409);
    expect((await endpoint('PATCH',`/admin/promotions/${voucherPromotion.id}/vouchers/${voucher.id}`,{...voucherInput,perCustomerLimit:0,version:voucher.version})).status).toBe(409);
    expect((await endpoint('PATCH',`/admin/promotions/${p.id}/product-rules/${specific.id}`,{...specificInput,variantId:variant.id,version:specific.version})).status).toBe(409);
    await data('POST',`/admin/orders/${placed.id}/confirm`,confirmBody,adminToken,confirmKey);
    expect(await readVoucher()).toMatchObject({usedCount:1,reservedCount:0});
    const snapshot=JSON.stringify(placed.amounts),cancelKey=randomUUID(),cancelBody={version:placed.version,reason:'Kiểm tra hoàn lượt đúng một lần'};
    placed=await data('POST',`/admin/orders/${placed.id}/cancel`,cancelBody,adminToken,cancelKey);
    await data('POST',`/admin/orders/${placed.id}/cancel`,cancelBody,adminToken,cancelKey);
    expect(await readVoucher()).toMatchObject({usedCount:0,reservedCount:0,hasUsage:true});
    await data('PATCH',`/admin/promotions/${p.id}/product-rules/${specific.id}`,{...specificInput,discountPercent:'30',maxDiscountAmount:'20000',version:specific.version});
    expect((await endpoint('DELETE',`/admin/promotions/${p.id}/product-rules/${specific.id}`)).status).toBe(409);
    await data('PATCH',`/admin/promotions/${p.id}/product-rules/${generic.id}`,{...genericInput,minQuantity:3,version:generic.version});
    expect((await endpoint('DELETE',`/admin/promotions/${p.id}/product-rules/${generic.id}`)).status).toBe(204);
    const changedVoucherInput={...voucherInput,discountPercent:'20',maxDiscountAmount:'10000'};
    const changedVoucher=await data('PATCH',`/admin/promotions/${voucherPromotion.id}/vouchers/${voucher.id}`,{...changedVoucherInput,version:voucher.version});
    const newQuote=await data('POST','/me/checkout/quote',input,customerToken);
    expect((newQuote.amounts as Row).productDiscountAmount).toBe('20000');expect((newQuote.amounts as Row).voucherDiscountAmount).toBe('10000');
    await data('PATCH',`/admin/promotions/${voucherPromotion.id}/vouchers/${voucher.id}`,{...changedVoucherInput,status:'INACTIVE',version:changedVoucher.version});
    expect((await endpoint('POST','/me/checkout/quote',input,customerToken)).body.error.code).toBe('VOUCHER_INVALID');
    const ended=await data('PATCH',`/admin/promotions/${p.id}`,{...header,name:'Tên thay đổi sau khi áp dụng',status:'ENDED',version:p.version});
    expect((await endpoint('PATCH',`/admin/promotions/${p.id}`,{...header,status:'ACTIVE',version:ended.version})).status).toBe(409);
    expect((await endpoint('DELETE',`/admin/promotions/${p.id}`)).status).toBe(409);
    await data('PATCH',`/admin/promotions/${orderPromotion.id}`,{...header,type:'ORDER',status:'ENDED',version:orderPromotion.version});
    await data('PATCH',`/admin/promotions/${voucherPromotion.id}`,{...header,type:'VOUCHER',status:'ENDED',version:voucherPromotion.version});
    const historical=await data('GET',`/me/orders/${placed.id}`,undefined,customerToken);
    expect(JSON.stringify(historical.amounts)).toBe(snapshot);
    expect((historical.discounts as Row[]).find(item=>item.promotionId===p.id)?.promotionName).toBe(header.name);
    const unused=await data('POST','/admin/promotions',{...header,type:'VOUCHER'});
    const unavailable=await data('POST',`/admin/promotions/${unused.id}/vouchers`,{...voucherInput,maxUses:0,perCustomerLimit:0});
    expect((await endpoint('POST','/me/checkout/quote',{...input,voucherCode:unavailable.code},customerToken)).body.error.code).toBe('VOUCHER_LIMIT_REACHED');
    const zeroCap=await data('POST',`/admin/promotions/${unused.id}/vouchers`,{...voucherInput,minOrderAmount:'0',maxDiscountAmount:'0',maxUses:null});
    const zeroQuote=await data('POST','/me/checkout/quote',{...input,voucherCode:zeroCap.code},customerToken);
    expect((zeroQuote.amounts as Row).voucherDiscountAmount).toBe('0');
    expect((await endpoint('DELETE',`/admin/promotions/${unused.id}`)).status).toBe(409);
    await data('PATCH',`/admin/promotions/${unused.id}`,{...header,type:'VOUCHER',status:'PAUSED',version:unused.version});
    expect((await endpoint('DELETE',`/admin/promotions/${unused.id}`)).status).toBe(204);
    const lifetime=await data('POST','/admin/promotions',{...header,type:'VOUCHER'});
    const lifetimeVoucher=await data('POST',`/admin/promotions/${lifetime.id}/vouchers`,{...voucherInput,minOrderAmount:'0',maxDiscountAmount:null,maxUses:null});
    const heldInput={items:[{variantId:secondVariant.id,quantity:1}],addressId:address.id,paymentMethod:'COD',voucherCode:lifetimeVoucher.code};
    const heldQuote=await data('POST','/me/checkout/quote',heldInput,customerToken);
    const pending=await data('POST','/me/orders',{...heldInput,quoteToken:heldQuote.quoteToken},customerToken,randomUUID());
    expect((await endpoint('POST','/me/checkout/quote',heldInput,customerToken)).body.error.code).toBe('VOUCHER_LIMIT_REACHED');
    await data('POST','/me/checkout/quote',{...heldInput,addressId:secondAddress.id},secondToken);
    await data('PATCH',`/admin/promotions/${lifetime.id}`,{...header,type:'VOUCHER',status:'PAUSED',version:lifetime.version});
    const withoutVoucher={items:heldInput.items,addressId:address.id,paymentMethod:'COD',orderId:pending.id};
    const requote=await data('POST','/me/checkout/quote',withoutVoucher,customerToken);
    await data('PATCH',`/me/orders/${pending.id}`,{items:heldInput.items,addressId:address.id,paymentMethod:'COD',quoteToken:requote.quoteToken,version:pending.version},customerToken,randomUUID());
    expect((await db.one('SELECT count(*)::int AS n FROM order_discounts WHERE promotion_id=$1',[lifetime.id])).n).toBe(0);
    expect((await data('GET',`/admin/promotions/${lifetime.id}`)).hasUsage).toBe(true);
    expect((await endpoint('DELETE',`/admin/promotions/${lifetime.id}`)).status).toBe(409);
    const unfinished=await data('GET',`/me/orders/${pending.id}`,undefined,customerToken);
    await data('POST',`/me/orders/${pending.id}/cancel`,{version:unfinished.version,reason:'Kết thúc ca kiểm thử'},customerToken,randomUUID());
  });

  it('supports isolated customer HttpOnly cookies, origin checks, rotation and logout without exposing refresh tokens',async()=>{
    const origin='http://localhost:5174';if(!settings.origins.includes(origin))settings.origins.push(origin);
    await data('POST','/auth/customer/register',{fullName:'Khách kiểm tra cookie',username:'integration_cookie',email:`cookie-${name}@example.test`,phone:'0900000011',password},'');
    const login=await endpoint('POST','/auth/customer/login',{identifier:'integration_cookie',password,sessionTransport:'COOKIE'},'').set('Origin',origin);
    expect(login.status).toBe(200);expect(login.body.data.refreshToken).toBeUndefined();
    const cookie=String(login.headers['set-cookie'][0]);
    expect(cookie).toContain('haloraCustomerRefresh=');expect(cookie).toContain('HttpOnly');expect(cookie).toContain('SameSite=Lax');expect(cookie).toContain('Path=/api/v1/auth/customer');
    const pair=cookie.split(';')[0];
    for(const action of ['login','refresh','logout']){
      const body=action==='login'?{identifier:'integration_cookie',password,sessionTransport:'COOKIE'}:{sessionTransport:'COOKIE'};
      expect((await endpoint('POST',`/auth/customer/${action}`,body,'').set('Cookie',pair).set('Origin','https://untrusted.example')).status).toBe(403);
      expect((await endpoint('POST',`/auth/customer/${action}`,body,'').set('Cookie',pair).set('Origin',origin).set('Sec-Fetch-Site','cross-site')).status).toBe(403);
    }
    expect((await endpoint('POST','/auth/customer/refresh',{sessionTransport:'COOKIE'},'').set('Cookie',staffCookie).set('Origin',origin)).status).toBe(401);
    const rotated=await endpoint('POST','/auth/customer/refresh',{sessionTransport:'COOKIE'},'').set('Cookie',pair).set('Origin',origin);
    expect(rotated.status).toBe(200);expect(rotated.body.data.refreshToken).toBeUndefined();
    const current=String(rotated.headers['set-cookie'][0]).split(';')[0];expect(current).not.toBe(pair);
    expect((await endpoint('GET','/me/profile',undefined,rotated.body.data.accessToken)).status).toBe(200);
    expect((await endpoint('GET','/admin/accounts',undefined,rotated.body.data.accessToken)).status).toBe(403);
    const logout=await endpoint('POST','/auth/customer/logout',{sessionTransport:'COOKIE'},'').set('Cookie',current).set('Origin',origin);
    expect(logout.status).toBe(200);expect(String(logout.headers['set-cookie'][0])).toContain('Expires=Thu, 01 Jan 1970');
    expect((await endpoint('GET','/me/profile',undefined,rotated.body.data.accessToken)).status).toBe(401);
    expect((await endpoint('POST','/auth/customer/refresh',{sessionTransport:'COOKIE'},'').set('Cookie',current).set('Origin',origin)).status).toBe(401);
  });

  it('rotates refresh tokens, revokes replays and rejects staff cookie requests from other origins',async()=>{
    const refreshed=await endpoint('POST','/auth/staff/refresh',undefined,'').set('Cookie',staffCookie).set('Origin','http://localhost:5173');expect(refreshed.status).toBe(200);
    expect((await endpoint('POST','/auth/staff/refresh',undefined,'').set('Cookie',staffCookie).set('Origin','https://untrusted.example')).status).toBe(403);
    const login=await data('POST','/auth/customer/login',{identifier:'integration_customer2',password},'');
    const next=await data('POST','/auth/customer/refresh',{refreshToken:login.refreshToken},'');
    expect(next.refreshToken).not.toBe(login.refreshToken);
    expect((await endpoint('POST','/auth/customer/refresh',{refreshToken:login.refreshToken},'')).status).toBe(401);
    expect((await endpoint('GET','/auth/me',undefined,String(next.accessToken))).status).toBe(401);
  });
  (process.env.MAILPIT_TEST_URL?it:it.skip)('sends and consumes a one-time reset link through real Mailpit SMTP',async()=>{
    const email=`integration_customer1-${name}@example.test`;
    expect((await endpoint('POST','/auth/customer/forgot-password',{email},'')).status).toBe(200);
    const messages=await (await fetch(`${process.env.MAILPIT_TEST_URL}/api/v1/messages`)).json() as {messages:{ID:string;To:{Address:string}[]}[]};
    const entry=messages.messages.find(m=>m.To.some(to=>to.Address===email));expect(entry).toBeDefined();
    const message=await (await fetch(`${process.env.MAILPIT_TEST_URL}/api/v1/message/${entry!.ID}`)).json() as {Text:string};
    const match=message.Text.match(/https?:\/\/[^\s]+\/reset-password\?token=([^\s]+)/);expect(match).not.toBeNull();
    const token=decodeURIComponent(match![1]),nextPassword=randomUUID()+'X1!';
    expect((await endpoint('POST','/auth/customer/reset-password',{token,newPassword:nextPassword},'')).status).toBe(200);
    expect((await endpoint('POST','/auth/customer/reset-password',{token,newPassword:nextPassword},'')).status).toBe(400);
    expect((await endpoint('GET','/auth/me',undefined,customerToken)).status).toBe(401);
    expect((await endpoint('POST','/auth/customer/login',{identifier:'integration_customer1',password:nextPassword},'')).status).toBe(200);
  });
  (process.env.HALORA_BROWSER_TEST==='true'?it:it.skip)('shops through the real customer web, preserves cookie sessions across tabs and supports account/address/order actions',async()=>{
    const serverAddress=app.getHttpServer().address() as {port:number};
    const origin='http://127.0.0.1:5176';settings.origins.push(origin);
    const smtp=await startSmtpCapture();
    const previousMail={host:process.env.SMTP_HOST,port:process.env.SMTP_PORT,reset:process.env.CUSTOMER_RESET_URL};
    process.env.SMTP_HOST='127.0.0.1';process.env.SMTP_PORT=String(smtp.port);process.env.CUSTOMER_RESET_URL=`${origin}/reset-password`;
    const item=await data('POST','/admin/products',{name:'Mỹ phẩm kiểm tra website',slug:`web-${name}`,categoryId:category.id,brandId:brand.id,description:'Thông tin sản phẩm kiểm tra website',ingredients:'Thành phần kiểm chứng',benefits:'Công dụng kiểm chứng',isFeatured:true,status:'ACTIVE'});
    const sku=await data('POST',`/admin/products/${item.id}/variants`,{...variantInput,sku:undefined,name:'Phiên bản website'});
    const receipt=await data('POST','/admin/inventory-adjustments',{reason:'Tồn đầu cho kiểm thử web',items:[{variantId:sku.id,quantityDelta:20}]});
    await data('POST',`/admin/inventory-adjustments/${receipt.id}/post`,{version:receipt.version},adminToken,randomUUID());
    const promotion=await data('POST','/admin/promotions',{type:'VOUCHER',name:'Ưu đãi kiểm tra website',description:null,startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+86400000).toISOString(),status:'ACTIVE'});
    const voucher=await data('POST',`/admin/promotions/${promotion.id}/vouchers`,{discountPercent:'5.00',minOrderAmount:'0',maxDiscountAmount:null,maxUses:5,perCustomerLimit:5,status:'ACTIVE'});
    const vite=resolve(dirname(require.resolve('vite/package.json',{paths:[resolve(root,'frontend/storefront')]})),'bin/vite.js');
    const server=spawn(process.execPath,[vite,'--host','127.0.0.1','--port','5176','--strictPort'],{cwd:resolve(root,'frontend/storefront'),env:{...process.env,API_PROXY_TARGET:`http://127.0.0.1:${serverAddress.port}`},stdio:'ignore',windowsHide:true});
    const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:process.platform==='win32'?{channel:'chrome'}:{})});
    try{
      for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(ok=>setTimeout(ok,100));}
      const context=await browser.newContext();const page=await context.newPage();const errors:string[]=[];page.on('pageerror',e=>{errors.push(e.message);console.error('Storefront browser error: '+e.message);});
      const loginName='integration_web';
      await page.goto(`${origin}/register`);
      await page.getByLabel('Họ và tên',{exact:true}).fill('Khách mua qua website');
      await page.getByLabel('Tên đăng nhập',{exact:true}).fill(loginName);
      await page.getByLabel('Số điện thoại',{exact:true}).fill('0900000033');
      await page.getByLabel(/^(Email|Địa chỉ Email)$/).fill(`web-${name}@example.test`);
      await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
      await page.getByRole('button',{name:'Đăng ký tài khoản',exact:true}).click();
      await page.getByRole('heading',{name:'Tài khoản của tôi',exact:true}).waitFor();
      const cookies=await context.cookies();expect(cookies.find(c=>c.name==='haloraCustomerRefresh')).toMatchObject({httpOnly:true,sameSite:'Lax',path:'/api/v1/auth/customer'});
      expect(await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length}))).toEqual({local:0,session:0});
      const second=await context.newPage();
      await Promise.all([page.reload(),second.goto(`${origin}/account`)]);
      await Promise.all([page.getByRole('heading',{name:'Tài khoản của tôi',exact:true}).waitFor(),second.getByRole('heading',{name:'Tài khoản của tôi',exact:true}).waitFor()]);
      await second.close();
      await page.goto(`${origin}/account/addresses/new`);
      async function fillAddress(recipient:string){
        await page.getByLabel('Tên người nhận',{exact:true}).fill(recipient);
        await page.getByLabel('Số điện thoại',{exact:true}).fill('0900000033');
        await page.getByLabel('Số nhà, tên đường',{exact:true}).fill('12 Đường kiểm chứng');
        await page.getByLabel('Tỉnh/Thành phố',{exact:true}).fill('Thành phố Hồ Chí Minh');
        await page.getByLabel('Phường/Xã',{exact:true}).fill('Phường kiểm chứng');
      }
      await fillAddress('Người nhận website');await page.getByLabel('Đặt làm địa chỉ mặc định').check();
      await page.getByRole('button',{name:'Lưu địa chỉ',exact:true}).click();
      await page.getByRole('heading',{name:'Sổ địa chỉ nhận hàng',exact:true}).waitFor();
      await page.getByRole('link',{name:'Chỉnh sửa',exact:true}).click();
      await page.getByLabel('Số nhà, tên đường',{exact:true}).fill('34 Đường đã chỉnh sửa');
      await page.getByRole('button',{name:'Lưu địa chỉ',exact:true}).click();await page.getByText('34 Đường đã chỉnh sửa',{exact:false}).waitFor();
      await page.getByRole('link',{name:'Thêm địa chỉ',exact:true}).click();await fillAddress('Địa chỉ tạm kiểm tra xóa');
      await page.getByRole('button',{name:'Lưu địa chỉ',exact:true}).click();
      const temp=page.getByRole('article').filter({has:page.getByRole('heading',{name:'Địa chỉ tạm kiểm tra xóa',exact:true})});await temp.waitFor();
      page.once('dialog',d=>void d.accept());await temp.getByRole('button',{name:'Xóa',exact:true}).click();await temp.waitFor({state:'detached'});
      await page.goto(`${origin}/products?search=${encodeURIComponent('Mỹ phẩm kiểm tra website')}`);
      await page.getByRole('heading',{name:'Mỹ phẩm kiểm tra website',exact:true}).click();
      await page.getByRole('heading',{name:'Mỹ phẩm kiểm tra website',exact:true}).waitFor();
      await page.getByLabel('Số lượng',{exact:true}).fill('2');
      await page.getByRole('button',{name:'Thêm vào giỏ hàng',exact:true}).click();await page.getByRole('status').filter({hasText:'Đã thêm sản phẩm'}).waitFor();
      await page.goto(`${origin}/cart`);await page.getByRole('heading',{name:'Giỏ hàng của bạn',exact:true}).waitFor();
      await page.getByLabel('Chọn tất cả',{exact:true}).check();
      await page.getByRole('button',{name:'Tăng số lượng Mỹ phẩm kiểm tra website',exact:true}).click();
      await page.getByRole('button',{name:'Giảm số lượng Mỹ phẩm kiểm tra website',exact:true}).click();
      await page.getByRole('button',{name:'Tiến hành thanh toán',exact:true}).click();
      await page.getByRole('heading',{name:'Thanh toán đơn hàng',exact:true}).waitFor();
      await page.screenshot({path:resolve(root,'.local/storefront-checkout-integration.png'),fullPage:true});
      await page.getByLabel('Phương thức thanh toán',{exact:true}).selectOption('BANK_TRANSFER');
      await page.getByLabel('Mã voucher',{exact:true}).fill(String(voucher.code));
      await page.getByRole('button',{name:'Áp dụng',exact:true}).click();
      await page.getByLabel('Ghi chú cho đơn hàng',{exact:true}).fill('Ghi chú từ website');
      const quoteResponse=page.waitForResponse(r=>r.url().endsWith('/checkout/quote')&&r.request().method()==='POST');
      await page.getByRole('button',{name:/^(Lấy báo giá|Cập nhật báo giá)$/}).click();expect((await quoteResponse).status()).toBe(200);
      await page.getByLabel('Ghi chú cho đơn hàng',{exact:true}).fill('Ghi chú từ website đã xác nhận');
      expect(await page.getByRole('button',{name:'Xác nhận đặt hàng',exact:true}).isDisabled()).toBe(true);
      await page.getByRole('button',{name:/^(Lấy báo giá|Cập nhật báo giá)$/}).click();
      await page.getByRole('button',{name:'Xác nhận đặt hàng',exact:true}).click();
      await page.getByRole('heading',{name:'Chi tiết đơn hàng',exact:true}).waitFor();
      const firstOrder=page.url().split('/').pop()!;
      const stored=await db.one('SELECT status,payment_method,note FROM orders WHERE id=$1',[firstOrder]);expect(stored).toMatchObject({status:'PENDING_CONFIRMATION',paymentMethod:'BANK_TRANSFER',note:'Ghi chú từ website đã xác nhận'});
      expect((await db.one('SELECT count(*)::int AS n FROM order_items WHERE order_id=$1',[firstOrder])).n).toBe(1);
      await page.getByRole('button',{name:'Hủy đơn hàng',exact:true}).click();await page.getByLabel('Lý do hủy',{exact:true}).fill('Hủy từ trình duyệt');
      await page.getByRole('button',{name:'Xác nhận hủy đơn',exact:true}).click();
      await page.getByText('Lý do hủy: Hủy từ trình duyệt',{exact:true}).waitFor();
      expect((await db.one('SELECT status FROM orders WHERE id=$1',[firstOrder])).status).toBe('CANCELLED');
      await page.goto(`${origin}/products/${item.id}`);await page.getByRole('button',{name:'Thêm vào giỏ hàng',exact:true}).click();await page.getByRole('status').filter({hasText:'Đã thêm sản phẩm'}).waitFor();
      await page.goto(`${origin}/checkout`);await page.getByRole('button',{name:/^(Lấy báo giá|Cập nhật báo giá)$/}).click();await page.getByRole('button',{name:'Xác nhận đặt hàng',exact:true}).click();
      await page.getByRole('heading',{name:'Chi tiết đơn hàng',exact:true}).waitFor();
      const secondOrder=page.url().split('/').pop()!;expect((await db.one('SELECT payment_method FROM orders WHERE id=$1',[secondOrder])).paymentMethod).toBe('COD');
      await page.setViewportSize({width:390,height:844});await page.goto(origin);await page.getByRole('heading',{name:'Sản phẩm nổi bật',exact:true}).waitFor();
      await page.locator('.brand-list .brand-card').first().waitFor();
      await page.screenshot({path:resolve(root,'.local/storefront-mobile-integration.png'),fullPage:true});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
      await page.setViewportSize({width:1440,height:1000});await page.goto(`${origin}/products`);await page.getByRole('heading',{name:'Khám phá mỹ phẩm',exact:true}).waitFor();
      await page.screenshot({path:resolve(root,'.local/storefront-desktop-integration.png'),fullPage:true});
      await page.goto(`${origin}/account/profile`);await page.getByLabel('Họ và tên',{exact:true}).fill('Khách website đã cập nhật');await page.getByRole('button',{name:'Lưu thay đổi',exact:true}).click();await page.getByText('Đã cập nhật thông tin cá nhân.',{exact:true}).waitFor();
      await page.reload();await page.waitForFunction(()=>document.querySelector<HTMLInputElement>('input[name="fullName"]')?.value==='Khách website đã cập nhật');
      await page.goto(`${origin}/account/change-password`);await page.getByLabel('Mật khẩu hiện tại',{exact:true}).fill(password);await page.getByLabel('Mật khẩu mới',{exact:true}).fill(password+'new');await page.getByLabel('Xác nhận mật khẩu mới',{exact:true}).fill(password+'new');await page.getByRole('button',{name:'Lưu mật khẩu mới',exact:true}).click();
      await page.getByRole('heading',{name:'Đăng nhập tài khoản',exact:true}).waitFor();await page.getByLabel('Tên đăng nhập hoặc email',{exact:true}).fill(loginName);await page.getByLabel('Mật khẩu',{exact:true}).fill(password+'new');await page.getByRole('button',{name:'Đăng nhập vào Halora',exact:true}).click();await page.getByRole('heading',{name:'Đổi mật khẩu',exact:true}).waitFor();
      await page.goto(`${origin}/account`);await page.getByRole('button',{name:'Đăng xuất tài khoản',exact:true}).click();await page.getByRole('heading',{name:'Đăng nhập tài khoản',exact:true}).waitFor();
      await page.goto(`${origin}/orders`);await page.getByRole('heading',{name:'Đăng nhập tài khoản',exact:true}).waitFor();
      await page.goto(`${origin}/forgot-password`);await page.getByLabel(/^(Email|Địa chỉ Email)$/).fill(`web-${name}@example.test`);
      await page.getByRole('button',{name:'Gửi liên kết khôi phục',exact:true}).click();await page.getByRole('status').filter({hasText:'Nếu email hợp lệ'}).waitFor();
      expect(smtp.messages.length).toBe(1);
      const link=smtpText(smtp.messages[0]).match(/http:\/\/127\.0\.0\.1:5176\/reset-password\?token=[A-Za-z0-9_-]+/)?.[0];expect(link).toBeDefined();
      await page.goto(link!);await page.getByLabel('Mật khẩu mới',{exact:true}).fill(password+'reset');await page.getByRole('button',{name:'Cập nhật mật khẩu mới',exact:true}).click();
      await page.getByRole('status').filter({hasText:'Mật khẩu đã được cập nhật'}).waitFor();
      expect((await endpoint('POST','/auth/customer/reset-password',{token:new URL(link!).searchParams.get('token'),newPassword:password+'reset'},'')).status).toBe(400);
      await page.goto(`${origin}/login`);await page.getByLabel('Tên đăng nhập hoặc email',{exact:true}).fill(loginName);await page.getByLabel('Mật khẩu',{exact:true}).fill(password+'reset');await page.getByRole('button',{name:'Đăng nhập vào Halora',exact:true}).click();await page.getByRole('heading',{name:'Tài khoản của tôi',exact:true}).waitFor();
      expect(errors).toEqual([]);
    }finally{
      await browser.close();server.kill();await smtp.close();
      for(const [key,value] of Object.entries({SMTP_HOST:previousMail.host,SMTP_PORT:previousMail.port,CUSTOMER_RESET_URL:previousMail.reset})) { if(value===undefined)delete process.env[key];else process.env[key]=value; }
    }
  },150000);

  it('provisions customer and staff accounts atomically with fixed roles and realm-specific access',async()=>{
    const roles=await data('GET','/admin/roles') as unknown as Row[];
    const sales=roles.find(role=>role.code==='SALES')!,customerRole=roles.find(role=>role.code==='CUSTOMER')!;
    const input={realm:'CUSTOMER',username:'provision_customer',email:'provision-customer@example.test',password,fullName:'Khách hàng được cấp',phone:'0900000031'};
    const customer=await data('POST','/admin/accounts',input);
    expect(customer).toMatchObject({realm:'CUSTOMER',status:'ACTIVE',employeeId:null,roleIds:[customerRole.id]});
    expect(customer.customerId).toBeTruthy();expect(customer.code).toMatch(/^TK[0-9]{2,}$/);
    expect(customer).not.toHaveProperty('password');expect(customer).not.toHaveProperty('passwordHash');
    expect((await db.one('SELECT code FROM customers WHERE id=$1',[customer.customerId])).code).toMatch(/^KH[0-9]{2,}$/);
    const login=await data('POST','/auth/customer/login',{identifier:input.username,password},'');
    expect((await data('GET','/me/cart',undefined,String(login.accessToken))).items).toEqual([]);
    expect((await endpoint('POST','/auth/staff/login',{identifier:input.username,password},'')).status).toBe(401);
    const staff=await data('POST','/admin/accounts',{...input,realm:'STAFF',username:'provision_staff',email:'provision-staff@example.test',roleIds:[sales.id]});
    expect(staff).toMatchObject({realm:'STAFF',customerId:null,roleIds:[sales.id]});
    const profile=await data('GET',`/admin/employees/${staff.employeeId}`);expect(profile).toMatchObject({fullName:input.fullName,phone:input.phone,position:'',accountId:staff.id,roleIds:[sales.id]});
    const staffLogin=await data('POST','/auth/staff/login',{identifier:'provision_staff',password},'');
    expect((await endpoint('GET','/admin/orders',undefined,String(staffLogin.accessToken))).status).toBe(200);
    expect((await endpoint('POST','/admin/accounts',{...input,username:'forbidden_account',email:'forbidden@example.test'},String(login.accessToken))).status).toBe(403);
    expect((await endpoint('POST','/admin/accounts',{...input,realm:'STAFF',username:'forbidden_account',email:'forbidden@example.test',position:'Bán hàng'},String(staffLogin.accessToken))).status).toBe(403);
    expect((await endpoint('POST','/admin/accounts',{...input,username:'injected_roles',email:'injected@example.test',roleIds:[sales.id]})).status).toBe(400);
    expect((await endpoint('POST','/admin/accounts',{...input,username:'missing_profile',email:'missing@example.test',phone:undefined})).status).toBe(400);
    expect((await endpoint('POST','/admin/accounts',{...input,realm:'STAFF',username:'customer_role',email:'badrole@example.test',position:'Bán hàng',roleIds:[customerRole.id]})).status).toBe(400);
    expect((await endpoint('POST','/admin/accounts',{...input,username:'duplicate_email'})).status).toBe(409);
    expect((await endpoint('POST','/admin/accounts',{...input,email:'duplicate-username@example.test'})).status).toBe(409);
    expect((await db.one('SELECT count(*)::integer AS count FROM accounts WHERE username IN ($1,$2,$3,$4)', ['forbidden_account','injected_roles','missing_profile','customer_role'])).count).toBe(0);
    expect((await db.one('SELECT count(*)::integer AS count FROM carts WHERE customer_id=$1',[customer.customerId])).count).toBe(1);
    expect((await db.one("SELECT count(*)::integer AS count FROM audit_logs WHERE entity_type='account' AND entity_id IN ($1,$2) AND action='CREATE_ACCOUNT'",[customer.id,staff.id])).count).toBe(2);
  });

  it('allows every active employee to provision customers while blocking staff creation, role injection and account administration',async()=>{
    const roles=await data('GET','/admin/roles') as unknown as Row[],administrator=roles.find(role=>role.code==='ADMIN')!;
    const target=await data('POST','/admin/employees',{fullName:'Nhân viên chưa có tài khoản',phone:'0900000050',email:'provision-target@example.test',status:'ACTIVE'});
    expect(target.position).toBe('');
    for(const code of ['SALES','WAREHOUSE','ACCOUNTANT','UNASSIGNED']){
      const selected=roles.find(role=>role.code===code);
      const staff=await data('POST','/admin/accounts',{realm:'STAFF',username:'issuer_'+code.toLowerCase(),email:'issuer_'+code.toLowerCase()+'@example.test',password,fullName:'Nhân viên cấp khách hàng',phone:'0900000051',position:'Nhân viên',roleIds:selected?[selected.id]:[]});
      const login=await data('POST','/auth/staff/login',{identifier:staff.username,password},'');
      const token=String(login.accessToken),input={realm:'CUSTOMER',username:'issued_'+code.toLowerCase(),email:'issued_'+code.toLowerCase()+'@example.test',password,fullName:'Khách được nhân viên cấp',phone:'0900000052'};
      const customer=await data('POST','/admin/accounts',input,token);expect(customer.realm).toBe('CUSTOMER');
      const buyer=await data('POST','/auth/customer/login',{identifier:input.username,password},'');
      expect((buyer.principal as Row).roles).toEqual(['CUSTOMER']);expect((await data('GET','/me/cart',undefined,String(buyer.accessToken))).items).toEqual([]);
      expect((await endpoint('POST','/admin/accounts',{...input,realm:'STAFF',username:'blocked_'+code,email:'blocked_'+code+'@example.test',position:'Nhân viên'},token)).status).toBe(403);
      expect((await endpoint('POST','/admin/accounts',{realm:'STAFF',employeeId:target.id,username:'linked_'+code,email:'linked_'+code+'@example.test',password},token)).status).toBe(403);
      expect((await endpoint('POST',`/admin/employees/${target.id}/account`,{username:'legacy_'+code,email:'legacy_'+code+'@example.test',password},token)).status).toBe(403);
      expect((await endpoint('POST','/admin/accounts',{...input,username:'injected_'+code,email:'injected_'+code+'@example.test',roleIds:[administrator.id]},token)).status).toBe(400);
      expect((await endpoint('POST','/admin/accounts',{...input,employeeId:target.id},token)).status).toBe(400);
      expect((await endpoint('GET','/admin/accounts',undefined,token)).status).toBe(403);
      expect((await endpoint('GET','/admin/employees',undefined,token)).status).toBe(((login.principal as Row).permissions as string[]).includes('employees.read')?200:403);
      expect((await endpoint('PUT',`/admin/accounts/${staff.id}/roles`,{roleIds:[administrator.id],version:staff.version},token)).status).toBe(403);
      expect((await endpoint('PATCH',`/admin/accounts/${customer.id}`,{status:'LOCKED',version:customer.version},token)).status).toBe(403);
      if(code==='UNASSIGNED'){
        await data('PATCH',`/admin/accounts/${staff.id}`,{status:'LOCKED',version:staff.version});
        expect((await endpoint('POST','/admin/accounts',{...input,username:'locked_issuer_customer',email:'locked-issuer-customer@example.test'},token)).status).toBe(401);
      }
    }
    expect((await data('GET',`/admin/employees/${target.id}`)).accountId).toBeNull();
    expect((await db.one("SELECT count(*)::integer AS count FROM accounts WHERE username ~ '^(blocked|linked|legacy|injected)_' OR username='locked_issuer_customer'")).count).toBe(0);
  });

  it('serializes account provisioning for an existing employee and preserves profiles and prior roles',async()=>{
    const roles=await data('GET','/admin/roles') as unknown as Row[],warehouse=roles.find(role=>role.code==='WAREHOUSE')!;
    const employee=await data('POST','/admin/employees',{fullName:'Nhân viên có hồ sơ',phone:'0900000032',email:'existing-employee@example.test',position:'Kho',status:'ACTIVE'});
    await data('PUT',`/admin/employees/${employee.id}/roles`,{roleIds:[warehouse.id],version:employee.version});
    const input={realm:'STAFF',employeeId:employee.id,username:'provision_existing',email:'existing-login@example.test',password};
    const attempts=await Promise.all([endpoint('POST','/admin/accounts',input),endpoint('POST','/admin/accounts',{...input,username:'provision_competing',email:'competing@example.test'})]);
    expect(attempts.map(response=>response.status).sort()).toEqual([201,409]);
    const account=attempts.find(response=>response.status===201)!.body.data;
    expect(account.roleIds).toEqual([warehouse.id]);
    const saved=await data('GET',`/admin/employees/${employee.id}`);
    expect(saved).toMatchObject({fullName:employee.fullName,phone:employee.phone,email:employee.email,position:employee.position,accountId:account.id});
    expect((await db.one('SELECT count(*)::integer AS count FROM accounts WHERE username IN ($1,$2)',['provision_existing','provision_competing'])).count).toBe(1);
    const inactive=await data('POST','/admin/employees',{fullName:'Nhân viên đã nghỉ',phone:'0900000033',email:'inactive-employee@example.test',position:'Kho',status:'INACTIVE'});
    expect((await endpoint('POST','/admin/accounts',{...input,employeeId:inactive.id,username:'inactive_login',email:'inactive-login@example.test'})).status).toBe(409);
    expect((await endpoint('POST','/admin/accounts',{realm:'CUSTOMER',username:'customer_employee',email:'customer-employee@example.test',password,fullName:'Khách',phone:'0900000034',employeeId:employee.id})).status).toBe(400);
  });

  (process.env.HALORA_BROWSER_TEST==='true'?it:it.skip)('provisions both account realms with new profiles from the actual Accounts page',async()=>{
    await withAdminPage(async page=>{
      const origin='http://127.0.0.1:5175',dialog=page.getByRole('dialog');
      for(const mode of ['CUSTOMER','STAFF']){
        await page.goto(`${origin}/accounts`);
        await page.getByRole('button',{name:/Cấp tài khoản/}).click();
        if(mode!=='CUSTOMER'){
          await dialog.getByLabel('Loại tài khoản',{exact:true}).focus();await dialog.getByLabel('Loại tài khoản',{exact:true}).press('ArrowDown');
          await page.locator('.ant-select-dropdown:visible').getByText('Nhân viên',{exact:true}).click();
        }
        expect(await dialog.getByLabel('Hồ sơ nhân viên',{exact:true}).count()).toBe(0);
        expect(await dialog.getByLabel('Nhân viên được cấp tài khoản',{exact:true}).count()).toBe(0);
        await dialog.getByLabel('Họ và tên',{exact:true}).fill('Tài khoản cấp trên web '+mode);
        await dialog.getByLabel('Số điện thoại',{exact:true}).fill('0900000042');
        expect(await dialog.getByLabel('Vị trí / Chức vụ',{exact:true}).count()).toBe(0);
        const username='ui_provision_'+mode.toLowerCase();
        await dialog.getByLabel('Tên đăng nhập',{exact:true}).fill(username);
        await dialog.getByLabel('Email tài khoản',{exact:true}).fill(username+'@example.test');
        await dialog.getByLabel('Mật khẩu khởi tạo',{exact:true}).fill(password);
        if(mode!=='CUSTOMER'){
          await dialog.getByLabel('Vai trò nhân viên',{exact:false}).focus();await dialog.getByLabel('Vai trò nhân viên',{exact:false}).press('ArrowDown');
          await page.locator('.ant-select-dropdown:visible').getByText('Bán hàng',{exact:true}).click();
          await dialog.getByLabel('Tên đăng nhập',{exact:true}).click();
        }
        const account=await browserSave(page,'POST','/admin/accounts',()=>dialog.getByRole('button',{name:'Cấp tài khoản',exact:true}).click(),201);
        expect(account.realm).toBe(mode==='CUSTOMER'?'CUSTOMER':'STAFF');
        const profile=await data('GET',mode==='CUSTOMER'?`/admin/customers/${account.customerId}`:`/admin/employees/${account.employeeId}`);
        expect(profile).toMatchObject({fullName:'Tài khoản cấp trên web '+mode,phone:'0900000042',accountId:account.id});
        if(mode==='STAFF')expect(profile.position).toBe('');
        await dialog.waitFor({state:'hidden'});
        const login=await data('POST',`/auth/${mode==='CUSTOMER'?'customer':'staff'}/login`,{identifier:username,password},'');
        expect((login.principal as Row).roles).toEqual([mode==='CUSTOMER'?'CUSTOMER':'SALES']);
        await page.getByRole('cell',{name:username,exact:true}).waitFor();
      }
      await page.getByRole('button',{name:/Cấp tài khoản/}).click();
      await dialog.getByLabel('Họ và tên',{exact:true}).fill('Khách trùng thông tin');
      await dialog.getByLabel('Số điện thoại',{exact:true}).fill('0900000043');
      await dialog.getByLabel('Tên đăng nhập',{exact:true}).fill('ui_provision_customer');
      await dialog.getByLabel('Email tài khoản',{exact:true}).fill('ui_provision_customer@example.test');
      await dialog.getByLabel('Mật khẩu khởi tạo',{exact:true}).fill(password);
      const duplicate=page.waitForResponse(r=>r.url().endsWith('/admin/accounts')&&r.request().method()==='POST');
      await dialog.getByRole('button',{name:'Cấp tài khoản',exact:true}).click();expect((await duplicate).status()).toBe(409);
      await dialog.waitFor();
      await dialog.getByRole('button',{name:'Hủy',exact:true}).click();
      await dialog.waitFor({state:'hidden'});
      await page.goto(`${origin}/employees`);
      await page.getByRole('button',{name:/Thêm nhân viên mới/}).click();
      expect(await dialog.getByLabel('Vị trí / Chức vụ',{exact:true}).count()).toBe(0);
      await dialog.getByLabel('Họ và tên',{exact:true}).fill('Hồ sơ không nhập chức vụ');
      await dialog.getByLabel('Số điện thoại',{exact:true}).fill('0900000045');
      await dialog.getByLabel('Email',{exact:true}).fill('no-position@example.test');
      const employee=await browserSave(page,'POST','/admin/employees',()=>dialog.getByRole('button',{name:'Tạo nhân viên',exact:true}).click(),201);
      expect(employee).toMatchObject({position:'',roleIds:[],accountId:null});await dialog.waitFor({state:'hidden'});
      await page.waitForURL(`${origin}/employees/${employee.id}`);
      await page.goto(`${origin}/employees`);
      await page.getByRole('button',{name:`Chỉnh sửa ${employee.code}`,exact:true}).click();
      expect(await dialog.getByLabel('Vị trí / Chức vụ',{exact:true}).count()).toBe(0);
      await dialog.getByLabel('Họ và tên',{exact:true}).fill('Hồ sơ sửa không nhập chức vụ');
      expect((await browserSave(page,'PATCH',`/admin/employees/${employee.id}`,()=>dialog.getByRole('button',{name:'Lưu thay đổi',exact:true}).click())).position).toBe('');
      await dialog.waitFor({state:'hidden'});
      await page.screenshot({path:resolve(root,'.local/account-provisioning.png'),fullPage:true});
    });
  },150000);

  (process.env.HALORA_BROWSER_TEST==='true'?it:it.skip)('lets employees provision customers from Accounts without fetching account or employee lists',async()=>{
    const roles=await data('GET','/admin/roles') as unknown as Row[],sales=roles.find(role=>role.code==='SALES')!;
    await data('POST','/admin/accounts',{realm:'STAFF',username:'ui_customer_issuer',email:'ui-customer-issuer@example.test',password,fullName:'Nhân viên cấp tài khoản khách',phone:'0900000061',position:'Bán hàng',roleIds:[sales.id]});
    await withAdminPage(async page=>{
      const origin='http://127.0.0.1:5175';
      await page.getByRole('button',{name:'Mở menu tài khoản',exact:true}).click();
      await page.getByText('Đăng xuất',{exact:true}).click();
      await page.getByLabel('Tên đăng nhập hoặc Email').fill('ui_customer_issuer');
      await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
      await page.getByRole('button',{name:'Đăng nhập hệ thống'}).click();await page.getByRole('heading',{name:'Tổng quan hệ thống'}).waitFor();
      const restricted:string[]=[];
      page.on('request',request=>{if(request.method()==='GET'&&/\/admin\/(accounts|roles|employees)(?:\?|$)/.test(request.url()))restricted.push(request.url());});
      await page.getByRole('link',{name:'Tài khoản',exact:true}).click();
      await page.getByRole('heading',{name:'Cấp tài khoản khách hàng',exact:true}).waitFor();
      expect(await page.getByRole('table').count()).toBe(0);
      await page.getByRole('button',{name:/Cấp tài khoản khách hàng/}).click();
      const dialog=page.getByRole('dialog');
      expect(await dialog.getByLabel('Loại tài khoản',{exact:true}).isDisabled()).toBe(true);
      expect(await dialog.getByLabel('Hồ sơ nhân viên',{exact:true}).count()).toBe(0);
      expect(await dialog.getByLabel('Vai trò nhân viên',{exact:false}).count()).toBe(0);
      await dialog.getByLabel('Họ và tên',{exact:true}).fill('Khách hàng được nhân viên tạo');
      await dialog.getByLabel('Số điện thoại',{exact:true}).fill('0900000062');
      await dialog.getByLabel('Tên đăng nhập',{exact:true}).fill('ui_employee_created_customer');
      await dialog.getByLabel('Email tài khoản',{exact:true}).fill('ui-employee-created@example.test');
      await dialog.getByLabel('Mật khẩu khởi tạo',{exact:true}).fill(password);
      const customer=await browserSave(page,'POST','/admin/accounts',()=>dialog.getByRole('button',{name:'Cấp tài khoản',exact:true}).click(),201);expect(customer.realm).toBe('CUSTOMER');
      await dialog.waitFor({state:'hidden'});expect(restricted).toEqual([]);
      const buyer=await data('POST','/auth/customer/login',{identifier:'ui_employee_created_customer',password},'');expect((buyer.principal as Row).roles).toEqual(['CUSTOMER']);
      await page.reload();await page.getByRole('heading',{name:'Cấp tài khoản khách hàng',exact:true}).waitFor();expect(restricted).toEqual([]);
      await page.goto(origin+'/roles');await page.getByText('Không có quyền truy cập',{exact:true}).waitFor();expect(restricted).toEqual([]);
      await page.goto(origin+'/accounts');await page.getByRole('heading',{name:'Cấp tài khoản khách hàng',exact:true}).waitFor();
      await page.screenshot({path:resolve(root,'.local/staff-customer-provisioning.png'),fullPage:true});
    });
  },150000);

  it('creates single-SKU products with prices atomically and keeps deferred variants compatible',async()=>{
    const input={name:'Sản phẩm một phiên bản',slug:`single-${randomUUID()}`,categoryId:category.id,brandId:brand.id,description:null,ingredients:null,benefits:null,isFeatured:false,status:'ACTIVE'};
    const key=randomUUID(),body={...input,initialVariant:{salePrice:'287100',referenceCostPrice:'0',lowStockThreshold:0}};
    const created=await data('POST','/admin/products',body,adminToken,key);
    expect((await data('POST','/admin/products',body,adminToken,key)).id).toBe(created.id);
    const variants=await endpoint('GET',`/admin/products/${created.id}/variants`);
    expect(variants.body.meta.total).toBe(1);
    const single=variants.body.data[0];
    expect(single).toMatchObject({name:input.name,salePrice:'287100',referenceCostPrice:'0',lowStockThreshold:0,stockQuantity:0,color:null,volumeMl:null,weightGrams:null});
    expect(single.sku).toMatch(/^SKU[0-9]{2,}$/);
    expect((await data('GET',`/products/${created.id}`,undefined,'')).priceFrom).toBe('287100');
    const stock=await db.one('SELECT stock_quantity FROM inventory_balances WHERE variant_id=$1',[single.id]);expect(stock.stockQuantity).toBe(0);
    expect((await db.one('SELECT count(*)::integer AS total FROM stock_movements WHERE variant_id=$1',[single.id])).total).toBe(0);
    for(const initialVariant of [{salePrice:'287.100'},{},{salePrice:'-1'},{salePrice:'1',stockQuantity:10},{salePrice:'1',lowStockThreshold:2147483648}]){
      const slug=`invalid-single-${randomUUID()}`;
      expect((await endpoint('POST','/admin/products',{...input,slug,initialVariant})).status).toBe(400);
      expect((await db.one('SELECT count(*)::integer AS total FROM products WHERE slug=$1',[slug])).total).toBe(0);
    }
    // Force a real database failure at SKU creation to check the product is rolled back too.
    await db.query("ALTER TABLE product_variants ADD CONSTRAINT single_sku_rollback_check CHECK (sale_price <> 87654321)");
    const failedSlug=`rollback-single-${randomUUID()}`;
    try{
      expect((await endpoint('POST','/admin/products',{...input,slug:failedSlug,initialVariant:{salePrice:'87654321'}})).status).toBe(400);
      expect((await db.one('SELECT count(*)::integer AS total FROM products WHERE slug=$1',[failedSlug])).total).toBe(0);
    }finally{await db.query('ALTER TABLE product_variants DROP CONSTRAINT single_sku_rollback_check');}
    const deferred=await data('POST','/admin/products',{...input,slug:`deferred-${randomUUID()}`});
    expect((await endpoint('GET',`/admin/products/${deferred.id}/variants`)).body.meta.total).toBe(0);
    const zero=await data('POST','/admin/products',{...input,slug:`zero-${randomUUID()}`,initialVariant:{salePrice:'0'}});
    expect((await endpoint('GET',`/admin/products/${zero.id}/variants`)).body.data[0]).toMatchObject({salePrice:'0',referenceCostPrice:null,lowStockThreshold:5});
    expect((await endpoint('PATCH',`/admin/products/${created.id}`,{version:created.version,initialVariant:{salePrice:'1'}})).status).toBe(400);
  });

  (process.env.HALORA_BROWSER_TEST==='true'?it:it.skip)('prices single-SKU products directly from product creation and existing product detail',async()=>{
    await withAdminPage(async page=>{
      const origin='http://127.0.0.1:5175',dialog=page.getByRole('dialog');
      await page.goto(`${origin}/products`);await page.getByRole('button',{name:/Thêm sản phẩm mới/}).click();
      await dialog.getByLabel('Tên sản phẩm',{exact:true}).fill('Sản phẩm không chọn biến thể');
      for(const [label,text] of [['Loại sản phẩm',String(category.name)],['Thương hiệu',String(brand.name)]]){
        await dialog.getByLabel(label,{exact:true}).click();await page.locator('.ant-select-dropdown:visible').getByText(text,{exact:true}).click();
      }
      await dialog.getByRole('button',{name:'Tạo sản phẩm',exact:true}).click();
      await dialog.getByText('Vui lòng nhập giá bán',{exact:true}).waitFor();
      await dialog.getByLabel('Giá bán (VND)',{exact:true}).fill('287.100');
      await dialog.getByRole('button',{name:'Tạo sản phẩm',exact:true}).click();await dialog.getByText(/không dùng dấu chấm hoặc dấu phẩy/).waitFor();
      await dialog.getByLabel('Giá bán (VND)',{exact:true}).fill('287100');
      const created=await browserSave(page,'POST','/admin/products',()=>dialog.getByRole('button',{name:'Tạo sản phẩm',exact:true}).click(),201);
      await dialog.waitFor({state:'hidden'});await page.waitForURL(`${origin}/products/${created.id}`);
      let single=(await endpoint('GET',`/admin/products/${created.id}/variants`)).body.data[0];
      expect(single).toMatchObject({name:'Sản phẩm không chọn biến thể',salePrice:'287100',referenceCostPrice:null,stockQuantity:0});
      await page.getByRole('button',{name:'Chỉnh sửa giá bán',exact:true}).click();
      expect(await dialog.getByLabel('Tên biến thể',{exact:true}).count()).toBe(0);
      await dialog.getByLabel('Giá bán (VND)',{exact:true}).fill('300000');
      await dialog.getByLabel(/Giá vốn tham khảo/).fill('0');
      expect(await browserSave(page,'PATCH',`/admin/products/${created.id}/variants/${single.id}`,()=>dialog.getByRole('button',{name:'Lưu giá bán',exact:true}).click())).toMatchObject({salePrice:'300000',referenceCostPrice:'0',stockQuantity:0});
      await dialog.waitFor({state:'hidden'});await page.reload();await page.getByRole('button',{name:'Chỉnh sửa giá bán',exact:true}).waitFor();
      single=(await endpoint('GET',`/admin/products/${created.id}/variants`)).body.data[0];expect(single.salePrice).toBe('300000');
      const legacy=await data('POST','/admin/products',{name:'Sản phẩm chưa thiết lập giá',slug:`legacy-price-${randomUUID()}`,categoryId:category.id,brandId:brand.id,description:null,ingredients:null,benefits:null,isFeatured:false,status:'ACTIVE'});
      await page.goto(`${origin}/products/${legacy.id}`);await page.getByRole('button',{name:'Thiết lập giá bán',exact:true}).click();
      expect(await dialog.getByLabel('Tên biến thể',{exact:true}).count()).toBe(0);
      await dialog.getByLabel('Giá bán (VND)',{exact:true}).fill('0');
      expect(await browserSave(page,'POST',`/admin/products/${legacy.id}/variants`,()=>dialog.getByRole('button',{name:'Lưu giá bán',exact:true}).click(),201)).toMatchObject({name:legacy.name,salePrice:'0',referenceCostPrice:null,stockQuantity:0});
      await dialog.waitFor({state:'hidden'});await page.screenshot({path:resolve(root,'.local/single-product-price.png'),fullPage:true});
      await page.goto(`${origin}/products`);await page.getByRole('button',{name:/Thêm sản phẩm mới/}).click();
      await dialog.getByLabel('Có nhiều biến thể',{exact:true}).check();expect(await dialog.getByLabel('Giá bán (VND)',{exact:true}).count()).toBe(0);
      await dialog.getByRole('button',{name:'Hủy',exact:true}).click();
    });
  },120000);

  (process.env.HALORA_BROWSER_TEST==='true'?it:it.skip)('saves empty optional catalog fields through admin create and edit forms',async()=>{
    await withAdminPage(async page=>{
      const origin='http://127.0.0.1:5175';
      const created:Record<string,Row>={};
      for(const resource of ['categories','brands','products']){
        await page.goto(`${origin}/${resource}`);
        const names={categories:'Loại sản phẩm tối giản',brands:'Thương hiệu tối giản',products:'Sản phẩm tối giản'};
        const title=names[resource as keyof typeof names];
        await page.getByRole('button',{name:resource==='categories'?/Thêm loại sản phẩm/:resource==='brands'?/Thêm thương hiệu/:/Thêm sản phẩm mới/}).click();
        const dialog=page.getByRole('dialog');
        await dialog.getByLabel(resource==='categories'?'Tên loại sản phẩm':resource==='brands'?'Tên thương hiệu':'Tên sản phẩm',{exact:true}).fill(title);
        if(resource==='products'){
          await dialog.getByLabel('Có nhiều biến thể',{exact:true}).check();
          await dialog.getByLabel('Loại sản phẩm',{exact:true}).click();
          await page.locator('.ant-select-dropdown:visible').getByText('Loại sản phẩm tối giản',{exact:true}).click();
          await dialog.getByLabel('Thương hiệu',{exact:true}).click();
          await page.locator('.ant-select-dropdown:visible').getByText('Thương hiệu tối giản',{exact:true}).click();
        }
        const save=()=>dialog.getByRole('button',{name:resource==='products'?'Tạo sản phẩm':'Tạo mới',exact:true}).click();
        const saved=await browserSave(page,'POST',`/admin/${resource}`,save,201);created[resource]=saved;
        const nullable=resource==='products'?['description','ingredients','benefits']:['description'];
        for(const field of nullable)expect(saved[field]).toBeNull();
        if(resource!=='categories')expect(saved.thumbnailMediaId).toBeNull();
        await dialog.waitFor({state:'hidden'});
        if(resource==='products')await page.getByRole('heading',{name:/Chi tiết sản phẩm:/}).waitFor();
        const labels=resource==='products'?['Mô tả sản phẩm','Thành phần','Công dụng chính']:['Mô tả'];
        for(const clear of [false,true]){
          await page.goto(`${origin}/${resource}`);
          await page.getByRole('button',{name:`Chỉnh sửa ${saved.code}`,exact:true}).click();
          for(const label of labels)await dialog.getByLabel(label,{exact:false}).fill(clear?'':'Thông tin bổ sung');
          const result=await browserSave(page,'PATCH',`/admin/${resource}/${saved.id}`,()=>dialog.getByRole('button',{name:'Lưu thay đổi',exact:true}).click());
          for(const field of nullable)expect(result[field]).toBe(clear?null:'Thông tin bổ sung');
          await dialog.waitFor({state:'hidden'});
        }
        const persisted=await data('GET',`/admin/${resource}/${saved.id}`);
        for(const field of nullable)expect(persisted[field]).toBeNull();
        if(resource!=='categories')expect(persisted.thumbnailMediaId).toBeNull();
      }
      expect(created.products.categoryId).toBe(created.categories.id);
      expect(created.products.brandId).toBe(created.brands.id);
      await page.screenshot({path:resolve(root,'.local/admin-optional-catalog.png'),fullPage:true});
    });
  },120000);

  (process.env.HALORA_BROWSER_TEST==='true'?it:it.skip)('saves empty optional media and promotion fields and preserves zero limits in admin forms',async()=>{
    await withAdminPage(async page=>{
      const origin='http://127.0.0.1:5175',image={name:'optional-fields.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM1sAAAAASUVORK5CYII=','base64')};
      await page.goto(`${origin}/banners`);
      await page.getByRole('button',{name:/Thêm banner/i}).click();
      const dialog=page.getByRole('dialog');
      await dialog.getByLabel('Tiêu đề Banner',{exact:true}).fill('Banner tối giản');
      const upload=page.waitForResponse(r=>r.url().endsWith('/admin/media')&&r.request().method()==='POST');
      await dialog.locator('input[type="file"]').setInputFiles(image);
      const media=(await (await upload).json()).data;uploadedFiles.push(new URL(media.url).pathname.split('/').pop()!);
      await dialog.getByLabel(/Thứ tự hiển thị/).fill('');
      const banner=await browserSave(page,'POST','/admin/banners',()=>dialog.getByRole('button',{name:'Tạo banner',exact:true}).click(),201);
      expect(banner).toMatchObject({subtitle:null,linkUrl:null,sortOrder:0});await dialog.waitFor({state:'hidden'});
      for(const clear of [false,true]){
        await page.getByRole('button',{name:'Chỉnh sửa banner Banner tối giản',exact:true}).click();
        await dialog.getByLabel(/Phụ đề/).fill(clear?'':'Thông tin banner');
        await dialog.getByLabel(/Đường dẫn liên kết/).fill(clear?'':'/products');
        const result=await browserSave(page,'PATCH',`/admin/banners/${banner.id}`,()=>dialog.getByRole('button',{name:'Lưu thay đổi',exact:true}).click());
        expect(result).toMatchObject({subtitle:clear?null:'Thông tin banner',linkUrl:clear?null:'/products',sortOrder:0});
        await dialog.waitFor({state:'hidden'});
      }
      await page.goto(`${origin}/products/${product.id}`);
      await page.getByRole('tab',{name:/Hình ảnh sản phẩm/}).click();
      await page.getByRole('button',{name:/Thêm ảnh mới/}).click();
      await dialog.getByRole('button',{name:'Lưu hình ảnh',exact:true}).click();
      await dialog.getByText('Vui lòng tải tệp ảnh lên',{exact:true}).waitFor();
      const imageUpload=page.waitForResponse(r=>r.url().endsWith('/admin/media')&&r.request().method()==='POST');
      await dialog.locator('input[type="file"]').setInputFiles(image);
      const productMedia=(await (await imageUpload).json()).data;uploadedFiles.push(new URL(productMedia.url).pathname.split('/').pop()!);
      await dialog.getByLabel(/Thứ tự hiển thị/).fill('');
      const linked=await browserSave(page,'POST',`/admin/products/${product.id}/images`,()=>dialog.getByRole('button',{name:'Lưu hình ảnh',exact:true}).click(),201);
      expect(linked).toMatchObject({variantId:null,altText:null,sortOrder:0});await dialog.waitFor({state:'hidden'});
      for(const type of ['PRODUCT','ORDER']){
        await page.goto(`${origin}/promotions`);
        await page.getByRole('button',{name:/Tạo chương trình khuyến mãi/}).click();
        await dialog.getByLabel('Loại khuyến mãi',{exact:true}).click();
        await page.locator('.ant-select-dropdown:visible').getByText(type==='PRODUCT'?'Theo sản phẩm':type==='ORDER'?'Theo hóa đơn':'Theo voucher',{exact:true}).click();
        await dialog.getByLabel('Tên chương trình khuyến mãi',{exact:true}).fill('Chương trình tối giản '+type);
        if(type==='PRODUCT'){
          await dialog.getByLabel('Sản phẩm áp dụng',{exact:true}).click();
          await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({hasText:String(product.code)}).click();
        }
        if(type==='VOUCHER'){
          await dialog.getByLabel('Mã voucher',{exact:false}).fill('VC99');
          await dialog.getByLabel('Mã voucher',{exact:false}).fill('');
        }
        const promotion=await browserSave(page,'POST','/admin/promotions',()=>dialog.getByRole('button',{name:'Tạo chương trình',exact:true}).click(),201);
        expect(promotion).toMatchObject({description:null,maxUses:null});
        await dialog.getByRole('button',{name:'Lưu thay đổi',exact:true}).waitFor();
        const conditionPath=`/admin/promotions/${promotion.id}/${type==='PRODUCT'?'product-rules':type==='ORDER'?'order-rules':'vouchers'}`;
        await dialog.getByLabel(type==='VOUCHER'?/Số tiền giảm tối đa/:/Trần giảm/).waitFor();
        const rules=await endpoint('GET',conditionPath);expect(rules.status).toBe(200);
        const rule=rules.body.data[0];expect(rule.maxDiscountAmount).toBeNull();
        if(type==='PRODUCT')expect(rule.variantId).toBeNull();
        if(type==='VOUCHER'){expect(rule.maxUses).toBeNull();expect(rule.code).toMatch(/^VC[0-9]{2,}$/);}
        for(const clear of [false,true]){
          await dialog.getByLabel(/Tổng lượt chương trình/).fill(clear?'':'0');
          await dialog.getByLabel(type==='VOUCHER'?/Số tiền giảm tối đa/:/Trần giảm/).fill(clear?'':'0');
          if(type==='VOUCHER')await dialog.getByLabel(/Tổng lượt tối đa/).fill(clear?'':'0');
          const savedRule=page.waitForResponse(r=>r.url().endsWith(`${conditionPath}/${rule.id}`)&&r.request().method()==='PATCH');
          await browserSave(page,'PATCH',`/admin/promotions/${promotion.id}`,()=>dialog.getByRole('button',{name:'Lưu thay đổi',exact:true}).click());
          const response=await savedRule;expect(response.status()).toBe(200);
          const condition=(await response.json()).data;expect(condition.maxDiscountAmount).toBe(clear?null:'0');
          if(type==='VOUCHER')expect(condition.maxUses).toBe(clear?null:0);
          await dialog.waitFor({state:'hidden'});
          const persisted=await data('GET',`/admin/promotions/${promotion.id}`);expect(persisted.maxUses).toBe(clear?null:0);
          if(!clear){await page.goto(`${origin}/promotions?edit=${promotion.id}`);await dialog.getByLabel(/Trần giảm|Số tiền giảm tối đa/).waitFor();}
        }
      }
      await page.screenshot({path:resolve(root,'.local/admin-optional-media-promotions.png'),fullPage:true});
    });
  },180000);

  (process.env.HALORA_BROWSER_TEST==='true'?it:it.skip)('filters receipt SKUs by supplier and recovers from supply link changes without losing entered values',async()=>{
    const source=await data('POST','/admin/suppliers',{name:'Nhà cung cấp chưa liên kết',contactName:'Liên hệ',phone:'0900000093',email:'receipt-picker-empty@example.test',address:'Địa chỉ liên hệ',status:'ACTIVE'});
    const other=await data('POST','/admin/suppliers',{name:'Nhà cung cấp khác',contactName:'Liên hệ',phone:'0900000094',email:'receipt-picker-other@example.test',address:'Địa chỉ liên hệ',status:'ACTIVE'});
    await data('POST',`/admin/suppliers/${other.id}/variants`,{variantId:secondVariant.id,quotedCostPrice:'1',status:'ACTIVE'});
    await withAdminPage(async page=>{
      const dialog=page.getByRole('dialog');await page.goto('http://127.0.0.1:5175/goods-receipts');
      await page.getByRole('button',{name:/Lập phiếu nhập mới/}).click();
      const picker=dialog.getByLabel('Biến thể / SKU',{exact:true});expect(await picker.isDisabled()).toBe(true);
      const selectSupplier=async(text:string)=>{const input=dialog.getByLabel('Nhà cung cấp',{exact:true});await input.focus();await input.press('ArrowDown');await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({hasText:text}).click();};
      await selectSupplier(String(source.name));
      expect(await dialog.getByRole('link',{name:'Liên kết SKU với nhà cung cấp',exact:true}).getAttribute('href')).toBe(`/suppliers/${source.id}`);
      await picker.click();await page.getByText('Nhà cung cấp chưa có SKU đang cung ứng. Hãy liên kết SKU trước.',{exact:true}).waitFor();await picker.press('Escape');
      const link=await data('POST',`/admin/suppliers/${source.id}/variants`,{variantId:variant.id,quotedCostPrice:'150000',status:'ACTIVE'});
      const refresh=()=>dialog.getByRole('button',{name:'Làm mới SKU',exact:true}).click();await refresh();
      await picker.click();const dropdown=page.locator('.ant-select-dropdown:visible');
      await dropdown.locator('.ant-select-item-option').filter({hasText:String(variant.sku)}).waitFor();
      expect(await dropdown.locator('.ant-select-item-option').filter({hasText:String(secondVariant.sku)}).count()).toBe(0);
      await dropdown.locator('.ant-select-item-option').filter({hasText:String(variant.sku)}).click();
      await dialog.getByLabel('Số lượng nhập',{exact:true}).fill('20');
      expect(await dialog.locator('input[id$="unitCost"]').count()).toBe(0);
      await dialog.locator('.goods-receipt-item-cost').getByText('150.000', {exact:false}).waitFor();
      await selectSupplier(String(other.name));
      expect(await dialog.locator('.ant-select-selection-item').filter({hasText:String(variant.sku)}).count()).toBe(0);
      expect(await dialog.getByLabel('Số lượng nhập',{exact:true}).inputValue()).toBe('20');
      await dialog.locator('.goods-receipt-item-cost').getByText('Chọn SKU để xem giá',{exact:true}).waitFor();
      await picker.click();await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({hasText:String(secondVariant.sku)}).click();
      await dialog.locator('.goods-receipt-item-cost').getByText('1', {exact:false}).waitFor();
      await selectSupplier(String(source.name));await picker.click();await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({hasText:String(variant.sku)}).click();
      const inactive=await data('PATCH',`/admin/suppliers/${source.id}/variants/${link.id}`,{version:link.version,status:'INACTIVE'});
      const pending=page.waitForResponse(r=>r.url().endsWith('/admin/goods-receipts')&&r.request().method()==='POST');
      await dialog.getByRole('button',{name:'Tạo bản nháp',exact:true}).click();const rejected=await pending;expect(rejected.status()).toBe(400);
      expect(rejected.request().postDataJSON().items).toEqual([{variantId:variant.id,quantity:20}]);
      await dialog.getByText(/ngừng cung ứng/).waitFor();expect(await dialog.getByLabel('Số lượng nhập',{exact:true}).inputValue()).toBe('20');
      await data('PATCH',`/admin/suppliers/${source.id}/variants/${link.id}`,{version:inactive.version,status:'ACTIVE',quotedCostPrice:'160000'});await refresh();
      await dialog.locator('.goods-receipt-item-cost').getByText('160.000', {exact:false}).waitFor();
      const receipt=await browserSave(page,'POST','/admin/goods-receipts',()=>dialog.getByRole('button',{name:'Tạo bản nháp',exact:true}).click(),201);
      expect((receipt.items as Row[])[0]).toMatchObject({variantId:variant.id,quantity:20,unitCost:'160000',lineTotal:'3200000'});
      await dialog.waitFor({state:'hidden'});await page.screenshot({path:resolve(root,'.local/receipt-supplier-links.png'),fullPage:true});
    });
  },120000);

  (process.env.HALORA_BROWSER_TEST==='true'?it:it.skip)('distinguishes variant names of the same product when receiving stock through admin',async()=>{
    const source=await data('POST','/admin/suppliers',{name:'Nhà cung cấp nhiều màu son',contactName:'Liên hệ',phone:'0900000091',email:'variant-receipt@example.test',address:'Địa chỉ liên hệ',status:'ACTIVE'});
    const parent=await data('POST','/admin/products',{name:'Son kem lì nhung mịn với tên sản phẩm dài để kiểm tra lựa chọn từng màu khi nhập kho',slug:`variant-receipt-${randomUUID()}`,categoryId:category.id,brandId:brand.id,description:null,ingredients:null,benefits:null,isFeatured:false,status:'ACTIVE'});
    const variants:Row[]=[];
    for(const name of ['Đỏ cam 4g','Hồng đất 4g','Đỏ nâu 4g']){
      const item=await data('POST',`/admin/products/${parent.id}/variants`,{name,color:name,volumeMl:null,weightGrams:4,salePrice:'287100',referenceCostPrice:null,lowStockThreshold:5,status:'ACTIVE'});
      variants.push(item);await data('POST',`/admin/suppliers/${source.id}/variants`,{variantId:item.id,quotedCostPrice:String(150000+variants.length*1000),status:'ACTIVE'});
    }
    await withAdminPage(async page=>{
      const dialog=page.getByRole('dialog');await page.goto('http://127.0.0.1:5175/goods-receipts');
      await page.getByRole('button',{name:/Lập phiếu nhập mới/}).click();
      await dialog.getByLabel('Nhà cung cấp',{exact:true}).click();await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({hasText:String(source.name)}).click();
      for(let i=0;i<2;i++){
        if(i)await dialog.getByRole('button',{name:/Thêm dòng mặt hàng/}).click();
        const input=dialog.getByLabel('Biến thể / SKU',{exact:true}).nth(i);await input.fill(String(variants[i].name));
        const option=page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({hasText:String(variants[i].sku)});
        await option.getByText(String(variants[i].sku)+' · '+String(variants[i].name),{exact:true}).waitFor();
        await option.getByText(String(parent.name),{exact:true}).waitFor();await option.click();
        await dialog.locator('.ant-select-selection-item').filter({hasText:String(variants[i].sku)+' · '+String(variants[i].name)}).waitFor();
        await dialog.getByLabel('Số lượng nhập',{exact:true}).nth(i).fill(i?'8':'20');
        await dialog.locator('.goods-receipt-item-cost').nth(i).getByText(i?'152.000':'151.000',{exact:false}).waitFor();
      }
      await page.locator('.ant-select-dropdown:visible').waitFor({state:'hidden'});
      await page.screenshot({path:resolve(root,'.local/receipt-variant-picker.png'),fullPage:true});
      const receipt=await browserSave(page,'POST','/admin/goods-receipts',()=>dialog.getByRole('button',{name:'Tạo bản nháp',exact:true}).click(),201);
      expect(receipt.items).toEqual(expect.arrayContaining([expect.objectContaining({variantId:variants[0].id,variantName:'Đỏ cam 4g',quantity:20,unitCost:'151000'}),expect.objectContaining({variantId:variants[1].id,variantName:'Hồng đất 4g',quantity:8,unitCost:'152000'})]));
      expect(receipt.totalAmount).toBe('4236000');
      expect((receipt.items as Row[]).length).toBe(2);
      expect((await endpoint('GET',`/admin/products/${parent.id}/variants`)).body.data.map((item:Row)=>item.stockQuantity)).toEqual([0,0,0]);
      await dialog.waitFor({state:'hidden'});await page.getByRole('button',{name:/Ghi nhận nhập kho/}).click();
      await browserSave(page,'POST',`/admin/goods-receipts/${receipt.id}/post`,()=>dialog.getByRole('button',{name:'Ghi nhận & Tăng tồn kho',exact:true}).click());
      const balances=(await endpoint('GET',`/admin/products/${parent.id}/variants`)).body.data as Row[];
      for(let i=0;i<3;i++)expect(balances.find(row=>row.id===variants[i].id)?.stockQuantity).toBe([20,8,0][i]);
    });
  },120000);

  (process.env.HALORA_BROWSER_TEST==='true'?it:it.skip)('saves empty optional document and payment fields through admin forms',async()=>{
    const source=await data('POST','/admin/suppliers',{name:'Nhà cung cấp kiểm chứng form',contactName:'Liên hệ',phone:'0900000000',email:'forms@example.test',address:'Địa chỉ liên hệ',status:'ACTIVE'});
    await data('POST',`/admin/suppliers/${source.id}/variants`,{variantId:secondVariant.id,quotedCostPrice:'0',status:'ACTIVE'});
    await withAdminPage(async page=>{
      const origin='http://127.0.0.1:5175',dialog=page.getByRole('dialog');
      await page.goto(`${origin}/goods-receipts`);
      await page.getByRole('button',{name:/Lập phiếu nhập mới/}).click();
      await dialog.getByLabel('Nhà cung cấp',{exact:true}).click();
      await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({hasText:String(source.name)}).click();
      await dialog.locator('#items_0_variantId').focus();await dialog.locator('#items_0_variantId').press('ArrowDown');
      await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({hasText:String(secondVariant.sku)}).click();
      expect(await dialog.getByPlaceholder('Đơn giá vốn',{exact:true}).count()).toBe(0);
      await dialog.locator('.goods-receipt-item-cost').getByText('0', {exact:false}).waitFor();
      const receipt=await browserSave(page,'POST','/admin/goods-receipts',()=>dialog.getByRole('button',{name:'Tạo bản nháp',exact:true}).click(),201);
      expect(receipt.note).toBeNull();expect((receipt.items as Row[])[0].unitCost).toBe('0');
      await dialog.waitFor({state:'hidden'});
      await page.getByRole('button',{name:/Ghi nhận nhập kho/}).click();
      expect((await browserSave(page,'POST',`/admin/goods-receipts/${receipt.id}/post`,()=>dialog.getByRole('button',{name:'Ghi nhận & Tăng tồn kho',exact:true}).click())).status).toBe('POSTED');
      await dialog.waitFor({state:'hidden'});
      await page.goto(`${origin}/inventory-adjustments`);
      await page.getByRole('button',{name:/Lập phiếu điều chỉnh/}).click();
      await dialog.getByLabel('Lý do điều chỉnh kiểm kê',{exact:true}).fill('Đối chiếu tồn kho');
      await dialog.locator('#items_0_variantId').fill(String(secondVariant.sku));
      await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({hasText:String(secondVariant.sku)}).click();
      await dialog.getByPlaceholder('+ tăng, - giảm',{exact:true}).fill('1');
      const adjustment=await browserSave(page,'POST','/admin/inventory-adjustments',()=>dialog.getByRole('button',{name:'Tạo bản nháp',exact:true}).click(),201);
      await dialog.waitFor({state:'hidden'});
      await page.getByRole('button',{name:/Ghi nhận điều chỉnh kho/}).click();
      expect((await browserSave(page,'POST',`/admin/inventory-adjustments/${adjustment.id}/post`,()=>dialog.getByRole('button',{name:'Ghi nhận & Cập nhật tồn kho',exact:true}).click())).status).toBe('POSTED');
      await dialog.waitFor({state:'hidden'});
      const input={items:[{variantId:secondVariant.id,quantity:1}],addressId:address.id,paymentMethod:'COD'};
      const quote=await data('POST','/me/checkout/quote',input,customerToken);
      let purchase=await data('POST','/me/orders',{...input,quoteToken:quote.quoteToken},customerToken,randomUUID());
      purchase=await data('POST',`/admin/orders/${purchase.id}/confirm`,{version:purchase.version},adminToken,randomUUID());
      await page.goto(`${origin}/orders/${purchase.id}`);
      await page.getByRole('button',{name:/Tạo lượt thanh toán mới/}).click();
      const payment=await browserSave(page,'POST',`/admin/orders/${purchase.id}/payments`,()=>dialog.getByRole('button',{name:'Tạo bản ghi thanh toán',exact:true}).click(),201);
      expect(payment).toMatchObject({reference:null,note:null});await dialog.waitFor({state:'hidden'});
      await data('POST',`/admin/payments/${payment.id}/confirm`,{},adminToken,randomUUID());
      purchase=await data('GET',`/admin/orders/${purchase.id}`);
      purchase=await data('POST',`/admin/orders/${purchase.id}/dispatch`,{version:purchase.version});
      purchase=await data('POST',`/admin/orders/${purchase.id}/complete`,{version:purchase.version});
      await page.reload();await page.getByRole('button',{name:/Lập hóa đơn từ đơn hàng/}).click();
      const bill=await browserSave(page,'POST',`/admin/orders/${purchase.id}/invoice`,()=>dialog.getByRole('button',{name:'Tạo bản nháp hóa đơn',exact:true}).click(),201);
      expect(bill.note).toBeNull();await dialog.waitFor({state:'hidden'});
      for(const clear of [false,true]){
        await page.getByRole('button',{name:/Sửa ghi chú/}).click();
        await dialog.getByRole('textbox').fill(clear?'':'Ghi chú bổ sung');
        const result=await browserSave(page,'PATCH',`/admin/invoices/${bill.id}`,()=>dialog.getByRole('button',{name:'Lưu ghi chú',exact:true}).click());
        expect(result.note).toBe(clear?'':'Ghi chú bổ sung');await dialog.waitFor({state:'hidden'});
      }
      await page.getByRole('button',{name:/Ghi nhận phát hành/}).click();
      expect((await browserSave(page,'POST',`/admin/invoices/${bill.id}/post`,()=>dialog.getByRole('button',{name:'Ghi nhận (POST)',exact:true}).click())).status).toBe('POSTED');
      await dialog.waitFor({state:'hidden'});
      await page.screenshot({path:resolve(root,'.local/admin-optional-documents.png'),fullPage:true});
    });
  },150000);

  (process.env.HALORA_BROWSER_TEST==='true'?it:it.skip)('creates and edits variants with optional fields empty through the actual admin UI',async()=>{
    const address=app.getHttpServer().address() as {port:number};
    const origin='http://127.0.0.1:5175';settings.origins.push(origin);
    const vite=resolve(dirname(require.resolve('vite/package.json',{paths:[resolve(root,'frontend/admin')]})),'bin/vite.js');
    const server=spawn(process.execPath,[vite,'--host','127.0.0.1','--port','5175','--strictPort'],{cwd:resolve(root,'frontend/admin'),env:{...process.env,VITE_API_BASE_URL:'/api/v1',API_PROXY_TARGET:`http://127.0.0.1:${address.port}`},stdio:'ignore',windowsHide:true});
    const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:process.platform==='win32'?{channel:'chrome'}:{})});
    try{
      for(let i=0;i<100;i++){try{if((await fetch(`${origin}/login`)).ok)break;}catch{}await new Promise(ok=>setTimeout(ok,100));}
      const page=await browser.newPage();
      await page.goto(`${origin}/login`);
      await page.getByLabel('Tên đăng nhập hoặc Email').fill(username);
      await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
      const loaded=page.waitForResponse(r=>r.url().includes('/admin/dashboard')&&r.status()===200);
      await page.getByRole('button',{name:'Đăng nhập hệ thống'}).click();await loaded;
      await page.getByRole('heading',{name:'Tổng quan hệ thống'}).waitFor();
      await page.goto(`${origin}/products/${product.id}`);
      await page.getByRole('button',{name:/Thêm biến thể mới/}).click();
      const dialog=page.getByRole('dialog');
      await dialog.getByLabel(/Mã SKU biến thể/).fill('SKU99');
      await dialog.getByLabel(/Mã SKU biến thể/).fill('');
      await dialog.getByLabel('Tên biến thể',{exact:true}).fill('Biến thể không có quy cách');
      await dialog.getByLabel('Giá bán (VND)',{exact:true}).fill('287.100');
      await dialog.getByRole('button',{name:'Tạo biến thể',exact:true}).click();
      await dialog.getByText(/không dùng dấu chấm hoặc dấu phẩy/).waitFor();
      await dialog.getByLabel('Giá bán (VND)',{exact:true}).fill('287100');
      const created=page.waitForResponse(r=>r.url().endsWith(`/products/${product.id}/variants`)&&r.request().method()==='POST');
      await dialog.getByRole('button',{name:'Tạo biến thể',exact:true}).click();
      const response=await created;expect(response.status()).toBe(201);
      const saved=(await response.json()).data;
      expect(saved).toMatchObject({name:'Biến thể không có quy cách',color:null,volumeMl:null,weightGrams:null,referenceCostPrice:null,salePrice:'287100',stockQuantity:0});
      expect(saved.sku).toMatch(/^SKU[0-9]{2,}$/);
      expect(response.request().postDataJSON()).not.toHaveProperty('sku');
      await dialog.waitFor({state:'hidden'});
      await page.reload();
      await page.getByRole('button',{name:`Sửa biến thể ${saved.sku}`,exact:true}).click();
      await dialog.getByLabel(/Màu sắc/).fill('Đỏ');
      await dialog.getByLabel(/Dung tích \(ml\)/).fill('30');
      await dialog.getByLabel(/Khối lượng \(g\)/).fill('4');
      await dialog.getByLabel(/Giá vốn tham khảo/).fill('0');
      const update=()=>page.waitForResponse(r=>r.url().endsWith(`/variants/${saved.id}`)&&r.request().method()==='PATCH');
      let updated=update();await dialog.getByRole('button',{name:'Lưu thay đổi',exact:true}).click();
      let result=await updated;expect(result.status()).toBe(200);
      expect((await result.json()).data).toMatchObject({color:'Đỏ',volumeMl:30,weightGrams:4,referenceCostPrice:'0'});
      await dialog.waitFor({state:'hidden'});
      await page.reload();await page.getByRole('button',{name:`Sửa biến thể ${saved.sku}`,exact:true}).click();
      for(const label of [/Màu sắc/,/Dung tích \(ml\)/,/Khối lượng \(g\)/,/Giá vốn tham khảo/])await dialog.getByLabel(label).fill('');
      updated=update();await dialog.getByRole('button',{name:'Lưu thay đổi',exact:true}).click();
      result=await updated;expect(result.status()).toBe(200);
      expect((await result.json()).data).toMatchObject({color:null,volumeMl:null,weightGrams:null,referenceCostPrice:null,salePrice:'287100'});
      await dialog.waitFor({state:'hidden'});
      const listed=await endpoint('GET',`/admin/products/${product.id}/variants`);expect(listed.status).toBe(200);
      const persisted=(listed.body.data as Row[]).find(item=>item.id===saved.id);
      expect(persisted).toMatchObject({color:null,volumeMl:null,weightGrams:null,referenceCostPrice:null,salePrice:'287100',stockQuantity:0});
      await page.screenshot({path:resolve(root,'.local/variant-optional-fields.png'),fullPage:true});
    }finally{await browser.close();server.kill();}
  },120000);

  (process.env.HALORA_BROWSER_TEST==='true'?it:it.skip)('logs into the actual admin UI, reads API data and restores the cookie session',async()=>{
    const address=app.getHttpServer().address() as {port:number};
    const origin='http://127.0.0.1:5175';settings.origins.push(origin);
    const vite=resolve(dirname(require.resolve('vite/package.json',{paths:[resolve(root,'frontend/admin')]})),'bin/vite.js');
    const server=spawn(process.execPath,[vite,'--host','127.0.0.1','--port','5175','--strictPort'],{cwd:resolve(root,'frontend/admin'),env:{...process.env,VITE_API_BASE_URL:'/api/v1',API_PROXY_TARGET:`http://127.0.0.1:${address.port}`},stdio:'ignore',windowsHide:true});
    const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:process.platform==='win32'?{channel:'chrome'}:{})});
    try{
      for(let i=0;i<100;i++){try{const res=await fetch(`${origin}/login`);if(res.ok)break;}catch{}await new Promise(ok=>setTimeout(ok,100));}
      const page=await browser.newPage();
      await page.goto(`${origin}/login`);
      await page.getByLabel('Tên đăng nhập hoặc Email').fill(username);
      await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
      const loaded=page.waitForResponse(r=>r.url().includes('/admin/dashboard')&&r.status()===200);
      await page.getByRole('button',{name:'Đăng nhập hệ thống'}).click();await loaded;
      await page.getByRole('heading',{name:'Tổng quan hệ thống'}).waitFor();
      await page.goto(`${origin}/categories`);
      await page.getByRole('cell',{name:categoryInput.name,exact:true}).waitFor();
      await page.reload();
      await page.getByRole('cell',{name:categoryInput.name,exact:true}).waitFor();
      expect(page.url()).toContain('/categories');
      await page.screenshot({path:resolve(root,'.local/admin-integration.png'),fullPage:true});
      const thumbnailImage=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM1sAAAAASUVORK5CYII=','base64');
      for(const [resource,code] of [['products',String(product.code)],['brands',String(brand.code)]]){
        await page.goto(`${origin}/${resource}`);
        const row=page.getByRole('row').filter({has:page.getByRole('cell',{name:code,exact:true})});
        await row.getByRole('button',{name:`Tải ảnh đại diện ${code}`,exact:true}).click();
        const uploadResponse=page.waitForResponse(r=>r.url().endsWith('/admin/media')&&r.request().method()==='POST');
        await page.getByRole('dialog').locator('input[type="file"]').setInputFiles({name:'thumbnail-browser.png',mimeType:'image/png',buffer:thumbnailImage});
        const uploaded=await uploadResponse;expect(uploaded.status()).toBe(201);
        const uploadedMedia=(await uploaded.json()).data as {url:string};uploadedFiles.push(new URL(uploadedMedia.url).pathname.split('/').pop()!);
        const thumbnailSaved=page.waitForResponse(r=>r.url().includes(`/admin/${resource}/`)&&r.url().endsWith('/thumbnail')&&r.request().method()==='PUT');
        await page.getByRole('button',{name:'Lưu ảnh đại diện',exact:true}).click();expect((await thumbnailSaved).status()).toBe(200);
        await row.locator('img').waitFor();
        await page.waitForFunction(url=>Array.from(document.images).some(image=>image.src===url&&image.naturalWidth>0),uploadedMedia.url);
        await page.reload();await row.locator('img').waitFor();
        await page.screenshot({path:resolve(root,`.local/${resource}-thumbnail-integration.png`),fullPage:true});
      }
      const uiHeader={type:'PRODUCT',name:'Chương trình kiểm tra giao diện ưu đãi',description:null,startsAt:new Date(Date.now()+86400000).toISOString(),endsAt:new Date(Date.now()+2*86400000).toISOString(),status:'ACTIVE'};
      const uiPromotion=await data('POST','/admin/promotions',uiHeader);
      const uiOrderPromotion=await data('POST','/admin/promotions',{...uiHeader,type:'ORDER'});
      const uiVoucherPromotion=await data('POST','/admin/promotions',{...uiHeader,type:'VOUCHER'});
      const uiProductRule=await data('POST',`/admin/promotions/${uiPromotion.id}/product-rules`,{productId:product.id,variantId:null,discountPercent:'5.00',minQuantity:0,maxDiscountAmount:null});
      const uiOrderRule=await data('POST',`/admin/promotions/${uiOrderPromotion.id}/order-rules`,{minOrderAmount:'0',discountPercent:'5.00',maxDiscountAmount:null});
      const uiVoucher=await data('POST',`/admin/promotions/${uiVoucherPromotion.id}/vouchers`,{discountPercent:'5.00',minOrderAmount:'0',maxDiscountAmount:null,maxUses:0,perCustomerLimit:0,status:'ACTIVE'});
      for(const [label,resource,item,program] of [
        ['Khuyến mãi theo sản phẩm','product-rules',uiProductRule,uiPromotion],
        ['Khuyến mãi theo hóa đơn','order-rules',uiOrderRule,uiOrderPromotion],
        ['Khuyến mãi theo voucher','vouchers',uiVoucher,uiVoucherPromotion],
      ] as const){
        await page.goto(`${origin}/promotions`);
        await page.getByRole('button',{name:`Chỉnh sửa chương trình ${program.code}`,exact:true}).click();
        const dialog=page.getByRole('dialog',{name:'Chỉnh sửa chương trình khuyến mãi'});
        await dialog.getByLabel('Cách giảm giá',{exact:true}).waitFor();
        expect(await dialog.getByRole('table').count()).toBe(0);expect(await dialog.getByRole('button',{name:/Thêm ưu đãi/}).count()).toBe(0);
        expect(new URL(page.url()).pathname).toBe('/promotions');
        await dialog.getByLabel('Phần trăm giảm',{exact:true}).fill('12.50');
        await dialog.getByLabel(resource==='vouchers'?'Số tiền giảm tối đa (VND)':'Trần giảm (VND)',{exact:false}).fill('0');
        await dialog.getByLabel('Tên chương trình khuyến mãi',{exact:true}).fill(`Đã sửa ${program.code} cùng ưu đãi`);
        const savedPromotion=page.waitForResponse(r=>r.url().includes(`/promotions/${program.id}/${resource}/${item.id}`)&&r.request().method()==='PATCH');
        await dialog.getByRole('button',{name:'Lưu thay đổi',exact:true}).click();expect((await savedPromotion).status()).toBe(200);await dialog.waitFor({state:'hidden'});
        await page.reload();await page.getByRole('button',{name:`Chỉnh sửa chương trình ${program.code}`,exact:true}).click();
        await page.waitForFunction(()=>document.querySelector<HTMLInputElement>('input[id="conditions_0_discountPercent"]')?.value==='12.50');
        expect(await dialog.getByLabel('Tên chương trình khuyến mãi',{exact:true}).inputValue()).toBe(`Đã sửa ${program.code} cùng ưu đãi`);
        expect((await db.one(`SELECT max_discount_amount FROM ${resource==='product-rules'?'product_promotion_rules':resource==='order-rules'?'order_promotion_rules':'vouchers'} WHERE id=$1`,[item.id])).maxDiscountAmount).toBe('0');
        if(resource==='vouchers')await page.screenshot({path:resolve(root,'.local/promotion-direct-editor.png'),fullPage:true});
        await dialog.getByRole('button',{name:'Hủy',exact:true}).click();await dialog.waitFor({state:'hidden'});
        await page.goto(`${origin}/promotions/${program.id}`);await dialog.waitFor();expect(new URL(page.url()).pathname).toBe('/promotions');
        await page.waitForFunction(()=>document.querySelector<HTMLInputElement>('input[id="conditions_0_discountPercent"]')?.value==='12.50');
        await dialog.getByRole('button',{name:'Hủy',exact:true}).click();await dialog.waitFor({state:'hidden'});
      }
      await page.screenshot({path:resolve(root,'.local/promotion-management-integration.png'),fullPage:true});

      await page.goto(`${origin}/roles`);
      await page.getByLabel('Tìm tài khoản',{exact:true}).fill('integration_assign');
      await page.getByRole('button',{name:/TK[0-9]+ · integration_assign$/}).click();
      await page.getByRole('checkbox',{name:'Kho',exact:true}).uncheck();
      await page.getByRole('checkbox',{name:'Bán hàng',exact:true}).check();
      const assignedByUI=page.waitForResponse(r=>r.url().includes('/admin/accounts/')&&r.url().endsWith('/access')&&r.request().method()==='PUT');
      await page.getByRole('button',{name:'Lưu phân quyền',exact:true}).click();
      const assignmentResponse=await assignedByUI;
      if(assignmentResponse.status()!==200)throw new Error(`Role UI save: ${assignmentResponse.status()} ${await assignmentResponse.text()}`);
      await page.reload();expect(await page.getByRole('checkbox',{name:'Bán hàng',exact:true}).isChecked()).toBe(true);
      expect(await page.getByRole('button',{name:'Lưu danh sách quyền'}).count()).toBe(0);
      await page.screenshot({path:resolve(root,'.local/role-assignment-integration.png'),fullPage:true});
      await page.goto(`${origin}/profile`);
      await page.getByLabel('Họ và tên',{exact:true}).fill('Quản trị sửa hồ sơ qua web');
      await page.getByLabel(/^(Email|Địa chỉ Email)$/).fill(`browser-admin-${name}@example.test`);
      await page.getByLabel('Số điện thoại',{exact:true}).fill('0900000099');
      const saved=page.waitForResponse(r=>r.url().endsWith('/auth/profile')&&r.request().method()==='PATCH'&&r.status()===200);
      await page.getByRole('button',{name:'Lưu thông tin cá nhân'}).click();await saved;
      await page.locator('header').getByText('Quản trị sửa hồ sơ qua web',{exact:true}).waitFor();
      expect(await page.getByText('Quyền hạn được cấp',{exact:false}).count()).toBe(0);
      await page.reload();
      await page.waitForFunction(()=>document.querySelector<HTMLInputElement>('#fullName')?.value==='Quản trị sửa hồ sơ qua web');
      await page.screenshot({path:resolve(root,'.local/profile-integration.png'),fullPage:true});
    }finally{await browser.close();server.kill();}
  },120000);
});
