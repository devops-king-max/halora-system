import { Inject, Injectable } from '@nestjs/common';
import { Routes } from '../../core/registry';
import { assert } from '../../core/errors';
import { CrudService, Resource } from '../../core/crud';

/**
 * Nhà cung cấp và các biến thể mỗi nhà cung cấp báo giá.
 * Toàn bộ route là CRUD tự sinh.
 */
@Injectable()
export class SuppliersService {
  private readonly resources: Resource[] = [
    // Nhà cung cấp: /admin/suppliers — CRUD thuần, không có hook
    {path:'suppliers',table:'suppliers',fields:['name','contactName','phone','email','address','status'],search:['code','name','phone','email'],permission:'suppliers'},
    // Liên kết cung ứng: /admin/suppliers/{supplierId}/variants — prepare không cho đổi sang biến thể khác khi sửa
    {path:'suppliers/{supplierId}/variants',table:'supplier_variants',view:'api_supplier_variants',fields:['variantId','quotedCostPrice','status'],search:['sku','productName','variantName'],permission:'suppliers',parent:{param:'supplierId',column:'supplierId',table:'suppliers'},
      prepare:async(data,old,_c,create)=>{if(!create&&old) assert(data.variantId===undefined||data.variantId===old.variantId,'INVALID_STATE','Không thay biến thể của liên kết cung ứng.');}},
  ];
  constructor(@Inject(CrudService) private readonly crud: CrudService) {}
  /** Sinh GET/POST/PATCH/DELETE cho suppliers và suppliers/{supplierId}/variants. */
  registerRoutes(routes:Routes):void{ this.crud.register(routes,this.resources); }
}
