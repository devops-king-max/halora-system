import { Inject, Injectable } from '@nestjs/common';
import { Database, Row, ident } from '../../core/db';
import { Context, Routes } from '../../core/registry';
import { assert, version } from '../../core/errors';
import { CrudService, ListExtension, Resource } from '../../core/crud';
import { publicProductPrices } from '../promotions/promotion-pricing';

/**
 * Danh mục hàng hóa: loại sản phẩm, thương hiệu, sản phẩm, biến thể, ảnh, banner.
 * - Route quản trị /admin/... sinh tự động từ mảng `resources` qua CrudService.
 * - Route công khai /categories, /brands, /banners, /products cho web khách hàng viết tay trong registerRoutes().
 */
@Injectable()
export class CatalogService {
  private readonly variants: Resource;
  private readonly resources: Resource[];
  constructor(@Inject(Database) private readonly db: Database,@Inject(CrudService) private readonly crud: CrudService) {
    // Ảnh phải là file đã upload thật vào media_assets; không có thì 404, không nhận URL tự nhập.
    const requireMedia=(id:unknown)=>this.db.one('SELECT id FROM media_assets WHERE id=$1',[id]);
    // Biến thể (SKU) — tài nguyên con của sản phẩm: /admin/products/{productId}/variants
    //   prepare:   không cho đổi mã SKU đã cấp
    //   afterSave: biến thể mới được tạo kèm một dòng tồn kho bằng 0
    //   onDelete:  chỉ xóa dòng tồn kho nếu chưa từng có nhập/xuất (còn lịch sử thì khóa ngoại sẽ chặn xóa)
    this.variants={path:'products/{productId}/variants',table:'product_variants',view:'api_variants',fields:['sku','name','color','volumeMl','weightGrams','salePrice','referenceCostPrice','lowStockThreshold','status'],search:['sku','name'],permission:'products',parent:{param:'productId',column:'productId',table:'products'},
      prepare:async(data,old)=>{if(old&&data.sku!==undefined) assert(data.sku===old.sku,'INVALID_STATE','Không đổi mã SKU đã cấp.');},
      afterSave:async(saved,_old,_data,_c,create)=>{if(create) await this.db.query('INSERT INTO inventory_balances(variant_id) VALUES($1)',[saved.id]);},
      onDelete:async found=>{await this.db.query('DELETE FROM inventory_balances WHERE variant_id=$1 AND stock_quantity=0 AND NOT EXISTS(SELECT 1 FROM stock_movements WHERE variant_id=$1)',[found.id]);},
    };
    this.resources=[
      // Loại sản phẩm: /admin/categories — CRUD thuần, không có hook
      {path:'categories',table:'categories',fields:['name','description','status'],search:['code','name'],permission:'categories'},
      // Thương hiệu: /admin/brands — prepare kiểm tra ảnh đại diện có tồn tại
      {path:'brands',table:'brands',view:'api_brands',fields:['name','description','status','thumbnailMediaId'],search:['code','name'],permission:'brands',
        prepare:async data=>{if(data.thumbnailMediaId) await requireMedia(data.thumbnailMediaId);}},
      // Sản phẩm: /admin/products
      //   list:      thêm lọc khoảng giá, còn hàng, tìm theo SKU và tóm tắt biến thể (xem productList)
      //   prepare:   kiểm tra ảnh đại diện
      //   afterSave: nếu POST kèm `initialVariant` thì tạo luôn biến thể đầu tiên trong cùng transaction
      {path:'products',table:'products',view:'api_products',fields:['name','slug','categoryId','brandId','description','ingredients','benefits','isFeatured','status','thumbnailMediaId'],search:['code','name'],permission:'products',filters:['categoryId','brandId','isFeatured'],
        list:this.productList('api_products'),
        prepare:async data=>{if(data.thumbnailMediaId) await requireMedia(data.thumbnailMediaId);},
        afterSave:async(saved,_old,_data,c,create)=>{
          if(!create||c.body.initialVariant===undefined) return;
          const price=c.body.initialVariant as Row;
          await this.crud.save(this.variants,{...c,params:{productId:String(saved.id)},body:{
            name:saved.name,color:null,volumeMl:null,weightGrams:null,salePrice:price.salePrice,
            referenceCostPrice:price.referenceCostPrice??null,lowStockThreshold:price.lowStockThreshold??5,status:saved.status,
          }},true);
        }},
      this.variants,
      // Ảnh sản phẩm: /admin/products/{productId}/images — trả cả danh sách theo sort_order, không phân trang
      {path:'products/{productId}/images',table:'product_images',view:'api_images',fields:['mediaId','variantId','altText','sortOrder'],search:[],permission:'products',array:true,parent:{param:'productId',column:'productId',table:'products'}},
      // Banner trang chủ: /admin/banners — prepare kiểm tra ảnh
      {path:'banners',table:'banners',view:'api_banners',fields:['title','subtitle','linkUrl','sortOrder','status','mediaId'],search:['code','title'],permission:'banners',filters:['status'],
        prepare:async data=>{if(data.mediaId) await requireMedia(data.mediaId);}},
    ];
  }

