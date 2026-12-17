import { Inject, Injectable } from '@nestjs/common';
import { Database, Row, ident, snake, pagination, pageResult } from './db';
import { Context, Routes } from './registry';
import { assert, version } from './errors';
import { compileAdvancedFilter } from './advanced-filter';

/*
 * BỘ CRUD CHUNG CHO MÀN HÌNH QUẢN TRỊ
 *
 * Mỗi module khai báo một mảng `Resource` (một bảng + cấu hình) rồi gọi `register()`.
 * Với mỗi Resource, `register()` tự sinh tối đa 5 route:
 *   GET    /admin/{path}        → list()             danh sách: tìm kiếm, lọc, sắp xếp, phân trang
 *   GET    /admin/{path}/{id}   → read()             xem một dòng (chỉ tài nguyên không có cha)
 *   POST   /admin/{path}        → save(create=true)  thêm mới (bỏ qua nếu creatable:false)
 *   PATCH  /admin/{path}/{id}   → save(create=false) cập nhật
 *   DELETE /admin/{path}/{id}   → xóa                (bỏ qua nếu deletable:false)
 *
 * Phần nghiệp vụ riêng của từng bảng không viết ở đây mà gắn vào qua hook:
 *   Thêm/sửa: kiểm tra bảng cha → beforeSave → khóa và đọc dòng cũ, kiểm tra version
 *             → lấy các trường cho phép → prepare → gán khóa cha → INSERT/UPDATE
 *             → afterSave → ghi audit → đọc lại dòng vừa lưu để trả về
 *   Xóa:      beforeDelete → đọc dòng → onDelete → DELETE → afterDelete → ghi audit
 * Tất cả chạy trong cùng transaction của request, nên một hook ném lỗi là toàn bộ được hoàn tác.
 */

/**
 * Phần bổ sung riêng cho câu truy vấn danh sách của một view.
 * Để dạng hook nên core không cần biết gì về sản phẩm, khuyến mãi, tài khoản...
 */
export interface ListExtension {
  /** Cột dùng cho bộ lọc thời gian from/to. Mặc định: created_at. */
  timeColumn?: string;
  /** Cột sắp xếp khi client không gửi sortBy. Mặc định: createdAt. */
  defaultSort?: string;
  /** Cột phụ thêm sau cột sắp xếp để thứ tự ổn định giữa các trang. Mặc định: id ASC. */
  tieBreaker?: string;
  /**
   * Thêm điều kiện WHERE. `param(v)` đẩy giá trị vào danh sách tham số và trả về `$n`.
   * `searchParam` là placeholder của ô tìm kiếm (nếu có).
   * Trả về true nếu hook đã tự lọc thời gian, khi đó bộ lọc from/to mặc định bị bỏ qua.
   */
  where?(c: Context, where: string[], param: (value: unknown) => string, searchParam?: string): boolean | void;
  /** Xử lý thêm các dòng của một trang trước khi trả về (ví dụ gắn số liệu tổng hợp). */
  rows?(rows: Row[]): Promise<Row[]>;
}

/** Một bảng được mở qua các route CRUD quản trị `/admin/{path}`. */
export interface Resource {
  /** Đường dẫn sau /admin, ví dụ 'products' hoặc 'products/{productId}/variants'. */
  path: string;
  /** Bảng để ghi (INSERT/UPDATE/DELETE). */
  table: string;
  /** View để đọc (SELECT); không khai báo thì đọc thẳng từ `table`. */
  view?: string;
  /** Các trường client được phép gửi lên; trường khác trong body bị bỏ qua. */
  fields: string[];
  /** Các cột được tìm theo `?search=`. */
  search: string[];
  /** Tiền tố quyền: GET cần `{permission}.read`, POST cần `.create`, PATCH `.update`, DELETE `.delete`. */
  permission: string;
  /** Bảng cha của tài nguyên con: kiểm tra cha tồn tại và tự gán khóa cha khi lưu. */
  parent?: { param: string; column: string; table: string };
  /** Danh sách con trả về toàn bộ, sắp theo sort_order, không phân trang. */
  array?: boolean;
  /** Các tham số query lọc bằng so sánh bằng, ví dụ `?categoryId=`. */
  filters?: string[];
  /** Không tự thêm bộ lọc `status` (cho bảng không có cột status). */
  noStatusFilter?: boolean;
  /** Có sinh route POST / DELETE hay không. Mặc định true. */
  creatable?: boolean;
  deletable?: boolean;
  /** Bổ sung riêng cho câu truy vấn danh sách. */
  list?: ListExtension;
  /** Chạy trước khi khóa/đọc dòng cũ: khóa advisory, kiểm tra quyền, kiểm tra trạng thái. */
  beforeSave?(c: Context, create: boolean): Promise<void>;
  /** Chuẩn hóa và kiểm tra dữ liệu sắp lưu; `old` là dòng cũ đã khóa khi cập nhật. Có thể sửa trực tiếp `data`. */
  prepare?(data: Row, old: Row | undefined, c: Context, create: boolean): Promise<void>;
  /** Tác dụng phụ sau khi INSERT/UPDATE, trước khi ghi audit (ví dụ tạo dòng liên quan, thu hồi phiên). */
  afterSave?(saved: Row, old: Row | undefined, data: Row, c: Context, create: boolean): Promise<void>;
  /** Chạy trước khi đọc dòng để xóa: kiểm tra có được phép xóa không. */
  beforeDelete?(c: Context): Promise<void>;
  /** Chạy sau khi tìm thấy dòng và trước khi DELETE: khóa, xóa các dòng phụ thuộc. */
  onDelete?(found: Row, c: Context): Promise<void>;
  /** Chạy sau khi DELETE, trước khi ghi audit: dọn dẹp liên quan. */
  afterDelete?(found: Row, c: Context): Promise<void>;
}

