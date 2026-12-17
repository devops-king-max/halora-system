import { Inject, Injectable } from '@nestjs/common';
import { Database, Row, ident } from '../../core/db';
import { Context, Routes } from '../../core/registry';
import { AppError, assert, version } from '../../core/errors';
import { CrudService, Resource } from '../../core/crud';

type RuleTable = 'product_promotion_rules'|'order_promotion_rules'|'vouchers';
interface GuardOptions { metadata?: boolean; table?: RuleTable; rowId?: string; body?: Row; deleting?: boolean }

/**
 * Khuyến mãi: chương trình (loại PRODUCT / ORDER / VOUCHER) và điều kiện của nó.
 * - CRUD tự sinh: /admin/promotions và 3 bảng con product-rules, order-rules, vouchers.
 * - Mọi thao tác ghi đều đi qua guard() để không sửa/xóa cấu hình mà đơn hàng đã dùng.
 * - Form voucher một bước (chương trình + mã) viết riêng trong saveVoucherProgram().
 */
@Injectable()
export class PromotionsService {
  private readonly promotions: Resource;
  private readonly vouchers: Resource;
  private readonly resources: Resource[];
  constructor(@Inject(Database) private readonly db: Database,@Inject(CrudService) private readonly crud: CrudService) {
    // Chương trình khuyến mãi: /admin/promotions
    //   list:         lọc theo khoảng thời gian hiệu lực giao nhau và theo sản phẩm có trong điều kiện
    //   beforeSave:   khi sửa, guard kiểm tra giới hạn lượt, đổi loại, kích hoạt lại, sửa thời gian
    //   prepare:      cắt khoảng trắng tên, bắt buộc có tên
    //   beforeDelete: không xóa chương trình đã dùng hoặc voucher đang ACTIVE
    //   onDelete:     xóa các điều kiện con trước khi xóa chương trình
    this.promotions={path:'promotions',table:'promotions',view:'api_promotions',fields:['name','description','startsAt','endsAt','status','type','maxUses'],search:['code','name'],permission:'promotions',filters:['type'],
      list:{where:(c,where,param)=>{
        // Chương trình khớp kỳ lọc khi thời gian hiệu lực giao với kỳ đó (nên tự xử lý from/to và trả true).
        if(c.query.from&&c.query.to)assert(new Date(String(c.query.from))<=new Date(String(c.query.to)),'VALIDATION_ERROR','Thời gian bắt đầu không sau thời gian kết thúc.',400);
        if(c.query.from)where.push(`ends_at>=${param(c.query.from)}::timestamptz`);
        if(c.query.to)where.push(`starts_at<=${param(c.query.to)}::timestamptz`);
        if(c.query.productId)where.push(`EXISTS(SELECT 1 FROM product_promotion_rules r WHERE r.promotion_id=api_promotions.id AND r.product_id=${param(c.query.productId)})`);
        return true;
      }},
      beforeSave:async(c,create)=>{if(!create) await this.guard(c.params.id,{metadata:true,body:c.body});},
      prepare:async data=>{if(data.name!==undefined){data.name=String(data.name).trim();assert(String(data.name).length>0,'VALIDATION_ERROR','Nhập tên chương trình khuyến mãi.',400);}},
      beforeDelete:async c=>this.guard(c.params.id,{deleting:true}),
      onDelete:async found=>{for(const child of ['product_promotion_rules','order_promotion_rules','vouchers'])await this.db.query(`DELETE FROM ${ident(child)} WHERE promotion_id=$1`,[found.id]);},
    };
    const parent={param:'promotionId',column:'promotionId',table:'promotions'};
    // Hook dùng chung cho 3 bảng điều kiện (product-rules, order-rules, vouchers):
    //   beforeSave:   guard kiểm tra chương trình đúng loại, chưa kết thúc, điều kiện đã dùng không bị đổi
    //   prepare:      chạy `extra` (nếu có), rồi kiểm tra giảm cố định / giảm phần trăm nhất quán
    //   beforeDelete: không xóa điều kiện đã được đơn hàng sử dụng
    const condition=(table:RuleTable,extra?:(data:Row,old:Row|undefined)=>void):Pick<Resource,'parent'|'beforeSave'|'prepare'|'beforeDelete'>=>({
      parent,
      beforeSave:async(c,create)=>this.guard(c.params.promotionId,{table,rowId:create?undefined:c.params.id,body:c.body}),
      prepare:async(data,old)=>{
        extra?.(data,old);
        const merged={...old,...data};
        const type=merged.discountType||'PERCENT';
        assert(type==='FIXED'?merged.discountAmount!=null&&Number(merged.discountPercent)===0:merged.discountAmount==null,'VALIDATION_ERROR','Giảm cố định cần số tiền và phần trăm bằng 0; giảm phần trăm không nhận số tiền cố định.',400);
      },
      beforeDelete:async c=>this.guard(c.params.promotionId,{table,rowId:c.params.id,deleting:true}),
    });
    // Mã voucher: /admin/promotions/{promotionId}/vouchers
    //   thêm vào prepare: chuẩn hóa mã (trim, viết hoa, 1–255 ký tự), không cho đổi mã đã cấp
    this.vouchers={path:'promotions/{promotionId}/vouchers',table:'vouchers',view:'api_vouchers',fields:['code','discountPercent','discountType','discountAmount','minOrderAmount','maxDiscountAmount','maxUses','perCustomerLimit','status'],search:['code'],permission:'promotions',
      ...condition('vouchers',(data,old)=>{
        if(data.code!==undefined){
          data.code=String(data.code).trim().toUpperCase();
          assert(String(data.code).length>0&&Array.from(String(data.code)).length<=255,'VALIDATION_ERROR','Mã voucher phải có từ 1 đến 255 ký tự.',400);
        }
        if(old&&data.code!==undefined) assert(data.code===old.code,'INVALID_STATE','Không đổi mã voucher đã cấp.');
      })};
    this.resources=[
      this.promotions,
      // Điều kiện giảm theo sản phẩm (KMSP..): /admin/promotions/{promotionId}/product-rules
      {path:'promotions/{promotionId}/product-rules',table:'product_promotion_rules',view:'api_product_promotion_rules',fields:['productId','variantId','discountPercent','discountType','discountAmount','minQuantity','maxDiscountAmount'],search:['code'],permission:'promotions',noStatusFilter:true,...condition('product_promotion_rules')},
      // Điều kiện giảm theo hóa đơn (KMHD..): /admin/promotions/{promotionId}/order-rules
      {path:'promotions/{promotionId}/order-rules',table:'order_promotion_rules',view:'api_order_promotion_rules',fields:['minOrderAmount','discountPercent','discountType','discountAmount','maxDiscountAmount'],search:['code'],permission:'promotions',noStatusFilter:true,...condition('order_promotion_rules')},
      this.vouchers,
    ];
  }

