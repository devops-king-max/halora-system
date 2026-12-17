import { Inject, Injectable } from '@nestjs/common';
import { Database, Row } from '../../core/db';
import { Context, Routes } from '../../core/registry';
import { AppError, assert } from '../../core/errors';
import { CrudService, Resource } from '../../core/crud';
import { AuthService, hashPassword } from '../auth/auth.service';
import { lockAdministrators } from '../auth/access-policy';
import { AccountAccess } from './account-access';

/**
 * Tài khoản đăng nhập (STAFF và CUSTOMER), tạo tài khoản, vai trò, quyền và phân quyền từng tài khoản.
 * - CRUD tự sinh chỉ có GET danh sách, GET một dòng và PATCH (đổi trạng thái); không có POST/DELETE.
 * - Tạo tài khoản đi qua createAccount() vì phải tạo kèm hồ sơ nhân viên/khách hàng.
 */
@Injectable()
export class AccountsService {
  private readonly resources: Resource[];
  private readonly access: AccountAccess;
  constructor(@Inject(Database) private readonly db: Database,@Inject(AuthService) private readonly auth: AuthService,@Inject(CrudService) private readonly crud: CrudService) {
    this.access=new AccountAccess(this.db,this.auth);
    // Tài khoản: /admin/accounts
    //   creatable/deletable false: tạo bằng createAccount(), chỉ khóa chứ không xóa
    //   list:       lọc thêm theo `?roleId=`
    //   beforeSave: khóa advisory "halora-administrators" và chỉ ADMIN được sửa tài khoản
    //   afterSave:  đổi trạng thái thì thu hồi mọi phiên và bảo đảm vẫn còn ít nhất một ADMIN hoạt động
    this.resources=[{path:'accounts',table:'accounts',view:'api_accounts',fields:['status'],search:['username','email'],permission:'accounts',filters:['realm'],creatable:false,deletable:false,
      list:{where:(c,where,param)=>{if(c.query.roleId)where.push(`${param(c.query.roleId)}::uuid=ANY(role_ids)`);}},
      beforeSave:async c=>{await lockAdministrators(this.db);await this.auth.guardAdministrator(c.actor);},
      afterSave:async(_saved,old,data,_c,create)=>{
        if(create||!old||data.status===undefined||old.status===data.status) return;
        await this.auth.revoke(old.id);
        await this.auth.ensureActiveAdministrator();
      },
    }];
  }