// Chỉ cho phép sắp xếp theo các cột này, để `sortBy` từ client không chèn được SQL.
const sortable = new Set(['id','created_at','updated_at','code','name','full_name','sku','sort_order','sale_price','price_from','stock_quantity','product_name','total_amount','order_code','receipt_code','invoice_code','adjustment_code','received_at','issued_at','starts_at','ends_at','username','email']);
// Các cột mã nghiệp vụ (SP01, DH12...) được sắp theo phần số thay vì theo chữ.
const codeColumns = new Set(['code','sku','order_code','receipt_code','invoice_code','adjustment_code']);

/** Thực thi CRUD chung; được inject vào các module cần sinh route hoặc cần truy vấn danh sách. */
@Injectable()
export class CrudService {
  constructor(@Inject(Database) private readonly db: Database) {}

  /**
   * READ (danh sách): truy vấn một view có tìm kiếm, lọc, lọc thời gian, lọc nâng cao, sắp xếp và phân trang.
   * Trả về { data, page, limit, total... }. Ngoài route GET tự sinh, orders và inventory cũng gọi trực tiếp hàm này.
   * @param view        bảng/view để SELECT
   * @param search      cột tìm theo `?search=` (ILIKE)
   * @param filters     tham số query lọc bằng so sánh bằng
   * @param conditions  điều kiện WHERE cố định do code truyền vào (ví dụ chỉ đơn của khách hiện tại)
   * @param initial     tham số đi kèm `conditions`
   * @param extension   phần bổ sung riêng của view (xem ListExtension)
   */
  async list(view: string,c: Context,search: string[],filters: string[]=[],conditions: string[]=[],initial: unknown[]=[],extension: ListExtension={}): Promise<unknown> {
    const args=[...initial],where=[...conditions];
    const param=(v:unknown)=>{args.push(v);return `$${args.length}`;};
    let searchParam:string|undefined;
    if(c.query.search && search.length){searchParam=param(`%${String(c.query.search).replace(/[\\%_]/g,'\\$&')}%`);where.push(`(${search.map(s=>`${ident(snake(s))}::text ILIKE ${searchParam}`).join(' OR ')})`);}
    for(const f of filters) if(c.query[f]!==undefined) where.push(`${ident(snake(f))}=${param(c.query[f])}`);
    const periodHandled=extension.where?.(c,where,param,searchParam)===true;
    if(!periodHandled){
      const timeColumn=extension.timeColumn||'created_at';
      if(c.query.from) where.push(`${ident(timeColumn)}>=${param(c.query.from)}::timestamptz`);
      if(c.query.to) where.push(`${ident(timeColumn)}<${param(c.query.to)}::timestamptz`);
    }
    if(c.query.lowStockOnly===true) where.push('stock_quantity<=low_stock_threshold');
    if(c.query.advancedFilter!==undefined) where.push(await compileAdvancedFilter(view,c.query.advancedFilter,args));
    const clause=where.length?` WHERE ${where.join(' AND ')}`:'';
    const {page,limit,offset}=pagination(c.query);
    const count=await this.db.one(`SELECT count(*)::integer AS total FROM ${ident(view)}${clause}`,args);
    const sort=snake(String(c.query.sortBy || extension.defaultSort || 'createdAt'));
    assert(sortable.has(sort),'VALIDATION_ERROR','Trường sắp xếp không hợp lệ.',400);
    const direction=c.query.sortOrder==='asc'?'ASC':'DESC';
    // Compare the sequence numerically so SP99 precedes SP100, before pagination.
    const column=ident(sort);
    const ordering=codeColumns.has(sort)
      ? `regexp_replace(${column}, '[0-9]+$', '') ${direction},substring(${column} from '[0-9]+$')::numeric ${direction} NULLS LAST,${column} ${direction}`
      : `${column} ${direction}`;
    const tieBreaker=sort==='id'?'':`,${extension.tieBreaker||'id ASC'}`;
    const rows=await this.db.query(`SELECT * FROM ${ident(view)}${clause} ORDER BY ${ordering}${tieBreaker} LIMIT $${args.length+1} OFFSET $${args.length+2}`,[...args,limit,offset]);
    const data=extension.rows?await extension.rows(rows):rows;
    return pageResult(data,Number(count.total),page,limit);
  }