  /**
   * Khóa chương trình (FOR UPDATE) rồi chặn các thay đổi làm sai lệch cấu hình đã được đơn hàng sử dụng.
   * - Không có `table`: kiểm tra chính chương trình (metadata = khi sửa, deleting = khi xóa).
   * - Có `table`: kiểm tra một điều kiện con (đúng loại chương trình, đã dùng chưa, giới hạn lượt voucher).
   * Ném lỗi INVALID_STATE (409) khi vi phạm; transaction bị hoàn tác.
   */
  private async guard(id:unknown,options:GuardOptions={}):Promise<void>{
    const p=await this.db.one('SELECT * FROM promotions WHERE id=$1 FOR UPDATE',[id]);
    const body=options.body||{};
    const hasUsage=(await this.db.one('SELECT has_usage FROM api_promotions WHERE id=$1',[id])).hasUsage===true;
    if(!options.table){
      if(options.deleting){
        assert(!hasUsage,'INVALID_STATE','Chương trình đã được sử dụng; hãy tạm dừng hoặc kết thúc.');
        if(p.type==='VOUCHER')assert(p.status!=='ACTIVE','INVALID_STATE','Tạm dừng chương trình voucher trước khi xóa.');
      }
      if(options.metadata){
        const usage=await this.db.one('SELECT committed_uses FROM api_promotions WHERE id=$1',[id]);
        assert(body.maxUses===undefined||body.maxUses===null||Number(body.maxUses)>=Number(usage.committedUses),'INVALID_STATE','Giới hạn chương trình không được thấp hơn số đơn đã dùng và đang giữ.');
        if(body.type!==undefined&&body.type!==p.type){
          const conditions=await this.db.one('SELECT EXISTS(SELECT 1 FROM product_promotion_rules WHERE promotion_id=$1 UNION ALL SELECT 1 FROM order_promotion_rules WHERE promotion_id=$1 UNION ALL SELECT 1 FROM vouchers WHERE promotion_id=$1) AS present',[id]);
          assert(!hasUsage&&!conditions.present&&p.status!=='ENDED','INVALID_STATE','Chỉ đổi loại khi chương trình chưa có điều kiện, chưa từng áp dụng và chưa kết thúc.');
        }
        assert(p.status!=='ENDED'||body.status===undefined||body.status==='ENDED','INVALID_STATE','Không kích hoạt lại chương trình đã kết thúc.');
        if(hasUsage||p.status==='ENDED'){
          assert((body.startsAt===undefined||new Date(String(body.startsAt)).toISOString()===p.startsAt)&&(body.endsAt===undefined||new Date(String(body.endsAt)).toISOString()===p.endsAt),'INVALID_STATE','Không sửa thời gian chương trình đã được sử dụng hoặc kết thúc.');
          assert(!hasUsage||body.status!=='DRAFT','INVALID_STATE','Không chuyển chương trình đã sử dụng về bản nháp.');
        }
      }
      return;
    }
    const typeByTable:Record<RuleTable,string>={product_promotion_rules:'PRODUCT',order_promotion_rules:'ORDER',vouchers:'VOUCHER'};
    assert(p.type===typeByTable[options.table],'INVALID_STATE','Mỗi chương trình chỉ được cấu hình đúng một loại khuyến mãi đã chọn.');
    const old=options.rowId?await this.db.one(`SELECT * FROM ${ident(options.table)} WHERE id=$1 AND promotion_id=$2 FOR UPDATE`,[options.rowId,id]):null;
    const keys:Record<RuleTable,string>={product_promotion_rules:'product_rule_id',order_promotion_rules:'order_rule_id',vouchers:'voucher_id'};
    const used=old?(await this.db.query(`SELECT id FROM promotion_usage WHERE ${ident(keys[options.table])}=$1 LIMIT 1`,[old.id])).length>0:false;
    if(options.deleting){
      assert(!used,'INVALID_STATE','Ưu đãi đã được sử dụng; không thể xóa.');
      if(options.table==='vouchers')assert(p.status!=='ACTIVE'||old?.status!=='ACTIVE','INVALID_STATE','Tạm dừng chương trình hoặc mã voucher trước khi xóa.');
      return;
    }
    assert(p.status!=='ENDED','INVALID_STATE','Chương trình đã kết thúc; hãy tạo chương trình mới.');
    if(used&&old){
      if(options.table==='product_promotion_rules')for(const key of ['productId','variantId'])if(body[key]!==undefined)assert(body[key]===old[key],'INVALID_STATE','Không đổi sản phẩm hoặc biến thể của ưu đãi đã sử dụng; hãy tạo điều kiện mới.');
    }
    if(old&&options.table==='vouchers'){
      const usage=await this.db.one("SELECT count(*)::integer AS total FROM voucher_redemptions WHERE voucher_id=$1 AND status IN ('HELD','USED')",[old.id]);
      const perCustomer=await this.db.one("SELECT COALESCE(max(n),0)::integer AS maximum FROM (SELECT count(*) AS n FROM voucher_redemptions WHERE voucher_id=$1 AND status IN ('HELD','USED') GROUP BY customer_id) x",[old.id]);
      assert(body.maxUses===undefined||body.maxUses===null||Number(body.maxUses)>=Number(usage.total),'INVALID_STATE','Giới hạn tổng lượt không được thấp hơn lượt đã dùng và đang giữ.');
      assert(body.perCustomerLimit===undefined||Number(body.perCustomerLimit)>=Number(perCustomer.maximum),'INVALID_STATE','Giới hạn mỗi khách không được thấp hơn lượt đã dùng và đang giữ của khách.');
    }
  }

