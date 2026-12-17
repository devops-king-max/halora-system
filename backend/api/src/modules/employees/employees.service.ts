import { Inject, Injectable } from '@nestjs/common';
import { Database } from '../../core/db';
import { Routes } from '../../core/registry';
import { CrudService, Resource } from '../../core/crud';
import { AuthService } from '../auth/auth.service';
import { lockAdministrators } from '../auth/access-policy';

/**
 * Hồ sơ nhân viên. Việc cấp tài khoản và gán vai trò cho nhân viên nằm ở module accounts.
 * Toàn bộ route là CRUD tự sinh: /admin/employees (GET, GET {id}, POST, PATCH, DELETE).
 */
@Injectable()
export class EmployeesService {
  private readonly resources: Resource[];
  constructor(@Inject(Database) private readonly db: Database,@Inject(AuthService) private readonly auth: AuthService,@Inject(CrudService) private readonly crud: CrudService) {
    this.resources=[{path:'employees',table:'employees',view:'api_employees',fields:['fullName','phone','email','position','status'],search:['code','fullName','phone','email'],permission:'employees',
      // beforeSave: khóa advisory để hai thao tác song song không cùng làm mất ADMIN cuối cùng
      beforeSave:async()=>lockAdministrators(this.db),
      // prepare: chức vụ không bắt buộc khi thêm mới, lưu chuỗi rỗng
      prepare:async(data,_old,_c,create)=>{if(create&&data.position===undefined)data.position='';},
      afterSave:async(_saved,old,data,_c,create)=>{
        // afterSave: đổi trạng thái (ví dụ nghỉ việc) thì thu hồi phiên và bảo đảm vẫn còn ADMIN hoạt động
        if(create||!old||data.status===undefined||old.status===data.status) return;
        if(old.accountId) await this.auth.revoke(old.accountId);
        await this.auth.ensureActiveAdministrator();
      },
      // onDelete: khóa advisory trước khi xóa hồ sơ
      onDelete:async()=>lockAdministrators(this.db),
      // afterDelete: tài khoản gắn với nhân viên bị khóa (INACTIVE), thu hồi phiên, kiểm tra còn ADMIN
      afterDelete:async found=>{
        if(found.accountId){await this.db.update('accounts',found.accountId,{status:'INACTIVE'});await this.auth.revoke(found.accountId);}
        await this.auth.ensureActiveAdministrator();
      },
    }];
  }
  /** Sinh GET/POST/PATCH/DELETE /admin/employees. */
  registerRoutes(routes:Routes):void{ this.crud.register(routes,this.resources); }
}