  /** READ (một dòng): đọc theo id từ view; với tài nguyên con thì id phải thuộc đúng bảng cha. Không thấy → 404. */
  async read(resource:Resource,c:Context):Promise<Row>{
    const args:unknown[]=[c.params.id];
    let where='id=$1';
    if(resource.parent){args.push(c.params[resource.parent.param]);where+=` AND ${ident(snake(resource.parent.column))}=$2`;}
    return this.db.one(`SELECT * FROM ${ident(resource.view||resource.table)} WHERE ${where}`,args);
  }

  /**
   * CREATE / UPDATE: dùng chung cho POST (create=true) và PATCH (create=false).
   * Khi cập nhật, dòng cũ được khóa FOR UPDATE và `version` client gửi lên phải khớp (chống ghi đè lẫn nhau).
   * Các module cũng gọi trực tiếp hàm này khi cần lưu kèm (ví dụ tạo biến thể đầu tiên cùng sản phẩm).
   */
  async save(r:Resource,c:Context,create:boolean):Promise<Row>{
    await this.parent(r,c);
    await r.beforeSave?.(c,create);
    let old:Row|undefined;
    if(!create){old=await this.db.one<Row>(`SELECT * FROM ${ident(r.table)} WHERE id=$1 FOR UPDATE`,[c.params.id]);await this.read(r,c);version(old,c.body.version);}
    const data:Row=Object.fromEntries(r.fields.filter(f=>c.body[f]!==undefined).map(f=>[f,c.body[f]]));
    await r.prepare?.(data,old,c,create);
    if(r.parent) data[r.parent.column]=c.params[r.parent.param];
    const saved=create?await this.db.insert(r.table,data):await this.db.update(r.table,c.params.id,data);
    await r.afterSave?.(saved,old,data,c,create);
    await this.db.audit(c.actor,create?'CREATE':'UPDATE',r.table,saved.id,c.req.get('x-request-id'));
    return this.read(r,{...c,params:{...c.params,id:String(saved.id)}});
  }

  /** Sinh các route GET danh sách / GET một dòng / POST / PATCH / DELETE `/admin/{path}` cho từng Resource. */
  register(routes:Routes,resources:Resource[]):void{
    for(const r of resources){
      const path=`/admin/${r.path}`;
      routes.add('GET',path,{permission:`${r.permission}.read`},async c=>{
        await this.parent(r,c);
        const conditions:string[]=[],args:unknown[]=[];
        if(r.parent){args.push(c.params[r.parent.param]);conditions.push(`${ident(snake(r.parent.column))}=$1`);}
        if(r.array) return {data:await this.db.query(`SELECT * FROM ${ident(r.view||r.table)}${conditions.length?` WHERE ${conditions.join(' AND ')}`:''} ORDER BY sort_order,id`,args)};
        const status=r.noStatusFilter?[]:['status'];
        return this.list(r.view||r.table,c,r.search,[...status,...(r.filters||[])],conditions,args,r.list);
      });
      if(!r.parent) routes.add('GET',`${path}/{id}`,{permission:`${r.permission}.read`},c=>this.read(r,c));
      if(r.creatable!==false) routes.add('POST',path,{permission:`${r.permission}.create`},c=>this.save(r,c,true));
      routes.add('PATCH',`${path}/{id}`,{permission:`${r.permission}.update`},c=>this.save(r,c,false));
      if(r.deletable!==false) routes.add('DELETE',`${path}/{id}`,{permission:`${r.permission}.delete`},async c=>{
        // DELETE: kiểm tra được phép xóa → tìm dòng → dọn phụ thuộc → xóa → dọn sau xóa → audit.
        await r.beforeDelete?.(c);
        const found=await this.read(r,c);
        await r.onDelete?.(found,c);
        await this.db.query(`DELETE FROM ${ident(r.table)} WHERE id=$1`,[found.id]);
        await r.afterDelete?.(found,c);
        await this.db.audit(c.actor,'DELETE',r.table,found.id,c.req.get('x-request-id'));
        return undefined;
      });
    }
  }

  /** Bảo đảm bảng cha tồn tại (ví dụ sản phẩm của biến thể), nếu không thì trả 404 trước khi làm gì khác. */
  private async parent(resource:Resource,c:Context):Promise<void>{
    if(resource.parent) await this.db.one(`SELECT id FROM ${ident(resource.parent.table)} WHERE id=$1`,[c.params[resource.parent.param]]);
  }
}
