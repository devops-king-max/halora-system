import { Inject, Injectable } from '@nestjs/common';
import { Database, Row } from '../../core/db';
import { Context, Routes } from '../../core/registry';
import { version } from '../../core/errors';
import { CrudService, Resource } from '../../core/crud';
import { AuthService } from '../auth/auth.service';

/**
 * Khách hàng:
 * - Quản trị: CRUD tự sinh /admin/customers (không có POST) và xem địa chỉ của một khách.
 * - Khách tự thao tác: /me/profile (hồ sơ) và /me/addresses (sổ địa chỉ), luôn giới hạn trong dữ liệu của chính khách.
 */
@Injectable()
export class CustomersService {
  private readonly resources: Resource[];
  constructor(@Inject(Database) private readonly db:Database,@Inject(AuthService) private readonly auth:AuthService,@Inject(CrudService) private readonly crud:CrudService){
    // Khách hàng: /admin/customers
    //   creatable false: khách được tạo khi tự đăng ký hoặc qua POST /admin/accounts
    //   afterSave:   đổi trạng thái (ví dụ khóa) thì thu hồi phiên đăng nhập của khách
    //   afterDelete: xóa luôn tài khoản đăng nhập của khách
    this.resources=[{path:'customers',table:'customers',view:'api_customers',fields:['fullName','phone','status'],search:['code','fullName','phone','email'],permission:'customers',filters:['accountStatus'],creatable:false,
      afterSave:async(_saved,old,data,_c,create)=>{if(!create&&old&&data.status!==undefined&&old.status!==data.status&&old.accountId) await this.auth.revoke(old.accountId);},
      afterDelete:async found=>{await this.db.query('DELETE FROM accounts WHERE id=$1',[found.accountId]);},
    }];
  }
  /** Đăng ký route của module. */
  registerRoutes(routes:Routes):void{
    // Sinh GET /admin/customers, GET /admin/customers/{id}, PATCH, DELETE.
    this.crud.register(routes,this.resources);
    // GET / PATCH /me/profile: khách xem và sửa họ tên, số điện thoại (có kiểm tra version).
    routes.add('GET','/me/profile',{customer:true},c=>this.db.one('SELECT * FROM api_customers WHERE id=$1',[c.actor.customerId]));
    routes.add('PATCH','/me/profile',{customer:true},async c=>{
      const row=await this.db.one('SELECT * FROM customers WHERE id=$1 FOR UPDATE',[c.actor.customerId]);version(row,c.body.version);
      await this.db.update('customers',row.id,{fullName:c.body.fullName,phone:c.body.phone});
      return this.db.one('SELECT * FROM api_customers WHERE id=$1',[row.id]);
    });
    // /me/addresses: CRUD sổ địa chỉ của khách đang đăng nhập.
    routes.add('GET','/me/addresses',{customer:true},async c=>({data:await this.db.query('SELECT * FROM customer_addresses WHERE customer_id=$1 ORDER BY is_default DESC,created_at,id',[c.actor.customerId])}));
    routes.add('POST','/me/addresses',{customer:true},c=>this.saveAddress(c,true));
    routes.add('PATCH','/me/addresses/{id}',{customer:true},c=>this.saveAddress(c,false));
    routes.add('DELETE','/me/addresses/{id}',{customer:true},async c=>{
      await this.db.one('SELECT id FROM customers WHERE id=$1 FOR UPDATE',[c.actor.customerId]);
      const row=await this.db.one('DELETE FROM customer_addresses WHERE id=$1 AND customer_id=$2 RETURNING id',[c.params.id,c.actor.customerId]);
      await this.db.audit(c.actor,'DELETE','customer_address',row.id);
    });
    // GET /admin/customers/{id}/addresses: nhân viên xem sổ địa chỉ của một khách.
    routes.add('GET','/admin/customers/{id}/addresses',{permission:'customers.read'},async c=>{
      await this.db.one('SELECT id FROM customers WHERE id=$1',[c.params.id]);
      return {data:await this.db.query('SELECT * FROM customer_addresses WHERE customer_id=$1 ORDER BY is_default DESC,created_at,id',[c.params.id])};
    });
  }
  /**
   * CREATE / UPDATE địa chỉ của khách đang đăng nhập.
   * Khóa hồ sơ khách để các lần lưu song song không tạo ra hai địa chỉ mặc định; đặt isDefault thì bỏ mặc định ở địa chỉ khác.
   */
  private async saveAddress(c:Context,create:boolean):Promise<Row>{
    await this.db.one('SELECT id FROM customers WHERE id=$1 FOR UPDATE',[c.actor.customerId]);
    if(!create){const a=await this.db.one('SELECT * FROM customer_addresses WHERE id=$1 AND customer_id=$2 FOR UPDATE',[c.params.id,c.actor.customerId]);version(a,c.body.version);}
    if(c.body.isDefault===true) await this.db.query('UPDATE customer_addresses SET is_default=false WHERE customer_id=$1 AND is_default AND id<>$2::uuid',[c.actor.customerId,create?'00000000-0000-0000-0000-000000000000':c.params.id]);
    const fields=['recipientName','recipientPhone','addressLine','provinceName','wardName','isDefault'];
    const data:Row=Object.fromEntries(fields.filter(f=>c.body[f]!==undefined).map(f=>[f,c.body[f]]));
    return create?this.db.insert('customer_addresses',{...data,customerId:c.actor.customerId}):this.db.update('customer_addresses',c.params.id,data);
  }
}
