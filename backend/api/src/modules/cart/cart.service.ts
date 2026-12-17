import { Inject, Injectable } from '@nestjs/common';
import { Database, Row } from '../../core/db';
import { Routes } from '../../core/registry';
import { version } from '../../core/errors';
import { assertPurchasableStock } from '../inventory/availability';

/**
 * Giỏ hàng của khách đang đăng nhập. Không dùng CRUD chung vì mỗi khách chỉ có một giỏ và mọi thao tác phải kiểm tra tồn kho.
 * Thêm hàng vào giỏ không giữ kho; kho chỉ bị trừ khi nhân viên xác nhận đơn.
 * Mỗi thao tác ghi khóa giỏ (FOR UPDATE) và chạm vào dòng carts để tăng version.
 */
@Injectable()
export class CartService {
  constructor(@Inject(Database) private readonly db:Database){}
  /** Lấy giỏ của khách; lock=true để khóa giỏ khi sắp ghi (OrdersService cũng dùng khi đặt hàng). */
  async cart(customerId:unknown,lock=false):Promise<Row>{
    return this.db.one(`SELECT * FROM carts WHERE customer_id=$1${lock?' FOR UPDATE':''}`,[customerId]);
  }
  /** READ: giỏ kèm từng dòng (tên, SKU, ảnh, giá, số lượng còn mua được, còn bán không) và tổng số lượng/tạm tính. */
  async cartDetail(customerId:unknown):Promise<Row>{
    const cart=await this.cart(customerId);
    const items=await this.db.query(`SELECT ci.id,ci.product_id,ci.variant_id,p.name AS product_name,v.name AS variant_name,v.sku,
      COALESCE((SELECT i.url FROM api_images i WHERE i.product_id=p.id AND i.variant_id=v.id ORDER BY i.sort_order,i.id LIMIT 1),(SELECT m.url FROM media_assets m WHERE m.id=p.thumbnail_media_id),(SELECT i.url FROM api_images i WHERE i.product_id=p.id AND i.variant_id IS NULL ORDER BY i.sort_order,i.id LIMIT 1)) AS thumbnail_url,
      ci.quantity,v.sale_price AS unit_price,(ci.quantity*v.sale_price)::numeric(18,0) AS line_subtotal,b.stock_quantity,
      GREATEST(b.stock_quantity-v.low_stock_threshold,0)::integer AS available_quantity,
      (v.status='ACTIVE' AND p.status='ACTIVE' AND c.status='ACTIVE' AND br.status='ACTIVE' AND b.stock_quantity>v.low_stock_threshold) AS is_available
      FROM cart_items ci JOIN product_variants v ON v.id=ci.variant_id JOIN products p ON p.id=v.product_id JOIN categories c ON c.id=p.category_id JOIN brands br ON br.id=p.brand_id JOIN inventory_balances b ON b.variant_id=v.id WHERE ci.cart_id=$1 ORDER BY ci.id`,[cart.id]);
    return {id:cart.id,version:cart.version,items,totalQuantity:items.reduce((s,i)=>s+Number(i.quantity),0),subtotalAmount:items.reduce((s,i)=>s+BigInt(String(i.lineSubtotal)),0n).toString()};
  }
  /** Đăng ký route của module. */
  registerRoutes(routes:Routes):void{
    // GET /me/cart: xem giỏ.
    routes.add('GET','/me/cart',{customer:true},c=>this.cartDetail(c.actor.customerId));
    // POST /me/cart/items (CREATE): thêm biến thể vào giỏ; đã có thì cộng dồn. Chặn nếu vượt số lượng có thể mua.
    routes.add('POST','/me/cart/items',{customer:true},async c=>{
      const cart=await this.cart(c.actor.customerId,true);
      const variant=await this.db.one("SELECT v.*,b.stock_quantity FROM product_variants v JOIN products p ON p.id=v.product_id JOIN api_public_products a ON a.id=p.id JOIN inventory_balances b ON b.variant_id=v.id WHERE v.id=$1 AND v.status='ACTIVE' FOR SHARE OF v,b",[c.body.variantId]);
      const existing=await this.db.query('SELECT quantity FROM cart_items WHERE cart_id=$1 AND variant_id=$2',[cart.id,variant.id]);
      assertPurchasableStock(Number(variant.stockQuantity),Number(variant.lowStockThreshold),Number(existing[0]?.quantity||0)+Number(c.body.quantity),variant.sku);
      await this.db.query('INSERT INTO cart_items(cart_id,product_id,variant_id,quantity) VALUES($1,$2,$3,$4) ON CONFLICT(cart_id,variant_id) DO UPDATE SET quantity=cart_items.quantity+excluded.quantity',[cart.id,variant.productId,variant.id,c.body.quantity]);
      await this.db.query('UPDATE carts SET customer_id=customer_id WHERE id=$1',[cart.id]);
      return this.cartDetail(c.actor.customerId);
    });
    // PATCH /me/cart/items/{id} (UPDATE): đổi số lượng một dòng; kiểm tra version giỏ và tồn kho.
    routes.add('PATCH','/me/cart/items/{id}',{customer:true},async c=>{
      const cart=await this.cart(c.actor.customerId,true);version(cart,c.body.version);
      const item=await this.db.one('SELECT variant_id FROM cart_items WHERE id=$1 AND cart_id=$2',[c.params.id,cart.id]);
      const variant=await this.db.one('SELECT v.*,b.stock_quantity FROM product_variants v JOIN inventory_balances b ON b.variant_id=v.id WHERE v.id=$1 FOR SHARE OF v,b',[item.variantId]);
      assertPurchasableStock(Number(variant.stockQuantity),Number(variant.lowStockThreshold),Number(c.body.quantity),variant.sku);
      await this.db.one('UPDATE cart_items SET quantity=$3 WHERE id=$1 AND cart_id=$2 RETURNING id',[c.params.id,cart.id,c.body.quantity]);
      await this.db.query('UPDATE carts SET customer_id=customer_id WHERE id=$1',[cart.id]);
      return this.cartDetail(c.actor.customerId);
    });
    // DELETE /me/cart/items (xóa hết) và DELETE /me/cart/items/{id} (xóa một dòng); version giỏ gửi qua query.
    for(const single of [false,true]) routes.add('DELETE',`/me/cart/items${single?'/{id}':''}`,{customer:true},async c=>{
      const cart=await this.cart(c.actor.customerId,true);version(cart,Number(c.query.version));
      if(single) await this.db.one('DELETE FROM cart_items WHERE id=$1 AND cart_id=$2 RETURNING id',[c.params.id,cart.id]);
      else await this.db.query('DELETE FROM cart_items WHERE cart_id=$1',[cart.id]);
      await this.db.query('UPDATE carts SET customer_id=customer_id WHERE id=$1',[cart.id]);
    });
  }
}