  /**
   * CREATE tài khoản (thay cho POST tự sinh):
   * - STAFF: chỉ ADMIN được tạo; gắn vào nhân viên có sẵn (employeeId) hoặc tạo hồ sơ nhân viên mới; tối đa một vai trò.
   * - CUSTOMER: mọi nhân viên đang hoạt động được tạo; tạo kèm hồ sơ khách hàng và giỏ hàng rỗng.
   * Mật khẩu được băm trước khi lưu. Trả về tài khoản vừa tạo từ view api_accounts.
   */
  private async createAccount(c:Context):Promise<Row>{
    const body=c.body,staff=body.realm==='STAFF';
    if(staff)await this.auth.guardAdministrator(c.actor);
    else assert(c.actor.realm==='STAFF'&&c.actor.employeeId,'FORBIDDEN','Chỉ nhân viên được cấp tài khoản khách hàng.',403);
    const invalid=(field:string,message:string):never=>{throw new AppError(400,'VALIDATION_ERROR',message,{[field]:[message]});};
    const requiredText=(field:string):string=>{
      const value=body[field];
      if(typeof value!=='string'||!value.trim())invalid(field,'Vui lòng nhập đầy đủ thông tin hồ sơ.');
      return String(value).trim();
    };
    if(!staff){
      if(body.employeeId!==undefined)invalid('employeeId','Tài khoản khách hàng không liên kết hồ sơ nhân viên.');
      if(body.roleIds!==undefined)invalid('roleIds','Khách hàng luôn có vai trò Khách hàng.');
      if(body.position!==undefined)invalid('position','Chức vụ chỉ dành cho hồ sơ nhân viên.');
    }
    let employee:Row|undefined;
    if(staff&&body.employeeId){
      employee=await this.db.one<Row>('SELECT * FROM employees WHERE id=$1 FOR UPDATE',[body.employeeId]);
      assert(!employee.accountId&&employee.status==='ACTIVE','INVALID_STATE','Nhân viên đã có tài khoản hoặc không hoạt động.');
      for(const field of ['fullName','phone','position'])if(body[field]!==undefined)invalid(field,'Hồ sơ nhân viên đã có; vui lòng sửa thông tin tại mục Nhân viên.');
    }
    const profile=employee?null:{fullName:requiredText('fullName'),phone:requiredText('phone'),...(staff?{position:body.position===undefined?'':requiredText('position')}:{})};
    const roleIds=staff?(body.roleIds as string[]|undefined)||[]:[];
    if(new Set(roleIds).size>1)invalid('roleIds','Mỗi tài khoản nhân viên chỉ được gán tối đa một vai trò.');
    for(const id of [...roleIds].sort()){
      const role=(await this.db.query('SELECT code FROM roles WHERE id=$1',[id]))[0];
      if(!role||role.code==='CUSTOMER')invalid('roleIds','Chọn vai trò nhân viên hợp lệ.');
    }
    const account=await this.db.insert('accounts',{realm:body.realm,username:String(body.username).trim(),email:String(body.email).trim().toLowerCase(),passwordHash:await hashPassword(body.password)});
    if(staff){
      if(employee)await this.db.update('employees',employee.id,{accountId:account.id});
      else employee=await this.db.insert('employees',{...profile,accountId:account.id,email:account.email});
      if(body.roleIds!==undefined)await this.db.query('DELETE FROM employee_roles WHERE employee_id=$1',[employee.id]);
      for(const roleId of [...roleIds].sort())await this.db.insert('employee_roles',{employeeId:employee.id,roleId});
    }else{
      const customer=await this.db.insert('customers',{...profile,accountId:account.id});
      await this.db.insert('carts',{customerId:customer.id});
    }
    await this.db.audit(c.actor,'CREATE_ACCOUNT','account',account.id);
    return this.db.one('SELECT * FROM api_accounts WHERE id=$1',[account.id]);
  }

  /** Đăng ký route của module. */
  registerRoutes(routes:Routes):void{
    // POST /admin/accounts: tạo tài khoản (quyền được kiểm tra bên trong theo realm đích).
    routes.add('POST','/admin/accounts',{},c=>this.createAccount(c));
    // Sinh GET /admin/accounts, GET /admin/accounts/{id}, PATCH /admin/accounts/{id}.
    this.crud.register(routes,this.resources);
    // GET /admin/roles, GET /admin/permissions: danh sách vai trò/quyền cố định (chỉ đọc).
    routes.add('GET','/admin/roles',{permission:'roles.read'},async()=>({data:await this.db.query('SELECT * FROM api_roles ORDER BY code')}));
    routes.add('GET','/admin/permissions',{permission:'permissions.read'},async()=>({data:await this.db.query('SELECT * FROM permissions ORDER BY code')}));
    // Phân quyền một tài khoản STAFF (đọc và lưu đều qua AccountAccess, chỉ ADMIN).
    routes.add('GET','/admin/accounts/{id}/access',{permission:'accounts.read'},async c=>{await this.auth.guardAdministrator(c.actor);return this.access.read(c.params.id);});
    routes.add('PUT','/admin/accounts/{id}/access',{permission:'employees.assignRoles'},c=>this.access.save(c));
    // Hai endpoint gán vai trò cũ, giữ để tương thích.
    routes.add('PUT','/admin/accounts/{id}/roles',{permission:'employees.assignRoles'},c=>this.access.save(c,true,true));
    routes.add('PUT','/admin/employees/{id}/roles',{permission:'employees.assignRoles'},c=>this.access.save(c,false,true));
    // POST /admin/employees/{id}/account: cấp tài khoản STAFF cho một nhân viên có sẵn.
    routes.add('POST','/admin/employees/{id}/account',{permission:'employees.createAccount'},async c=>{
      return this.createAccount({...c,body:{...c.body,realm:'STAFF',employeeId:c.params.id}});
    });
  }
}