  /**
   * Bổ sung cho danh sách sản phẩm (dùng cho cả quản trị lẫn web khách hàng):
   * - where: lọc minPrice/maxPrice, inStock, và mở rộng ô tìm kiếm sang cả mã SKU của biến thể
   * - rows:  gắn danh sách SKU và (riêng quản trị) tóm tắt số biến thể, tồn kho, giá thấp nhất/cao nhất
   */
  private productList(view:'api_products'|'api_public_products'):ListExtension{
    const admin=view==='api_products';
    return {
      where:(c,where,param,searchParam)=>{
        if(c.query.minPrice!==undefined) where.push(admin?`EXISTS(SELECT 1 FROM product_variants v WHERE v.product_id=api_products.id AND v.sale_price>=${param(c.query.minPrice)})`:`price_from>=${param(c.query.minPrice)}`);
        if(c.query.maxPrice!==undefined) where.push(admin?`EXISTS(SELECT 1 FROM product_variants v WHERE v.product_id=api_products.id AND v.sale_price<=${param(c.query.maxPrice)})`:`price_from<=${param(c.query.maxPrice)}`);
        if(c.query.inStock===true) where.push(`EXISTS(SELECT 1 FROM product_variants v JOIN inventory_balances b ON b.variant_id=v.id WHERE v.product_id=${ident(view)}.id AND v.status='ACTIVE' AND b.stock_quantity>v.low_stock_threshold)`);
        if(searchParam) { /* Product SKU search is included alongside product name. */
          const old=where.findIndex(w=>w.includes('ILIKE'));
          if(old>=0) where[old]=`(${where[old]} OR EXISTS(SELECT 1 FROM product_variants v WHERE v.product_id=${ident(view)}.id AND v.sku ILIKE ${searchParam}))`;
        }
      },
      rows:rows=>this.productListData(rows,admin),
    };
  }
  /** Gom số liệu biến thể cho cả trang bằng một truy vấn duy nhất (tránh N+1 truy vấn cho từng sản phẩm). */
  private async productListData(products: Row[], admin: boolean): Promise<Row[]> {
    if (!products.length) return products;
    // One projection per page, including inactive SKUs just like existing SKU search.
    const aggregates = await this.db.query(`SELECT v.product_id,
      array_agg(v.sku ORDER BY v.sku) AS search_skus,
      count(*)::integer AS variant_count${admin ? `,
      COALESCE(sum(COALESCE(b.stock_quantity,0)),0)::text AS stock_quantity,
      min(v.sale_price)::text AS min_price, max(v.sale_price)::text AS max_price` : ''}
      FROM product_variants v ${admin ? 'LEFT JOIN inventory_balances b ON b.variant_id=v.id' : ''}
      WHERE v.product_id=ANY($1::uuid[]) GROUP BY v.product_id`, [products.map(p => p.id)]);
    const byProduct = new Map(aggregates.map(row => [row.productId, row]));
    return products.map(product => {
      const row = byProduct.get(product.id);
      return { ...product, searchSkus: row?.searchSkus ?? [], ...(admin ? { variantSummary: {
        variantCount: row?.variantCount ?? 0, stockQuantity: row?.stockQuantity ?? '0',
        minPrice: row?.minPrice ?? null, maxPrice: row?.maxPrice ?? null,
      } } : {}) };
    });
  }

