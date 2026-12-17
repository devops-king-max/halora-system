import { config } from 'dotenv';
import { resolve, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { chromium, Page } from 'playwright';
import { Client } from 'pg';
import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { createApp } from '../src/app/app';
import { root, settings } from '../src/core/config';
import { Database, Row } from '../src/core/db';
import { ruleDiscount, bestProductRule } from '../src/modules/promotions/promotion-pricing';

describe('Promotion integer calculations',()=>{
  it('caps fixed discounts at the base and honors zero caps without floating point',()=>{
    expect(ruleDiscount(999999999999999999n,{discountType:'FIXED',discountAmount:'999999999999999998',maxDiscountAmount:null})).toBe(999999999999999998n);
    expect(ruleDiscount(10n,{discountType:'FIXED',discountAmount:'100',maxDiscountAmount:null})).toBe(10n);
    expect(ruleDiscount(10n,{discountType:'FIXED',discountAmount:'100',maxDiscountAmount:'0'})).toBe(0n);
  });
  it('selects one best qualifying product rule and applies a fixed amount once per line',()=>{
    const v={id:'variant',productId:'product',salePrice:'300000'};
    const percent={id:'a',productId:'product',variantId:null,minQuantity:1,discountPercent:'20',maxDiscountAmount:null};
    const fixed={...percent,id:'b',minQuantity:2,discountType:'FIXED',discountPercent:'0',discountAmount:'150000'};
    expect(bestProductRule([percent,fixed],v,1).amount).toBe(60000n);
    expect(bestProductRule([percent,fixed],v,2)).toEqual({rule:fixed,amount:150000n});
    expect(bestProductRule([percent,fixed],v,3).amount).toBe(180000n);
  });
});

config({path:resolve(root,'.env.test.local'),quiet:true});
const configured=process.env.TEST_DATABASE_URL;
(configured?describe:describe.skip)('Promotion checkout on disposable PostgreSQL',()=>{
  const name=`halora_test_${randomUUID().replaceAll('-','')}`,password=randomUUID()+'Aa1!';
  let maintenance:Client,app:INestApplication,db:Database,admin='',product:Row,variant:Row;
  const buyers:{token:string;addressId:unknown}[]=[];
  const endpoint=(method:string,path:string,body?:unknown,token=admin,key?:string)=>{
    const agent=request(app.getHttpServer());
    const req=method==='GET'?agent.get('/api/v1'+path):method==='POST'?agent.post('/api/v1'+path):method==='PATCH'?agent.patch('/api/v1'+path):method==='PUT'?agent.put('/api/v1'+path):agent.delete('/api/v1'+path);
    if(token)req.set('Authorization','Bearer '+token);if(key)req.set('Idempotency-Key',key);
    return body===undefined?req:req.send(body as object);
  };
  const data=async(method:string,path:string,body?:unknown,token=admin,key?:string):Promise<Row>=>{
    const response=await endpoint(method,path,body,token,key);
    if(response.status>=400)throw new Error(`${method} ${path}: ${response.status} ${JSON.stringify(response.body)}`);
    return response.body.data;
  };
  const program=(type:string,extra:Row={})=>data('POST','/admin/promotions',{type,name:'Ưu đãi kiểm thử',description:null,startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+86400000).toISOString(),status:'ACTIVE',...extra});
  const input=(buyer=0,quantity=1,voucherCode?:unknown)=>({items:[{variantId:variant.id,quantity}],addressId:buyers[buyer].addressId,paymentMethod:'BANK_TRANSFER',...(voucherCode?{voucherCode}:{})});
  const quote=(body:Row,buyer=0)=>data('POST','/me/checkout/quote',body,buyers[buyer].token);
  const place=async(body:Row,buyer=0)=>{const q=await quote(body,buyer);return data('POST','/me/orders',{...body,quoteToken:q.quoteToken},buyers[buyer].token,randomUUID());};
  const cancel=async(order:Row,buyer=0)=>{const current=await data('GET',`/me/orders/${order.id}`,undefined,buyers[buyer].token);return data('POST',`/me/orders/${order.id}/cancel`,{version:current.version,reason:'Kết thúc kiểm thử'},buyers[buyer].token);};
  const percent={discountPercent:'20',maxDiscountAmount:null};
  beforeAll(async()=>{
    const url=new URL(configured!);url.pathname='/postgres';maintenance=new Client({connectionString:url.toString(),connectionTimeoutMillis:5000});await maintenance.connect();
    await maintenance.query(`CREATE DATABASE "${name}"`);url.pathname='/'+name;process.env.DATABASE_URL=url.toString();process.env.VALIDATE_RESPONSES='true';
    execFileSync(process.execPath,[require.resolve('tsx/cli'),resolve(root,'backend/api/scripts/migrate.ts')],{env:process.env,stdio:'pipe'});
    execFileSync(process.execPath,[require.resolve('tsx/cli'),resolve(root,'backend/api/scripts/bootstrap.ts')],{env:{...process.env,BOOTSTRAP_ADMIN_USERNAME:'promotion_admin',BOOTSTRAP_ADMIN_EMAIL:'admin@example.test',BOOTSTRAP_ADMIN_PASSWORD:password,BOOTSTRAP_ADMIN_FULL_NAME:'Quản trị kiểm thử',BOOTSTRAP_ADMIN_PHONE:'0900000000'},stdio:'pipe'});
    app=await createApp();await app.listen(0,'127.0.0.1');db=app.get(Database);
    admin=String((await data('POST','/auth/staff/login',{identifier:'promotion_admin',password},'')).accessToken);
    for(let i=0;i<2;i++){
      await data('POST','/auth/customer/register',{fullName:'Khách kiểm thử',username:'buyer'+i,email:`buyer${i}@example.test`,phone:'0900000001',password},'');
      const token=String((await data('POST','/auth/customer/login',{identifier:'buyer'+i,password},'')).accessToken);
      const address=await data('POST','/me/addresses',{recipientName:'Khách kiểm thử',recipientPhone:'0900000001',addressLine:'Địa chỉ kiểm thử',provinceName:'Hồ Chí Minh',wardName:'Phường kiểm thử',isDefault:true},token);buyers.push({token,addressId:address.id});
    }
    const category=await data('POST','/admin/categories',{name:'Loại kiểm thử',description:null,status:'ACTIVE'}),brand=await data('POST','/admin/brands',{name:'Thương hiệu kiểm thử',description:null,status:'ACTIVE'});
    product=await data('POST','/admin/products',{name:'Sản phẩm kiểm thử',slug:name,categoryId:category.id,brandId:brand.id,description:null,ingredients:null,benefits:null,isFeatured:true,status:'ACTIVE'});
    variant=await data('POST',`/admin/products/${product.id}/variants`,{name:'Biến thể kiểm thử',color:null,volumeMl:null,weightGrams:null,salePrice:'300000',referenceCostPrice:null,lowStockThreshold:1,status:'ACTIVE'});
    const adjustment=await data('POST','/admin/inventory-adjustments',{reason:'Kho kiểm thử',items:[{variantId:variant.id,quantityDelta:100}]});await data('POST',`/admin/inventory-adjustments/${adjustment.id}/post`,{version:adjustment.version},admin,randomUUID());
  },120000);
  beforeEach(async()=>{await db.query("UPDATE promotions SET status='PAUSED' WHERE status='ACTIVE'");});
  afterAll(async()=>{
    if(app)await app.close();if(maintenance){await maintenance.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1',[name]);await maintenance.query(`DROP DATABASE IF EXISTS "${name}"`);await maintenance.end();}delete process.env.DATABASE_URL;
  });
  it('returns the catalog price range for active variants, promotions, equal prices and no variants',async()=>{
    const item=await data('POST','/admin/products',{name:'Khoảng giá kiểm thử',slug:randomUUID(),categoryId:product.categoryId,brandId:product.brandId,description:null,ingredients:null,benefits:null,isFeatured:false,status:'ACTIVE'});
    const createdSkus:Row[]=[];let rangePromotion:Row|undefined;
    try {
    const detail=()=>data('GET',`/products/${item.id}`,undefined,'');
    const summary=async()=>{
      const list=await endpoint('GET',`/products?search=${item.code}`,undefined,'');
      expect(list.status).toBe(200);return list.body.data.find((p:Row)=>p.id===item.id);
    };
    expect(await detail()).toMatchObject({discountedPriceFrom:null,discountedPriceTo:null});
    expect(await summary()).toMatchObject({discountedPriceFrom:null,discountedPriceTo:null});
    const sku=async(salePrice:string,status='ACTIVE')=>{const v=await data('POST',`/admin/products/${item.id}/variants`,{name:'Quy cách kiểm thử',color:null,volumeMl:null,weightGrams:null,referenceCostPrice:null,salePrice,lowStockThreshold:0,status});createdSkus.push(v);return v;};
    await sku('200000');
    expect(await summary()).toMatchObject({discountedPriceFrom:'200000',discountedPriceTo:'200000'});
    const high=await sku('400000');await sku('1','INACTIVE');await sku('999999999999999999','INACTIVE');
    for(const read of [detail,summary])expect(await read()).toMatchObject({discountedPriceFrom:'200000',discountedPriceTo:'400000'});
    const p=rangePromotion=await program('PRODUCT');
    await data('POST',`/admin/promotions/${p.id}/product-rules`,{productId:item.id,variantId:high.id,minQuantity:1,discountType:'FIXED',discountAmount:'300000',discountPercent:'0',maxDiscountAmount:null});
    for(const read of [detail,summary])expect(await read()).toMatchObject({originalPriceFrom:'400000',discountedPriceFrom:'100000',discountedPriceTo:'200000'});
    expect(await data('GET',`/products/${item.id}?quantity=3`,undefined,'')).toMatchObject({discountedPriceFrom:'100000',discountedPriceTo:'200000'});
    await data('PATCH',`/admin/products/${item.id}/variants/${high.id}`,{name:high.name,color:null,volumeMl:null,weightGrams:null,referenceCostPrice:null,salePrice:'200000',lowStockThreshold:0,status:'ACTIVE',version:high.version});
    await db.query("UPDATE promotions SET status='PAUSED' WHERE id=$1",[p.id]);
    expect(await summary()).toMatchObject({discountedPriceFrom:'200000',discountedPriceTo:'200000'});
    await sku('0');
    expect(await summary()).toMatchObject({discountedPriceFrom:'0',discountedPriceTo:'200000'});
    } finally {
      if(rangePromotion)await data('DELETE',`/admin/promotions/${rangePromotion.id}`);
      for(const v of createdSkus)await data('DELETE',`/admin/products/${item.id}/variants/${v.id}`);
      await data('DELETE',`/admin/products/${item.id}`);
    }
  });
  it('applies all three types, reports live catalog/cart prices, persists exact totals and preserves snapshots',async()=>{
    const p=await program('PRODUCT'),o=await program('ORDER'),v=await program('VOUCHER');
    const rule=await data('POST',`/admin/promotions/${p.id}/product-rules`,{...percent,productId:product.id,variantId:null,minQuantity:1});
    await data('POST',`/admin/promotions/${o.id}/order-rules`,{discountType:'FIXED',discountAmount:'50000',discountPercent:'0',minOrderAmount:'400000',maxDiscountAmount:null});
    const voucher=await data('POST',`/admin/promotions/${v.id}/vouchers`,{discountPercent:'10',minOrderAmount:'0',maxDiscountAmount:'100000',maxUses:10,perCustomerLimit:2,status:'ACTIVE'});
    const detail=await data('GET',`/products/${product.id}`,undefined,'');expect((detail.variants as Row[])[0]).toMatchObject({salePrice:'300000',discountedPrice:'240000',productDiscountAmount:'60000'});
    const list=await endpoint('GET','/products',undefined,'');expect(list.body.data[0]).toMatchObject({originalPriceFrom:'300000',discountedPriceFrom:'240000'});
    const body=input(0,2,voucher.code),q=await quote(body),cart=await data('POST','/me/cart/quote',{items:body.items,voucherCode:voucher.code},buyers[0].token);
    expect(cart.amounts).toEqual(q.amounts);expect(q.amounts).toMatchObject({subtotalAmount:'600000',productDiscountAmount:'120000',orderDiscountAmount:'50000',voucherDiscountAmount:'43000',totalAmount:'417000'});
    const key=randomUUID(),saved=await data('POST','/me/orders',{...body,quoteToken:q.quoteToken},buyers[0].token,key);
    expect((await data('POST','/me/orders',{...body,quoteToken:q.quoteToken},buyers[0].token,key)).id).toBe(saved.id);
    expect(await db.one('SELECT total_amount,product_discount_amount,order_discount_amount,voucher_discount_amount FROM orders WHERE id=$1',[saved.id])).toMatchObject({totalAmount:'417000',productDiscountAmount:'120000',orderDiscountAmount:'50000',voucherDiscountAmount:'43000'});
    await data('PATCH',`/admin/promotions/${p.id}/product-rules/${rule.id}`,{...percent,discountPercent:'50',productId:product.id,variantId:null,minQuantity:1,version:rule.version});
    expect((await data('GET',`/me/orders/${saved.id}`,undefined,buyers[0].token)).amounts).toEqual(q.amounts);
    await cancel(saved);
  });
  it('chooses the best product offer, respects quantity thresholds and rechecks voucher/order minimums after cart changes',async()=>{
    const p=await program('PRODUCT'),o=await program('ORDER'),v=await program('VOUCHER');
    await data('POST',`/admin/promotions/${p.id}/product-rules`,{...percent,productId:product.id,variantId:null,minQuantity:1});
    await data('POST',`/admin/promotions/${p.id}/product-rules`,{discountType:'FIXED',discountAmount:'150000',discountPercent:'0',maxDiscountAmount:null,productId:product.id,variantId:variant.id,minQuantity:2});
    await data('POST',`/admin/promotions/${o.id}/order-rules`,{...percent,minOrderAmount:'400000'});
    const voucher=await data('POST',`/admin/promotions/${v.id}/vouchers`,{...percent,minOrderAmount:'300000',maxUses:null,perCustomerLimit:2,status:'ACTIVE'});
    expect((await quote(input(0,2,voucher.code))).amounts).toMatchObject({productDiscountAmount:'150000',orderDiscountAmount:'90000',voucherDiscountAmount:'72000'});
    const smaller=await quote(input());expect(smaller.amounts).toMatchObject({productDiscountAmount:'60000',orderDiscountAmount:'0'});
    const rejected=await endpoint('POST','/me/cart/quote',{items:input().items,voucherCode:voucher.code},buyers[0].token);expect(rejected.status).toBe(409);expect(rejected.body.error.message).toContain('300000');
    expect(((await data('GET',`/products/${product.id}?quantity=2`,undefined,'')).variants as Row[])[0].lineTotal).toBe('450000');
  });
  it('distinguishes missing, disabled, scheduled, expired and exhausted vouchers and protects permissions',async()=>{
    const missing=await endpoint('POST','/me/cart/quote',{items:input().items,voucherCode:'VC999999'},buyers[0].token);expect(missing.body.error.message).toContain('không tồn tại');
    for(const extra of [{startsAt:new Date(Date.now()+60000).toISOString()},{endsAt:new Date(Date.now()-1000).toISOString()},{maxUses:0}]){
      const p=await program('VOUCHER',extra),v=await data('POST',`/admin/promotions/${p.id}/vouchers`,{...percent,minOrderAmount:'0',maxUses:null,perCustomerLimit:1,status:'ACTIVE'});
      expect((await endpoint('POST','/me/checkout/quote',input(0,1,v.code),buyers[0].token)).status).toBe(409);
    }
    const p=await program('VOUCHER');const v=await data('POST',`/admin/promotions/${p.id}/vouchers`,{...percent,minOrderAmount:'0',maxUses:0,perCustomerLimit:1,status:'ACTIVE'});
    expect((await endpoint('POST','/me/checkout/quote',input(0,1,v.code),buyers[0].token)).body.error.code).toBe('VOUCHER_LIMIT_REACHED');
    const stopped=await data('PATCH',`/admin/promotions/${p.id}/vouchers/${v.id}`,{...percent,minOrderAmount:'0',maxUses:0,perCustomerLimit:1,status:'INACTIVE',version:v.version});
    expect((await endpoint('POST','/me/checkout/quote',input(0,1,stopped.code),buyers[0].token)).body.error.message).toContain('ngừng');
    expect((await endpoint('POST','/admin/promotions',{type:'ORDER',name:'Không được phép',description:null,startsAt:p.startsAt,endsAt:p.endsAt,status:'ACTIVE'},buyers[0].token)).status).toBe(403);
  });
  it('serializes two buyers for a program final use, counts once per order and returns capacity on cancellation',async()=>{
    const p=await program('ORDER',{maxUses:1});await data('POST',`/admin/promotions/${p.id}/order-rules`,{...percent,minOrderAmount:'0'});
    const a=input(0),b=input(1),qa=await quote(a),qb=await quote(b,1);
    const responses=await Promise.all([endpoint('POST','/me/orders',{...a,quoteToken:qa.quoteToken},buyers[0].token,randomUUID()),endpoint('POST','/me/orders',{...b,quoteToken:qb.quoteToken},buyers[1].token,randomUUID())]);
    expect(responses.map(r=>r.status).sort()).toEqual([201,409]);expect(responses.find(r=>r.status===409)!.body.error.code).toBe('QUOTE_CHANGED');
    const i=responses[0].status===201?0:1,order=responses[i].body.data;
    expect((await data('GET',`/admin/promotions/${p.id}`)).committedUses).toBe(1);
    const current=await data('GET',`/admin/promotions/${p.id}`);expect((await endpoint('PATCH',`/admin/promotions/${p.id}`,{...current,maxUses:0,version:current.version})).status).toBe(400);
    // Send only input fields to verify the business guard as well as the schema.
    expect((await endpoint('PATCH',`/admin/promotions/${p.id}`,{type:p.type,name:p.name,description:null,startsAt:p.startsAt,endsAt:p.endsAt,status:'ACTIVE',maxUses:0,version:current.version})).status).toBe(409);
    await cancel(order,i);expect((await data('GET',`/admin/promotions/${p.id}`)).committedUses).toBe(0);
    const retried=await place(input(1-i),1-i);await cancel(retried,1-i);
  });
  it('keeps failed manual payments retryable and releases voucher holds once on cancellation',async()=>{
    const p=await program('VOUCHER');const v=await data('POST',`/admin/promotions/${p.id}/vouchers`,{...percent,minOrderAmount:'0',maxUses:1,perCustomerLimit:1,status:'ACTIVE'});
    const saved=await place(input(0,1,v.code));
    const payment=await data('POST',`/admin/orders/${saved.id}/payments`,{method:'BANK_TRANSFER',amount:saved.totalAmount});await data('POST',`/admin/payments/${payment.id}/fail`,{note:'Đối soát không thành công'});
    expect((await db.one('SELECT status FROM voucher_redemptions WHERE order_id=$1',[saved.id])).status).toBe('HELD');
    const cancelled=await cancel(saved);expect((await db.one('SELECT status FROM voucher_redemptions WHERE order_id=$1',[saved.id])).status).toBe('RELEASED');
    expect((await endpoint('POST',`/me/orders/${saved.id}/cancel`,{version:cancelled.version,reason:'Lặp'},buyers[0].token)).status).toBe(409);
    const replacement=await place(input(1,1,v.code),1);await cancel(replacement,1);
  });
  it('rechecks expired offers at placement and refresh never reserves or doubles discounts',async()=>{
    const p=await program('PRODUCT'),rule=await data('POST',`/admin/promotions/${p.id}/product-rules`,{...percent,productId:product.id,variantId:null,minQuantity:1});
    const body=input(),first=await quote(body),second=await quote(body);expect(first.amounts).toEqual(second.amounts);
    expect((await data('GET',`/admin/promotions/${p.id}`)).committedUses).toBe(0);
    await db.query("UPDATE promotions SET ends_at=clock_timestamp()-interval '1 second' WHERE id=$1",[p.id]);
    const rejected=await endpoint('POST','/me/orders',{...body,quoteToken:first.quoteToken},buyers[0].token,randomUUID());expect(rejected.body.error.code).toBe('QUOTE_CHANGED');
    expect((await quote(body)).amounts).toMatchObject({productDiscountAmount:'0',totalAmount:'330000'});
    expect((await data('DELETE',`/admin/promotions/${p.id}/product-rules/${rule.id}`))).toBeUndefined();
  });
  it('supports fixed vouchers, customer limits, zero caps and discounts larger than the remaining merchandise',async()=>{
    const p=await program('VOUCHER'),v=await data('POST',`/admin/promotions/${p.id}/vouchers`,{discountType:'FIXED',discountAmount:'999999999999999999',discountPercent:'0',minOrderAmount:'0',maxDiscountAmount:null,maxUses:null,perCustomerLimit:1,status:'ACTIVE'});
    const saved=await place(input(0,1,v.code));expect(saved.amounts).toMatchObject({voucherDiscountAmount:'300000',totalAmount:'30000'});
    const rejected=await endpoint('POST','/me/checkout/quote',input(0,1,v.code),buyers[0].token);expect(rejected.body.error.code).toBe('VOUCHER_LIMIT_REACHED');
    expect((await quote(input(1,1,v.code),1)).amounts).toMatchObject({voucherDiscountAmount:'300000',totalAmount:'30000'});
    await cancel(saved);
    await data('PATCH',`/admin/promotions/${p.id}/vouchers/${v.id}`,{discountType:'FIXED',discountAmount:'50000',discountPercent:'0',minOrderAmount:'0',maxDiscountAmount:'0',maxUses:null,perCustomerLimit:1,status:'ACTIVE',version:v.version});
    expect((await quote(input(0,1,v.code))).amounts).toMatchObject({voucherDiscountAmount:'0',totalAmount:'330000'});
    expect((await endpoint('POST',`/admin/promotions/${p.id}/vouchers`,{discountType:'FIXED',discountAmount:'10000',discountPercent:'10',minOrderAmount:'0',maxDiscountAmount:null,maxUses:null,perCustomerLimit:1,status:'ACTIVE'})).status).toBe(400);
  });
  const voucherInput=async(extra:Row={})=>({name:'Voucher tinh gọn',code:(await data('POST','/admin/promotions/voucher-code')).code,discountType:'PERCENT',discountValue:'20',startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+86400000).toISOString(),status:'ACTIVE',...extra});
  const updateVoucherProgram=(saved:Row,body:Row)=>data('PUT',`/admin/promotions/${(saved.promotion as Row).id}/voucher-program`,{...body,version:(saved.promotion as Row).version,voucherVersion:(saved.voucher as Row).version});
  it('saves compact voucher programs atomically with normalized codes, defaults and one cap/status',async()=>{
    const codes=await Promise.all(Array.from({length:8},()=>data('POST','/admin/promotions/voucher-code')));
    expect(new Set(codes.map(row=>row.code)).size).toBe(8);
    const body=await voucherInput({code:' beauty01 '});
    const saved=await data('POST','/admin/promotions/voucher-programs',body);
    expect(saved.promotion).toMatchObject({type:'VOUCHER',description:null,maxUses:null,status:'ACTIVE',hasConditions:true});
    expect(saved.voucher).toMatchObject({code:'BEAUTY01',discountPercent:'20.00',minOrderAmount:'0',maxDiscountAmount:null,maxUses:null,perCustomerLimit:1,status:'ACTIVE'});
    const count=await db.one('SELECT count(*)::integer AS count FROM promotions');
    const duplicate=await endpoint('POST','/admin/promotions/voucher-programs',body);expect(duplicate.status).toBe(409);expect(duplicate.body.error.fieldErrors.code).toBeDefined();
    expect(await db.one('SELECT count(*)::integer AS count FROM promotions')).toEqual(count);
    for(const extra of [{code:''},{code:'   '},{code:'X'.repeat(256)},{discountValue:'0'},{discountValue:'101'},{discountValue:'1.234'},{perCustomerLimit:0},{perCustomerLimit:1.5},{endsAt:body.startsAt},{discountType:'FIXED',discountValue:'1.5'},{discountType:'FIXED',discountValue:'10',maxDiscountAmount:'5'}]){
      expect((await endpoint('POST','/admin/promotions/voucher-programs',{...body,...extra})).status).toBe(400);
    }
    const changed={...body,code:(saved.voucher as Row).code,discountType:'FIXED',discountValue:'10000',maxUses:5,perCustomerLimit:2,status:'PAUSED'};
    const updated=await updateVoucherProgram(saved,changed);
    expect(updated.promotion).toMatchObject({maxUses:null,status:'PAUSED'});expect(updated.voucher).toMatchObject({discountType:'FIXED',discountAmount:'10000',discountPercent:'0.00',maxDiscountAmount:null,maxUses:5,perCustomerLimit:2,status:'ACTIVE'});
    const stale=await endpoint('PUT',`/admin/promotions/${(saved.promotion as Row).id}/voucher-program`,{...changed,version:(saved.promotion as Row).version,voucherVersion:(saved.voucher as Row).version});expect(stale.status).toBe(409);
    expect((await endpoint('DELETE',`/admin/promotions/${(saved.promotion as Row).id}`)).status).toBe(204);
    expect((await endpoint('GET',`/admin/promotions/${(saved.promotion as Row).id}`)).status).toBe(404);
  });
  it('accepts custom voucher codes through both APIs without corrupting automatic code allocation',async()=>{
    const before=await db.one("SELECT last_value FROM business_code_counters WHERE prefix='VC'");
    const p=await program('VOUCHER');
    for(const code of ['welcome','sale-10','beauty_20','ƯUĐÃI','VC'+'9'.repeat(253)]){
      const v=await data('POST',`/admin/promotions/${p.id}/vouchers`,{...percent,code:code.length===255?code:` ${code} `,minOrderAmount:'0',maxUses:null,perCustomerLimit:1,status:'ACTIVE'});
      expect(v.code).toBe(code.toUpperCase());
    }
    expect(await db.one("SELECT last_value FROM business_code_counters WHERE prefix='VC'")).toEqual(before);
    expect((await endpoint('POST',`/admin/promotions/${p.id}/vouchers`,{...percent,code:'WeLcOmE',minOrderAmount:'0',maxUses:null,perCustomerLimit:1,status:'ACTIVE'})).status).toBe(409);
    const calculated=await quote(input(0,1,' welcome '));
    expect(BigInt((calculated.amounts as Row).voucherDiscountAmount as string)).toBeGreaterThan(0n);
    const order=await place(input(0,1,'welcome'));expect(order.discounts).toEqual(expect.arrayContaining([expect.objectContaining({voucherCode:'WELCOME'})]));await cancel(order);
    const next=await data('POST',`/admin/promotions/${p.id}/vouchers`,{...percent,minOrderAmount:'0',maxUses:null,perCustomerLimit:1,status:'ACTIVE'});
    expect(next.code).toBe(`VC${String(BigInt(String(before.lastValue))+1n).padStart(2,'0')}`);
  });
  it('preserves legacy voucher descriptions, effective limits, disabled state and multiple-code programs',async()=>{
    const legacy=await program('VOUCHER',{description:'Điều kiện cũ cần giữ',maxUses:5});
    const voucher=await data('POST',`/admin/promotions/${legacy.id}/vouchers`,{...percent,minOrderAmount:'0',maxUses:3,perCustomerLimit:1,status:'INACTIVE'});
    const body=await voucherInput({code:voucher.code,status:'PAUSED',maxUses:3});
    const saved=await updateVoucherProgram({promotion:legacy,voucher},body);
    expect(saved.promotion).toMatchObject({description:'Điều kiện cũ cần giữ',maxUses:null,status:'PAUSED'});expect(saved.voucher).toMatchObject({maxUses:3,status:'ACTIVE'});
    expect((await endpoint('POST','/me/checkout/quote',input(0,1,voucher.code),buyers[0].token)).body.error.code).toBe('VOUCHER_INVALID');
    const second=await data('POST',`/admin/promotions/${legacy.id}/vouchers`,{...percent,minOrderAmount:'0',maxUses:7,perCustomerLimit:2,status:'ACTIVE'});
    const before=await data('GET',`/admin/promotions/${legacy.id}`);
    const denied=await endpoint('PUT',`/admin/promotions/${legacy.id}/voucher-program`,{...body,name:'Không được ghi đè',version:before.version,voucherVersion:(saved.voucher as Row).version});
    expect(denied.status).toBe(409);expect((await data('GET',`/admin/promotions/${legacy.id}`)).name).toBe(before.name);
    const legacyList=await endpoint('GET',`/admin/promotions/${legacy.id}/vouchers`);
    expect(legacyList.body.data.find((row:Row)=>row.id===second.id).maxUses).toBe(7);
  });
  it('rolls back metadata when a voucher limit update conflicts with held usage',async()=>{
    const body=await voucherInput({perCustomerLimit:2});
    const saved=await data('POST','/admin/promotions/voucher-programs',body),promotion=saved.promotion as Row,voucher=saved.voucher as Row;
    const first=await place(input(0,1,voucher.code)),second=await place(input(0,1,voucher.code));
    const rejected=await endpoint('PUT',`/admin/promotions/${promotion.id}/voucher-program`,{...body,name:'Không được lưu một phần',status:'PAUSED',perCustomerLimit:1,version:promotion.version,voucherVersion:voucher.version});
    expect(rejected.status).toBe(409);
    expect(await data('GET',`/admin/promotions/${promotion.id}`)).toMatchObject({name:promotion.name,status:'ACTIVE',version:promotion.version});
    const list=await endpoint('GET',`/admin/promotions/${promotion.id}/vouchers`);expect(list.body.data[0]).toMatchObject({perCustomerLimit:2,version:voucher.version});
    await cancel(first);await cancel(second);
    await updateVoucherProgram(saved,{...body,status:'PAUSED',perCustomerLimit:1});
    expect((await endpoint('DELETE',`/admin/promotions/${promotion.id}`)).status).toBe(409);
  });
  it('applies compact vouchers only on request, enforcing dates, minimums, concurrent limits and immutable order snapshots',async()=>{
    const body=await voucherInput({maxDiscountAmount:'30000',maxUses:1,minOrderAmount:'400000'});
    let saved=await data('POST','/admin/promotions/voucher-programs',body);
    const code=(saved.voucher as Row).code;
    expect((await quote(input())).amounts.voucherDiscountAmount).toBe('0');
    expect((await endpoint('POST','/me/checkout/quote',input(0,1,code),buyers[0].token)).body.error.code).toBe('VOUCHER_INVALID');
    const requests=[input(0,2,code),input(1,2,code)],quotes=await Promise.all(requests.map((request,index)=>quote(request,index)));
    expect(quotes[0].amounts).toMatchObject({voucherDiscountAmount:'30000',totalAmount:'600000'});
    const keys=[randomUUID(),randomUUID()];
    const results=await Promise.all(requests.map((request,index)=>endpoint('POST','/me/orders',{...request,quoteToken:quotes[index].quoteToken},buyers[index].token,keys[index])));
    expect(results.map(result=>result.status).sort()).toEqual([201,409]);
    const winner=results.findIndex(result=>result.status===201),order=results[winner].body.data;
    expect(results[1-winner].body.error.code).toBe('VOUCHER_LIMIT_REACHED');
    const replay=await endpoint('POST','/me/orders',{...requests[winner],quoteToken:quotes[winner].quoteToken},buyers[winner].token,keys[winner]);expect(replay.status).toBe(201);expect(replay.body.data.id).toBe(order.id);
    expect((await db.one("SELECT count(*)::integer AS n FROM voucher_redemptions WHERE voucher_id=$1 AND status='HELD'",[(saved.voucher as Row).id])).n).toBe(1);
    await cancel(order,winner);expect((await db.one('SELECT status FROM voucher_redemptions WHERE order_id=$1',[order.id])).status).toBe('RELEASED');
    saved=await updateVoucherProgram(saved,{...body,maxUses:null});
    const used=await place(requests[winner],winner);
    await data('POST',`/admin/orders/${used.id}/confirm`,{version:used.version},admin,randomUUID());
    expect((await db.one('SELECT status FROM voucher_redemptions WHERE order_id=$1',[used.id])).status).toBe('USED');
    expect((await endpoint('POST','/me/checkout/quote',requests[winner],buyers[winner].token)).body.error.code).toBe('VOUCHER_LIMIT_REACHED');
    saved=await updateVoucherProgram(saved,{...body,maxUses:null,discountType:'FIXED',discountValue:'10000',maxDiscountAmount:null});
    expect((await data('GET',`/me/orders/${used.id}`,undefined,buyers[winner].token)).amounts).toEqual(used.amounts);
    expect((await quote(requests[1-winner],1-winner)).amounts.voucherDiscountAmount).toBe('10000');
    expect((await endpoint('DELETE',`/admin/promotions/${(saved.promotion as Row).id}`)).status).toBe(409);
    const expired=await voucherInput({startsAt:new Date(Date.now()-86400000).toISOString(),endsAt:new Date(Date.now()-60000).toISOString()});
    const past=await data('POST','/admin/promotions/voucher-programs',expired);
    expect((await endpoint('POST','/me/checkout/quote',input(0,2,(past.voucher as Row).code),buyers[0].token)).body.error.code).toBe('VOUCHER_INVALID');
  });
  (process.env.HALORA_BROWSER_TEST==='true'?it:it.skip)('creates all three programs in the admin form and buys through catalog, cart, voucher and checkout in a real browser',async()=>{
    const apiPort=(app.getHttpServer().address() as {port:number}).port;
    const adminOrigin='http://127.0.0.1:5177',shopOrigin='http://127.0.0.1:5178';settings.origins.push(adminOrigin,shopOrigin);
    const servers=[['admin',5177],['storefront',5178]].map(([appName,port])=>{
      const folder=resolve(root,'apps',String(appName)),vite=resolve(dirname(require.resolve('vite/package.json',{paths:[folder]})),'bin/vite.js');
      return spawn(process.execPath,[vite,'--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:folder,env:{...process.env,VITE_API_BASE_URL:`http://127.0.0.1:${port}/api/v1`,API_PROXY_TARGET:`http://127.0.0.1:${apiPort}`},stdio:'ignore',windowsHide:true});
    });
    const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:process.platform==='win32'?{channel:'chrome'}:{})});
    const errors:string[]=[],httpFailures:string[]=[];
    try{
      for(const origin of [adminOrigin,shopOrigin])for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(ok=>setTimeout(ok,100));}
      const adminPage=await browser.newPage();adminPage.on('pageerror',e=>errors.push(e.message));
      await adminPage.goto(adminOrigin+'/login');await adminPage.getByLabel('Tên đăng nhập hoặc Email').fill('promotion_admin');await adminPage.getByLabel('Mật khẩu',{exact:true}).fill(password);await adminPage.getByRole('button',{name:'Đăng nhập hệ thống'}).click();await adminPage.getByRole('heading',{name:'Tổng quan hệ thống'}).waitFor();
      const select=async(page:Page,label:string,option:string)=>{await page.getByLabel(label,{exact:true}).first().focus();await page.getByLabel(label,{exact:true}).first().press('ArrowDown');await page.locator('.ant-select-dropdown:visible').getByText(option,{exact:true}).click();};
      for(const [type,title] of [['PRODUCT','Theo sản phẩm'],['ORDER','Theo hóa đơn'],['VOUCHER','Theo voucher']]){
        await adminPage.goto(adminOrigin+'/promotions');try { await adminPage.getByRole('button',{name:/Tạo chương trình khuyến mãi/}).click({timeout:10000}); } catch { await adminPage.screenshot({path:resolve(root,'.local/promotion-admin-failure.png'),fullPage:true}); throw new Error('Admin '+adminPage.url()+': '+(await adminPage.locator('body').innerText()).slice(0,2000)+' '+errors.join('; ')); }
        await select(adminPage,'Loại khuyến mãi',title);await adminPage.getByLabel(type==='VOUCHER'?'Tên chương trình':'Tên chương trình khuyến mãi',{exact:true}).fill('Ưu đãi '+type+' qua giao diện');
        if(type==='PRODUCT'){
          const productSelect=adminPage.getByLabel('Sản phẩm áp dụng',{exact:true});
          const position=await productSelect.evaluate(el=>{
            const body=el.closest('.ant-modal-body')!,field=el.getBoundingClientRect(),bounds=body.getBoundingClientRect();
            return {visible:field.top>=bounds.top&&field.bottom<=bounds.bottom,visibleAtTop:field.top-bounds.top+body.scrollTop>=0&&field.bottom-bounds.top+body.scrollTop<=body.clientHeight};
          });
          expect(position).toEqual({visible:true,visibleAtTop:true});
          await adminPage.screenshot({path:resolve(root,'.local/promotion-product-selector.png'),fullPage:true});
          await select(adminPage,'Sản phẩm áp dụng',`${product.code} · Sản phẩm kiểm thử`);
          await adminPage.getByLabel('Phần trăm giảm',{exact:true}).fill('20');
        }else if(type==='ORDER'){
          await select(adminPage,'Cách giảm giá','Số tiền cố định (VND)');await adminPage.getByLabel('Số tiền giảm (VND)',{exact:true}).fill('50000');await adminPage.getByLabel('Tiền hàng tối thiểu (VND)',{exact:true}).fill('400000');
        }else{
          const generated=adminPage.waitForResponse(r=>r.url().endsWith('/promotions/voucher-code'));await adminPage.getByRole('button',{name:'Tạo mã tự động',exact:true}).click();await generated;await adminPage.waitForFunction(()=>/^VC[0-9]{2,}$/.test(document.querySelector<HTMLInputElement>('[aria-label="Mã Voucher"]')?.value||''));expect(await adminPage.getByLabel('Mã Voucher',{exact:true}).inputValue()).toMatch(/^VC[0-9]{2,}$/);
          for(const label of ['Mô tả ưu đãi','Trạng thái voucher','Tổng lượt chương trình — để trống nếu không giới hạn'])expect(await adminPage.getByLabel(label,{exact:true}).count()).toBe(0);
          expect(await adminPage.getByLabel('Giá trị giảm',{exact:true}).count()).toBe(1);
          await select(adminPage,'Cách giảm giá','Theo số tiền cố định (VNĐ)');
          expect(await adminPage.getByLabel('Số tiền giảm tối đa',{exact:false}).count()).toBe(0);
          await adminPage.getByLabel('Giá trị giảm',{exact:true}).fill('10000');
          await select(adminPage,'Cách giảm giá','Theo phần trăm (%)');
          expect(await adminPage.getByLabel('Số tiền giảm tối đa',{exact:false}).inputValue()).toBe('');
          await adminPage.getByLabel('Giá trị giảm',{exact:true}).fill('20');await adminPage.getByLabel('Số tiền giảm tối đa',{exact:false}).fill('50000');
          await adminPage.getByLabel('Giá trị đơn hàng tối thiểu',{exact:false}).fill('');
          await adminPage.getByLabel('Tổng lượt sử dụng tối đa',{exact:false}).fill('');
          await adminPage.getByLabel('Mã Voucher',{exact:true}).fill('beauty01');
          expect(await adminPage.getByLabel('Mã Voucher',{exact:true}).inputValue()).toBe('BEAUTY01');
          await adminPage.getByRole('dialog').locator('.ant-modal-body').evaluate(element=>{element.scrollTop=0;});
          await adminPage.screenshot({path:resolve(root,'.local/voucher-editor-desktop.png'),animations:'disabled'});
        }
        await select(adminPage,type==='VOUCHER'?'Trạng thái chương trình':'Trạng thái',type==='VOUCHER'?'Đang hoạt động':'Đã bật');
        const submitted=type==='VOUCHER'?adminPage.waitForRequest(r=>r.url().endsWith('/promotions/voucher-programs')&&r.method()==='POST'):undefined;
        await adminPage.getByRole('button',{name:'Tạo chương trình',exact:true}).click();
        if(submitted){const payload=(await submitted).postDataJSON();expect(payload).toMatchObject({code:'BEAUTY01',discountType:'PERCENT',discountValue:'20',minOrderAmount:'0',maxUses:null,perCustomerLimit:1});for(const field of ['description','discountPercent','discountAmount','condition','conditions','voucherStatus','programMaxUses'])expect(payload[field]).toBeUndefined();}
        if(type==='VOUCHER'){await adminPage.getByRole('dialog').waitFor({state:'hidden'});const created=await db.one('SELECT id FROM promotions WHERE name=$1',['Ưu đãi VOUCHER qua giao diện']);await adminPage.goto(adminOrigin+'/promotions?edit='+created.id);}
        const editor=adminPage.getByRole('dialog',{name:'Chỉnh sửa chương trình khuyến mãi'});await editor.waitFor();
        await editor.getByLabel('Cách giảm giá',{exact:true}).waitFor();expect(await editor.getByRole('table').count()).toBe(0);expect(await editor.getByRole('button',{name:/Thêm ưu đãi/}).count()).toBe(0);expect(new URL(adminPage.url()).pathname).toBe('/promotions');
        if(type==='VOUCHER'){
          const editorUrl=adminPage.url(),cap=editor.getByLabel('Số tiền giảm tối đa',{exact:false});
          expect(await cap.inputValue()).toBe('50000');
          await cap.fill('100000');
          await editor.getByRole('button',{name:'Lưu thay đổi',exact:true}).click();await editor.waitFor({state:'hidden'});
          await adminPage.goto(editorUrl);await editor.waitFor();
          await adminPage.waitForFunction(()=>document.querySelector<HTMLInputElement>('input[id="maxDiscountAmount"]')?.value==='100000');
          expect(await editor.getByLabel('Giá trị giảm',{exact:true}).inputValue()).toBe('20.00');
          await adminPage.setViewportSize({width:390,height:844});
          const layout=await editor.evaluate(element=>{
            const form=element.querySelector('.promotion-editor-form')!,footer=element.querySelector('.ant-modal-footer')!;
            const scrolls=Array.from(element.querySelectorAll('*')).filter(el=>el.scrollHeight>el.clientHeight+2&&['auto','scroll'].includes(getComputedStyle(el).overflowY));
            return {columns:getComputedStyle(form).gridTemplateColumns.split(' ').length,footerVisible:footer.getBoundingClientRect().bottom<=innerHeight,scrolls:scrolls.length,overflow:form.scrollWidth>form.clientWidth+1};
          });
          expect(layout).toEqual({columns:1,footerVisible:true,scrolls:1,overflow:false});
          await adminPage.screenshot({path:resolve(root,'.local/voucher-editor-mobile.png'),animations:'disabled'});
          await adminPage.setViewportSize({width:1280,height:720});
          await adminPage.screenshot({path:resolve(root,'.local/promotion-voucher-cap.png'),animations:'disabled'});
          await select(adminPage,'Cách giảm giá','Theo số tiền cố định (VNĐ)');
          await editor.getByLabel('Giá trị giảm',{exact:true}).fill('10000');
          await editor.getByLabel('Tổng lượt sử dụng tối đa',{exact:false}).fill('0');
          expect(await editor.getByLabel('Số tiền giảm tối đa',{exact:false}).count()).toBe(0);
          const fixedRequest=adminPage.waitForRequest(request=>request.url().endsWith('/voucher-program')&&request.method()==='PUT');
          await editor.getByRole('button',{name:'Lưu thay đổi',exact:true}).click();
          const fixedPayload=(await fixedRequest).postDataJSON();expect(fixedPayload).toMatchObject({discountType:'FIXED',discountValue:'10000',maxUses:0});expect(fixedPayload.maxDiscountAmount).toBeUndefined();expect(fixedPayload.description).toBeUndefined();
          await editor.waitFor({state:'hidden'});await adminPage.goto(editorUrl);await editor.waitFor();
          await adminPage.waitForFunction(()=>document.querySelector<HTMLInputElement>('input[id="discountValue"]')?.value==='10000');
          expect(await editor.getByLabel('Tổng lượt sử dụng tối đa',{exact:false}).inputValue()).toBe('0');
          await select(adminPage,'Cách giảm giá','Theo phần trăm (%)');
          await editor.getByLabel('Giá trị giảm',{exact:true}).fill('20');await editor.getByLabel('Số tiền giảm tối đa',{exact:false}).fill('100000');
          await editor.getByLabel('Tổng lượt sử dụng tối đa',{exact:false}).fill('');
          await editor.getByRole('button',{name:'Lưu thay đổi',exact:true}).click();await editor.waitFor({state:'hidden'});
          await adminPage.goto(editorUrl);await editor.waitFor();await editor.getByLabel('Cách giảm giá',{exact:true}).waitFor();
        }
        await editor.getByRole('button',{name:'Hủy',exact:true}).click();await editor.waitFor({state:'hidden'});
      }
      const voucher=await db.one("SELECT v.code FROM vouchers v JOIN promotions p ON p.id=v.promotion_id WHERE p.name='Ưu đãi VOUCHER qua giao diện'");
      expect((await quote(input(0,3,voucher.code))).amounts.voucherDiscountAmount).toBe('100000');
      expect((await quote(input(0,1,voucher.code))).amounts.voucherDiscountAmount).toBe('48000');
      const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)httpFailures.push(String(r.status())+' '+new URL(r.url()).pathname);});
      await page.goto(shopOrigin+'/login');await page.getByLabel('Tên đăng nhập hoặc email',{exact:true}).fill('buyer0');await page.getByLabel('Mật khẩu',{exact:true}).fill(password);await page.getByRole('button',{name:'Đăng nhập vào Halora',exact:true}).click();await page.getByRole('heading',{name:'Tài khoản của tôi',exact:true}).waitFor();
      await page.goto(shopOrigin+`/products/${product.id}`);await page.locator('header a[href="/account"]').waitFor();await page.getByText('Giảm 20.00%',{exact:false}).waitFor();await page.getByLabel('Số lượng',{exact:true}).fill('2');await page.getByRole('button',{name:'Thêm vào giỏ hàng',exact:true}).click();await page.getByRole('status').filter({hasText:'Đã thêm sản phẩm'}).waitFor();
      await page.goto(shopOrigin+'/cart');await page.getByLabel('Chọn tất cả',{exact:true}).check();await page.getByLabel('Mã voucher',{exact:true}).fill(String(voucher.code));await page.getByRole('button',{name:'Áp dụng',exact:true}).click();
      await page.locator('.grand-total dd').filter({hasText:'374.000'}).waitFor();
      await page.getByRole('button',{name:'Xóa voucher',exact:true}).click();await page.locator('.grand-total dd').filter({hasText:'460.000'}).waitFor();
      await page.getByLabel('Mã voucher',{exact:true}).fill(String(voucher.code));await page.getByRole('button',{name:'Áp dụng',exact:true}).click();await page.locator('.grand-total dd').filter({hasText:'374.000'}).waitFor();
      await page.getByRole('button',{name:'Tiến hành thanh toán',exact:true}).click();await page.locator('.grand-total dd').filter({hasText:'374.000'}).waitFor();
      await page.reload();await page.locator('.grand-total dd').filter({hasText:'374.000'}).waitFor();
      await page.screenshot({path:resolve(root,'.local/promotion-checkout-browser.png'),fullPage:true});
      await page.getByRole('button',{name:'Xác nhận đặt hàng',exact:true}).click();await page.getByRole('heading',{name:'Chi tiết đơn hàng',exact:true}).waitFor();
      const saved=await db.one('SELECT total_amount FROM orders WHERE id=$1',[page.url().split('/').pop()]);expect(saved.totalAmount).toBe('374000');expect(errors).toEqual([]);
    }catch(error){
      for(const context of browser.contexts())for(const [index,page] of context.pages().entries()){
        await page.screenshot({path:resolve(root,`.local/promotion-browser-failure-${context===browser.contexts()[0]?'admin':'shop'}-${index}.png`),animations:'disabled'}).catch(()=>{});
        if(page.url().startsWith(shopOrigin))console.error('Storefront failure at '+page.url()+': '+(await page.locator('body').innerText()).slice(0,1600)+'; '+[...errors,...httpFailures].join('; '));
      }
      throw error;
    }finally{await browser.close();for(const server of servers)server.kill();}
  },120000);
});