  /**
   * CREATE / UPDATE cho form voucher: lưu chương trình VOUCHER và đúng một mã voucher trong cùng transaction.
   * Kiểm tra mã, thời gian, mức giảm; khi sửa thì kiểm tra version của cả chương trình lẫn voucher.
   * Bên trong gọi lại crud.save() nên vẫn chạy đủ hook/guard như khi sửa từng phần.
   */
  private async saveVoucherProgram(c:Context,create:boolean):Promise<Row>{
    const input=c.body;
    const invalid=(field:string,message:string):never=>{throw new AppError(400,'VALIDATION_ERROR',message,{[field]:[message]});};
    const code=String(input.code||'').trim().toUpperCase();
    if(!code||Array.from(code).length>255)invalid('code','Nhập mã voucher từ 1 đến 255 ký tự hoặc tạo mã tự động.');
    if(!(new Date(String(input.endsAt))>new Date(String(input.startsAt))))invalid('endsAt','Thời gian kết thúc phải sau thời gian bắt đầu.');
    const value=String(input.discountValue);
    if(input.discountType==='PERCENT'){
      if(!/^\d{1,3}(?:\.\d{1,2})?$/.test(value)||Number(value)<=0||Number(value)>100)invalid('discountValue','Phần trăm giảm phải lớn hơn 0 và không quá 100, tối đa 2 chữ số thập phân.');
    }else{
      if(!/^[0-9]{1,18}$/.test(value)||BigInt(value)<=0n)invalid('discountValue','Số tiền giảm phải là số nguyên VND lớn hơn 0.');
      if(input.maxDiscountAmount!=null)invalid('maxDiscountAmount','Giảm tiền cố định không nhận thêm trần giảm.');
    }
    let voucher:Row|undefined;
    if(!create){
      await this.db.one('SELECT id FROM promotions WHERE id=$1 FOR UPDATE',[c.params.id]);
      // Re-read after obtaining the same program lock used by pricing and legacy edits.
      const promotion=await this.db.one<Row>('SELECT * FROM api_promotions WHERE id=$1',[c.params.id]);version(promotion,input.version);
      const vouchers=await this.db.query('SELECT * FROM api_vouchers WHERE promotion_id=$1 ORDER BY id',[promotion.id]);
      assert(vouchers.length<=1,'INVALID_STATE','Chương trình cũ có nhiều mã voucher; hãy giữ cấu hình riêng cho từng mã.');
      voucher=vouchers[0];
      if(voucher)version(voucher,input.voucherVersion);
      else{
        assert(input.voucherVersion===undefined,'VERSION_CONFLICT','Cấu hình voucher đã thay đổi. Vui lòng tải lại.');
        assert(c.actor.permissions.includes('promotions.create'),'FORBIDDEN','Bạn không có quyền thêm mã voucher.',403);
      }
      assert(promotion.status!=='ENDED','INVALID_STATE','Chương trình đã lưu trữ; hãy tạo chương trình mới.');
      assert(input.maxUses==null||Number(input.maxUses)>=Number(promotion.committedUses),'INVALID_STATE','Tổng lượt tối đa không được thấp hơn lượt đã dùng và đang giữ.');
    }
    if(voucher)assert(code===voucher.code,'INVALID_STATE','Không đổi mã voucher đã cấp.');
    const duplicate=await this.db.query('SELECT id FROM vouchers WHERE lower(trim(code))=lower($1) AND ($2::uuid IS NULL OR id<>$2)',[code,voucher?.id||null]);
    if(duplicate.length)throw new AppError(409,'VALIDATION_ERROR','Mã voucher đã tồn tại.',{code:['Mã voucher đã tồn tại.']});
    const metadata={type:'VOUCHER',name:input.name,startsAt:input.startsAt,endsAt:input.endsAt,status:input.status,maxUses:null,...(create?{description:null}:{version:input.version})};
    const saved=await this.crud.save(this.promotions,{...c,body:metadata},create);
    const details={code,discountType:input.discountType,discountPercent:input.discountType==='PERCENT'?value:'0',discountAmount:input.discountType==='FIXED'?value:null,
      maxDiscountAmount:input.discountType==='PERCENT'?input.maxDiscountAmount??null:null,minOrderAmount:input.minOrderAmount??'0',maxUses:input.maxUses??null,perCustomerLimit:input.perCustomerLimit??1,status:'ACTIVE',...(voucher?{version:input.voucherVersion}:{})};
    let savedVoucher:Row;
    try{
      savedVoucher=await this.crud.save(this.vouchers,{...c,params:{promotionId:String(saved.id),...(voucher?{id:String(voucher.id)}:{})},body:details},!voucher);
    }catch(error){
      if((error as {constraint?:string}).constraint==='vouchers_code_uq')throw new AppError(409,'VALIDATION_ERROR','Mã voucher đã tồn tại.',{code:['Mã voucher đã tồn tại.']});
      throw error;
    }
    return {promotion:await this.db.one('SELECT * FROM api_promotions WHERE id=$1',[saved.id]),voucher:savedVoucher};
  }

  /** Đăng ký route của module. */
  registerRoutes(routes:Routes):void{
    // POST /admin/promotions/voucher-code: cấp mã tự động kế tiếp (VC01, VC02...).
    routes.add('POST','/admin/promotions/voucher-code',{permission:'promotions.create'},()=>this.db.one("SELECT halora_code('VC') AS code"));
    // POST /admin/promotions/voucher-programs: tạo chương trình voucher từ form một bước.
    routes.add('POST','/admin/promotions/voucher-programs',{permission:'promotions.create'},c=>this.saveVoucherProgram(c,true));
    // PUT /admin/promotions/{id}/voucher-program: sửa chương trình voucher từ form một bước.
    routes.add('PUT','/admin/promotions/{id}/voucher-program',{permission:'promotions.update'},c=>this.saveVoucherProgram(c,false));
    // Sinh GET/POST/PATCH/DELETE cho promotions và 3 bảng điều kiện.
    this.crud.register(routes,this.resources);
  }
}