  /** Đăng ký route của module: route CRUD tự sinh + các route riêng bên dưới. */
  registerRoutes(routes:Routes):void{
    // PUT /admin/products/{id}/thumbnail và /admin/brands/{id}/thumbnail: chỉ đổi ảnh đại diện (có kiểm tra version).
    for(const resource of ['products','brands'])routes.add('PUT',`/admin/${resource}/{id}/thumbnail`,{permission:`${resource}.update`},async c=>{
      const row=await this.db.one(`SELECT * FROM ${ident(resource)} WHERE id=$1 FOR UPDATE`,[c.params.id]);version(row,c.body.version);
      if(c.body.mediaId)await this.db.one('SELECT id FROM media_assets WHERE id=$1',[c.body.mediaId]);
      await this.db.update(resource,row.id,{thumbnailMediaId:c.body.mediaId});
      await this.db.audit(c.actor,'SET_THUMBNAIL',resource,row.id);
      return this.db.one(`SELECT * FROM ${resource==='products'?'api_products':'api_brands'} WHERE id=$1`,[row.id]);
    });
    // Sinh GET/POST/PATCH/DELETE /admin/... cho categories, brands, products, variants, images, banners.
    this.crud.register(routes,this.resources);
    // Các route công khai bên dưới chỉ đọc và chỉ trả dữ liệu đang ACTIVE cho web khách hàng.
    // GET /categories, GET /brands: danh sách đang hoạt động.
    for(const table of ['categories','brands']) routes.add('GET',`/${table}`,{public:true},c=>this.crud.list(table==='brands'?'api_brands':table,c,['code','name'],[],["status='ACTIVE'"]));
    // GET /banners: banner đang hiển thị, theo thứ tự sắp xếp.
    routes.add('GET','/banners',{public:true},async()=>({data:await this.db.query("SELECT * FROM api_public_banners ORDER BY sort_order ASC, created_at DESC")}));
    // GET /products: danh sách sản phẩm cho khách, kèm giá sau ưu đãi sản phẩm.
    routes.add('GET','/products',{public:true},async c=>{
      const result=await this.crud.list('api_public_products',c,['code','name'],['categoryId','brandId','isFeatured'],[],[],this.productList('api_public_products')) as {data:Row[]};
      return {...result,data:await publicProductPrices(this.db,result.data)};
    });
    // GET /products/{id}: chi tiết sản phẩm, gồm biến thể đang bán, số lượng có thể mua, ảnh và giá ưu đãi.
    routes.add('GET','/products/{id}',{public:true},async (c:Context)=>{
      const p=await this.db.one('SELECT * FROM api_public_products WHERE id=$1',[c.params.id]);
      const info=await this.db.one('SELECT description,ingredients,benefits FROM products WHERE id=$1',[c.params.id]);
      const variants=await this.db.query("SELECT id,product_id,sku,name,color,volume_ml,weight_grams,sale_price,stock_quantity,GREATEST(stock_quantity-low_stock_threshold,0)::integer AS available_quantity,status FROM api_variants WHERE product_id=$1 AND status='ACTIVE' ORDER BY created_at,id",[c.params.id]);
      const images=await this.db.query('SELECT * FROM api_images WHERE product_id=$1 ORDER BY sort_order,id',[c.params.id]);
      return (await publicProductPrices(this.db,[{...p,...info,variants,images}],Number(c.query.quantity||1)))[0];
    });
  }
}
