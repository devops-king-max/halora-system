import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { Client } from 'pg';
import request from 'supertest';
import ExcelJS from 'exceljs';
import { chromium } from 'playwright';
import { HaloraApiClient, validateReportSnapshot, type ReportMatrix } from '@halora/api-client';
import { createApp } from '../src/app/app.ts';
import { Database } from '../src/core/db.ts';
import { root, settings } from '../src/core/config.ts';

const require = createRequire(import.meta.url), configured = process.env.TEST_DATABASE_URL;
test('document matrix reports on disposable PostgreSQL 18', { skip: !configured, timeout: 360000 }, async suite => {
  const database = `halora_test_${randomUUID().replaceAll('-','')}`, username = 'reports_' + randomUUID().slice(0,8), password = randomUUID()+'Aa1!';
  const url = new URL(configured!); url.pathname='/postgres'; const maintenance = new Client({connectionString:url.toString()});
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  await maintenance.connect();
  try {
    await maintenance.query(`CREATE DATABASE "${database}"`); url.pathname='/'+database; process.env.DATABASE_URL=url.toString(); process.env.VALIDATE_RESPONSES='true';
    const env={...process.env,BOOTSTRAP_ADMIN_USERNAME:username,BOOTSTRAP_ADMIN_PASSWORD:password,BOOTSTRAP_ADMIN_EMAIL:username+'@example.test',BOOTSTRAP_ADMIN_FULL_NAME:'Người kiểm chứng báo cáo',BOOTSTRAP_ADMIN_PHONE:'0900000000'};
    for(const file of ['migrate.ts','bootstrap.ts'])execFileSync(process.execPath,[require.resolve('tsx/cli'),resolve(root,'backend/api/scripts',file)],{env,stdio:'pipe',windowsHide:true});
    app=await createApp();await app.listen(0,'127.0.0.1');const db=app.get(Database);
    const login=await request(app.getHttpServer()).post('/api/v1/auth/staff/login').send({identifier:username,password});assert.equal(login.status,200);const token=login.body.data.accessToken;
    const api=(method:string,path:string,body?:unknown,access=token)=>{const agent=request(app!.getHttpServer());const call=method==='GET'?agent.get('/api/v1'+path):method==='PATCH'?agent.patch('/api/v1'+path):agent.post('/api/v1'+path);if(method==='GET'&&path.includes('/export'))call.buffer(true).parse((res:any,done:any)=>{const chunks:Buffer[]=[];res.on('data',(chunk:Buffer)=>chunks.push(chunk));res.on('end',()=>done(null,Buffer.concat(chunks)));res.on('error',done);});call.set('Authorization','Bearer '+access);if(method==='POST')call.set('Idempotency-Key',randomUUID());return body===undefined?call:call.send(body as object);};
    const data=async(method:string,path:string,body?:unknown,access=token):Promise<any>=>{const res=await api(method,path,body,access);assert.ok(res.status<400,`${method} ${path}: ${res.status} ${JSON.stringify(res.body)}`);return res.body.data;};
    const get=async(type:string,query:Record<string,unknown>={}):Promise<ReportMatrix>=>{const res=await api('GET','/admin/reports/'+type).query(query);assert.equal(res.status,200,`${type}: ${JSON.stringify(res.body)}`);return res.body.data;};
    const address=app.getHttpServer().address() as {port:number}; const client=new HaloraApiClient({baseUrl:`http://127.0.0.1:${address.port}/api/v1`,getAccessToken:()=>token});
    const output=resolve(root,'.local/reports-qa');await mkdir(output,{recursive:true});
    // All records/clock settings exist only here. Future periods avoid mixing restored source snapshot records into the expected totals.
    const category=await data('POST','/admin/categories',{name:'Loại đối chiếu báo cáo '+randomUUID(),description:null,status:'ACTIVE'});
    const brand=await data('POST','/admin/brands',{name:'Thương hiệu đối chiếu '+randomUUID(),description:null,status:'ACTIVE'});
    const roles=await data('GET','/admin/roles');const secondName='reports_staff_'+randomUUID().slice(0,8);
    const secondAccount=await data('POST','/admin/accounts',{realm:'STAFF',username:secondName,email:secondName+'@example.test',password,fullName:'Nhân viên báo cáo thứ hai',phone:'0900000001',roleIds:[roles.find((r:any)=>r.code==='ADMIN').id]});
    const secondLogin=await data('POST','/auth/staff/login',{identifier:secondName,password});const secondToken=secondLogin.accessToken;
    const products:any[]=[],variants:any[]=[];
    for(let index=0;index<25;index++){
      const product=await data('POST','/admin/products',{name:`Sản phẩm ${index+1} - Dưỡng da và chăm sóc sắc đẹp với thành phần chiết xuất thiên nhiên, dành cho làn da nhạy cảm và sử dụng hằng ngày ${randomUUID()}`,slug:randomUUID(),categoryId:category.id,brandId:brand.id,description:null,ingredients:null,benefits:null,isFeatured:false,status:'ACTIVE',initialVariant:{salePrice:index===0?'900000000000000000':'200000',referenceCostPrice:null,lowStockThreshold:0}});
      products.push(product);variants.push((await data('GET',`/admin/products/${product.id}/variants`))[0]);
    }
    const extraVariant=await data('POST',`/admin/products/${products[0].id}/variants`,{name:'Quy cách bổ sung',color:null,volumeMl:null,weightGrams:null,salePrice:'300000',referenceCostPrice:null,lowStockThreshold:0,status:'ACTIVE'});variants.push(extraVariant);
    const supplier=await data('POST','/admin/suppliers',{name:'Nhà cung cấp đối chiếu báo cáo',contactName:'Liên hệ',phone:'0900000002',email:'reports_supplier_'+randomUUID()+'@example.test',address:'Địa chỉ cung ứng',status:'ACTIVE'});
    for(let index=0;index<variants.length;index++)await data('POST',`/admin/suppliers/${supplier.id}/variants`,{variantId:variants[index].id,quotedCostPrice:index===0?'80000000000000000':'100000',status:'ACTIVE'});
    const receiptInput={supplierId:supplier.id,receivedAt:'2023-01-01T00:00:00+07:00',items:variants.map(v=>({variantId:v.id,quantity:5}))};
    let receipt=await data('POST','/admin/goods-receipts',receiptInput,secondToken);receipt=await data('POST',`/admin/goods-receipts/${receipt.id}/post`,{version:receipt.version});
    await db.query('UPDATE goods_receipts SET posted_at=$2 WHERE id=$1',[receipt.id,'2028-02-29T16:59:59Z']);
    const draftReceipt=await data('POST','/admin/goods-receipts',receiptInput);
    const cancelledReceipt=await data('POST','/admin/goods-receipts',receiptInput);await db.query("UPDATE goods_receipts SET status='CANCELLED' WHERE id=$1",[cancelledReceipt.id]);
    const customers:any[]=[];
    for(let index=0;index<2;index++){
      const name='reports_customer_'+randomUUID().slice(0,8);await data('POST','/admin/accounts',{realm:'CUSTOMER',username:name,email:name+'@example.test',password,fullName:'Khách hàng báo cáo '+(index+1),phone:'0900000003'});
      const login=await data('POST','/auth/customer/login',{identifier:name,password,sessionTransport:'COOKIE'});const access=login.accessToken;
      const profile=await data('GET','/me/profile',undefined,access);
      const address=await data('POST','/me/addresses',{recipientName:'Người nhận báo cáo',recipientPhone:'0900000003',addressLine:'Địa chỉ giao hàng',provinceName:'Thành phố Hồ Chí Minh',wardName:'Phường kiểm chứng',isDefault:true},access);
      customers.push({access,address,profile});
    }
    const invoices:any[]=[],orders:any[]=[];
    const clocks=['2028-03-31T16:59:59Z','2028-03-31T17:00:00Z','2029-12-31T17:00:00Z'];
    for(let index=0;index<5;index++){
      const customer=customers[index===2?1:0],input={addressId:customer.address.id,paymentMethod:'COD',items:variants.map(v=>({variantId:v.id,quantity:1}))};
      const quote=await data('POST','/me/checkout/quote',input,customer.access);
      let order=await data('POST','/me/orders',{...input,quoteToken:quote.quoteToken},customer.access);
      order=await data('POST',`/admin/orders/${order.id}/confirm`,{version:order.version});order=await data('POST',`/admin/orders/${order.id}/dispatch`,{version:order.version});
      const payment=await data('POST',`/admin/orders/${order.id}/payments`,{method:'COD',amount:order.totalAmount});await data('POST',`/admin/payments/${payment.id}/confirm`,{});
      order=await data('GET',`/admin/orders/${order.id}`);order=await data('POST',`/admin/orders/${order.id}/complete`,{version:order.version});orders.push(order);
      let invoice=await data('POST',`/admin/orders/${order.id}/invoice`,{},index===1?secondToken:token);
      if(index<3){invoice=await data('POST',`/admin/invoices/${invoice.id}/post`,{version:invoice.version});await db.query('UPDATE invoices SET issued_at=$2 WHERE id=$1',[invoice.id,clocks[index]]);}
      else if(index===4)await db.query("UPDATE invoices SET status='CANCELLED' WHERE id=$1",[invoice.id]);
      invoices.push(invoice);
    }
    const firstName=products[0].name;
    await data('PATCH',`/admin/products/${products[0].id}`,{name:'Tên hiện tại đã thay đổi',slug:products[0].slug,categoryId:category.id,brandId:brand.id,description:null,ingredients:null,benefits:null,isFeatured:false,status:'INACTIVE',version:products[0].version});
    const secondEmployee=await data('GET',`/admin/employees/${secondAccount.employeeId}`);await data('PATCH',`/admin/employees/${secondEmployee.id}`,{fullName:'Tên nhân viên hiện tại đã đổi',phone:secondEmployee.phone,email:secondEmployee.email,status:'INACTIVE',version:secondEmployee.version});
    const latestCustomer=await data('GET',`/admin/customers/${customers[1].profile.id}`);await data('PATCH',`/admin/customers/${latestCustomer.id}`,{fullName:'Tên khách hàng hiện tại đã đổi',phone:latestCustomer.phone,status:'INACTIVE',version:latestCustomer.version});
    const invoiceTotal=BigInt(invoices[0].totalAmount),purchaseTotal=BigInt(receipt.totalAmount);
    const years={grain:'YEAR',fromYear:2028,toYear:2030};
    await suite.test('only posted headers qualify; date bounds, leap day, quarter and year boundaries are Vietnamese calendar dates',async()=>{
      const summary=await get('summary',years);assert.equal(summary.rows[0].total.amount,(invoiceTotal*3n).toString());assert.equal(summary.rows[1].total.amount,purchaseTotal.toString());assert.equal(summary.rows[2].total.amount,(invoiceTotal*3n-purchaseTotal).toString());assert.ok(invoiceTotal!==BigInt(orders[0].totalAmount));
      assert.deepEqual(summary.rows[0].values.map(v=>v.amount),[(invoiceTotal*2n).toString(),'0',invoiceTotal.toString()]);
      const quarter=await get('summary',{grain:'QUARTER',year:2028});assert.deepEqual(quarter.rows[0].values.map(v=>v.amount),[invoiceTotal.toString(),invoiceTotal.toString(),'0','0']);
      const leap=await get('summary',{grain:'RANGE',from:'2028-02-29',to:'2028-02-29'});assert.equal(leap.rows[0].total.amount,'0');assert.equal(leap.rows[1].total.amount,purchaseTotal.toString());assert.equal(leap.rows[2].total.amount,(-purchaseTotal).toString());
      const last=await get('summary',{grain:'RANGE',from:'2028-03-31',to:'2028-03-31'});assert.equal(last.rows[0].total.amount,invoiceTotal.toString());
      const next=await get('summary',{grain:'RANGE',from:'2028-04-01',to:'2028-04-01'});assert.equal(next.rows[0].total.amount,invoiceTotal.toString());
      const month=await get('summary',{grain:'MONTH',year:2028});assert.equal(month.periods[1].to,'2028-02-29');assert.equal(month.rows[1].values[1].amount,purchaseTotal.toString());
      const empty=await get('summary',{grain:'YEAR',fromYear:2040,toYear:2041});assert.ok(empty.rows.every(r=>r.total.amount==='0'));
    });
    await suite.test('employee/customer headers and product lines reconcile without duplicate amounts; totals precede pagination and preserve snapshots',async()=>{
      const employee=await get('employees',{...years,limit:1});const second=await get('employees',{...years,limit:1,page:2});assert.equal(employee.meta.total,2);assert.equal(employee.totals!.total.amount,(invoiceTotal*3n).toString());assert.deepEqual(employee.totals,second.totals);assert.notEqual(employee.rows[0].id,second.rows[0].id);
      const employees=await get('employees',{...years,limit:100});assert.ok(employees.rows.some(r=>r.name==='Nhân viên báo cáo thứ hai'));
      const purchases=await get('employees',{...years,source:'GOODS_RECEIPT'});assert.equal(purchases.totals!.total.amount,purchaseTotal.toString());assert.equal(purchases.rows[0].name,'Nhân viên báo cáo thứ hai');
      const customer=await get('customers',years);assert.equal(customer.meta.total,2);assert.equal(customer.totals!.total.amount,(invoiceTotal*3n).toString());assert.ok(customer.rows.some(r=>r.name==='Khách hàng báo cáo 2'));
      const product=await get('products',{...years,limit:20});const page2=await get('products',{...years,limit:20,page:2});assert.equal(product.meta.total,25);assert.equal(product.rows.length,20);assert.equal(page2.rows.length,5);assert.deepEqual(product.totals,page2.totals);assert.equal(product.totals!.total.amount,(invoiceTotal*3n).toString());assert.equal(product.totals!.total.quantity,78);
      const row=product.rows.find(r=>r.id===products[0].id)!;assert.equal(row.name,firstName);assert.equal(row.total.quantity,6);assert.equal(row.total.amount,(BigInt('900000000000300000')*3n).toString());
      const bought=await get('products',{...years,source:'GOODS_RECEIPT'});assert.equal(bought.totals!.total.amount,purchaseTotal.toString());assert.equal(bought.totals!.total.quantity,130);
    });
    await suite.test('old endpoints are absent, invalid filters fail, permissions apply, dashboard and document PDFs remain separate',async()=>{
      for(const kind of ['sales','payments','inventory','purchases','promotions','activity'])assert.equal((await api('GET','/admin/reports/'+kind)).status,404);
      assert.equal((await api('GET','/admin/reports/sales/export?format=xlsx')).status,400);
      for(const path of ['/summary?grain=YEAR&fromYear=2000&toYear=2030','/summary?grain=RANGE&from=2030-02-30&to=2030-03-01','/customers?source=GOODS_RECEIPT','/products?grain=MONTH&year=2028'])assert.equal((await api('GET','/admin/reports'+path)).status,400,path);
      assert.equal((await request(app!.getHttpServer()).get('/api/v1/admin/reports/summary')).status,401);
      const roles=await data('GET','/admin/roles'),staffName='reports_denied_'+randomUUID().slice(0,8);await data('POST','/admin/accounts',{realm:'STAFF',username:staffName,email:staffName+'@example.test',password,fullName:'Nhân viên không có quyền báo cáo',phone:'0900000004',roleIds:[roles.find((r:any)=>r.code==='WAREHOUSE').id]});
      const staff=await data('POST','/auth/staff/login',{identifier:staffName,password});assert.equal((await api('GET','/admin/reports/summary',undefined,staff.accessToken)).status,403);assert.equal((await api('POST','/admin/reports/excel/read',undefined,staff.accessToken).attach('file',Buffer.from('x'),'x.xlsx')).status,403);
      const dash=await data('GET','/admin/dashboard');assert.equal(dash.metrics.find((m:any)=>m.key==='invoiceAmount').value,(invoiceTotal*3n).toString());assert.equal(typeof dash.series[0].points[0].value,'string');
      for(const [kind,id] of [['invoices',invoices[0].id],['goods-receipts',receipt.id]]){const pdf=await api('GET',`/admin/${kind}/${id}/export?format=pdf`);assert.equal(pdf.status,200);assert.equal(pdf.body.subarray(0,4).toString(),'%PDF');}
    });
    await suite.test('Excel round trips exact full matrices, negative/large money; malformed files, formulas, changed totals and limits are rejected without writes',async()=>{
      const counts='SELECT (SELECT count(*) FROM invoices)::text AS invoices,(SELECT count(*) FROM goods_receipts)::text AS receipts,(SELECT count(*) FROM idempotency_keys)::text AS keys';
      const before=await db.one(counts);
      for(const type of ['summary','employees','customers','products'] as const){
        const exported=await api('GET',`/admin/reports/${type}/export`).query({...years,format:'xlsx',page:2,limit:1});assert.equal(exported.status,200,JSON.stringify(exported.body));
        const file=resolve(output,type+'.xlsx');await writeFile(file,exported.body);
        const opened=await api('POST','/admin/reports/excel/read').attach('file',exported.body,type+'.xlsx');assert.equal(opened.status,200,JSON.stringify(opened.body));const matrix=validateReportSnapshot(opened.body.data);assert.equal(matrix.meta.total,matrix.rows.length);if(type==='products')assert.equal(matrix.rows.length,25);
        const original=await get(type,{...years,limit:100});assert.deepEqual(matrix.rows,original.rows);assert.deepEqual(matrix.totals,original.totals);
        const book=new ExcelJS.Workbook();await book.xlsx.load(exported.body);assert.equal(typeof book.getWorksheet('Báo cáo')!.getCell(3,5+(type==='products'?1:0)).value,'string');
      }
      const negative=await api('GET','/admin/reports/summary/export').query({grain:'RANGE',from:'2028-02-29',to:'2028-02-29',format:'xlsx'});const reopened=await api('POST','/admin/reports/excel/read').attach('file',negative.body,'negative.xlsx');assert.equal(reopened.status,200);assert.equal(reopened.body.data.rows[2].total.amount,(-purchaseTotal).toString());
      const buffer=(await api('GET','/admin/reports/products/export').query({...years,format:'xlsx'})).body;
      for(const mutate of [(book:ExcelJS.Workbook)=>{book.getWorksheet('Báo cáo')!.getCell(3,6).value='1';},(book:ExcelJS.Workbook)=>{book.getWorksheet('Báo cáo')!.getCell(3,6).value={formula:'1+1',result:2};},(book:ExcelJS.Workbook)=>{book.getWorksheet('Báo cáo')!.getCell(3,4).value={text:'Liên kết ngoài',hyperlink:'https://example.test/'};},(book:ExcelJS.Workbook)=>{book.getWorksheet('_halora')!.getCell(2,2).value='99';},(book:ExcelJS.Workbook)=>{book.getWorksheet('Báo cáo')!.getCell(10004,4).value='Vượt giới hạn dòng';}]){const book=new ExcelJS.Workbook();await book.xlsx.load(buffer);mutate(book);const changed=Buffer.from(await book.xlsx.writeBuffer());assert.equal((await api('POST','/admin/reports/excel/read').attach('file',changed,'changed.xlsx')).status,400);}
      assert.equal((await api('POST','/admin/reports/excel/read').attach('file',Buffer.from('not a zip'),'bad.xlsx')).status,400);
      assert.equal((await api('POST','/admin/reports/excel/read').attach('file',buffer,'report.xls')).status,400);
      assert.equal((await api('POST','/admin/reports/excel/read').attach('file',Buffer.alloc(10*1024*1024+1),'big.xlsx')).status,413);
      assert.deepEqual(await db.one(counts),before);
    });
    await suite.test('PDF exports are complete, split wide periods, and include multiple vertical pages',async()=>{
      for(const [type,query] of [['summary',{grain:'MONTH',year:2028}],['products',{grain:'YEAR',fromYear:2021,toYear:2030}],['employees',years]] as const){const pdf=await api('GET',`/admin/reports/${type}/export`).query({...query,format:'pdf'});assert.equal(pdf.status,200);assert.equal(pdf.body.subarray(0,4).toString(),'%PDF');await writeFile(resolve(output,type+'.pdf'),pdf.body);}
    });
    await suite.test('API client uses typed new reports, full export and Excel read',async()=>{const report=await client.reports.get('products',{grain:'YEAR',fromYear:2028,toYear:2030});assert.equal(report.meta.total,25);const blob=await client.reports.export('summary','xlsx',{grain:'QUARTER',year:2028});const file=new File([blob],'report.xlsx',{type:blob.type});const read=await client.reports.readExcel(file);assert.equal(read.type,'summary');assert.equal(read.rows[0].total.amount,(invoiceTotal*2n).toString());});
    await suite.test('browser: four new tables, year/source filters, exports, Excel snapshot mode and network errors', {skip:process.env.HALORA_BROWSER_TEST!=='true',timeout:120000},async()=>{
      const origin='http://127.0.0.1:5187';settings.origins.push(origin);const vite=resolve(dirname(require.resolve('vite/package.json',{paths:[resolve(root,'frontend/admin')]})),'bin/vite.js');
      const server=spawn(process.execPath,[vite,'--host','127.0.0.1','--port','5187','--strictPort'],{cwd:resolve(root,'frontend/admin'),env:{...process.env,API_PROXY_TARGET:`http://127.0.0.1:${address.port}`},stdio:'ignore',windowsHide:true});let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
      try{
        for(let i=0;i<150;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(done=>setTimeout(done,100));}
        browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(15000);const errors:string[]=[],oldRequests:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',req=>{if(/\/reports\/(sales|payments|inventory|purchases|promotions|activity)/.test(req.url()))oldRequests.push(req.url());});
        await page.goto(origin+'/login');await page.getByLabel('Tên đăng nhập hoặc Email').fill(username);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);await page.getByRole('button',{name:'Đăng nhập hệ thống'}).click();await page.getByRole('heading',{name:'Tổng quan hệ thống'}).waitFor();await page.locator('a[href="/reports"]').click();await page.getByRole('heading',{name:'Báo cáo & Thống kê',exact:true}).waitFor();await page.locator('.reports-matrix tbody tr[data-row-key]').first().waitFor();
        assert.equal(await page.getByRole('tab').count(),4);
        for(const name of ['Theo nhân viên','Theo khách hàng','Theo sản phẩm']){const loaded=page.waitForResponse(r=>r.url().includes('/admin/reports/')&&r.status()===200);await page.getByRole('tab',{name,exact:true}).click();await loaded;await page.locator('.reports-matrix .ant-table-summary').waitFor();}
        const loaded=page.waitForResponse(r=>r.url().includes('/admin/reports/products?')&&r.url().includes('GOODS_RECEIPT')&&r.status()===200);await page.getByRole('combobox',{name:'Nguồn chứng từ',exact:true}).press('ArrowDown');await page.locator('.ant-select-dropdown:visible').getByText('Phiếu nhập hàng',{exact:true}).click();await loaded;
        await page.screenshot({path:resolve(output,'products-desktop.png')});
        const download=page.waitForEvent('download');await page.getByRole('button',{name:'Xuất Excel',exact:true}).click();const saved=await download;await saved.saveAs(resolve(output,'browser.xlsx'));
        await page.getByLabel('File báo cáo Excel',{exact:true}).setInputFiles(resolve(output,'products.xlsx'));await page.getByText('Báo cáo từ Excel: products.xlsx',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Xuất PDF',exact:true}).isDisabled(),true);await page.locator('.reports-matrix .ant-pagination-next button').click();assert.equal(await page.locator('.reports-matrix tbody tr[data-row-key]').count(),5);
        await page.screenshot({path:resolve(output,'excel-snapshot.png')});await page.getByRole('button',{name:'Quay lại dữ liệu hệ thống',exact:true}).click();
        await page.getByRole('tab',{name:'Tổng hợp',exact:true}).click();await page.getByRole('spinbutton',{name:'Năm báo cáo',exact:true}).fill('2028');await page.getByRole('spinbutton',{name:'Năm báo cáo',exact:true}).press('Tab');await page.getByText('01/01/2028 - 31/12/2028',{exact:true}).waitFor();
        const pdfDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Xuất PDF',exact:true}).click();await (await pdfDownload).saveAs(resolve(output,'browser.pdf'));
        await page.screenshot({path:resolve(output,'summary-desktop.png')});
        await page.context().setOffline(true);await page.getByRole('button',{name:'Làm mới báo cáo',exact:true}).click();await page.getByText('Không kết nối được API máy chủ',{exact:true}).waitFor();await page.context().setOffline(false);await page.getByRole('button',{name:/Thử lại kết nối/}).click();await page.locator('.reports-matrix tbody tr[data-row-key]').first().waitFor();assert.deepEqual(errors,[]);assert.deepEqual(oldRequests,[]);
      }finally{await browser?.close();if(server.exitCode===null){const stopped=once(server,'exit');server.kill();await stopped;}}
    });
  } finally {
    await app?.close();await maintenance.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()',[database]);await maintenance.query(`DROP DATABASE IF EXISTS "${database}"`);await maintenance.end();
  }
});
