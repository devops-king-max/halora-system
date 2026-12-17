import { Database, Row } from '../../core/db';

export const money=(value:unknown):bigint=>BigInt(String(value));
export function discount(base:bigint,percent:unknown,cap:unknown):bigint{
  const [whole,fraction='']=String(percent).split('.');
  const rate=BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
  let amount=base*rate/10000n;
  if(cap!==null&&cap!==undefined&&amount>money(cap))amount=money(cap);
  return amount>base?base:amount;
}
function effectivePercentage(base:bigint,amount:bigint):string{
  const rate=base>0n?amount*10000n/base:0n;
  return `${rate/100n}.${(rate%100n).toString().padStart(2,'0')}`;
}
export function ruleDiscount(base:bigint,rule:Row):bigint{
  if(rule.discountType!=='FIXED')return discount(base,rule.discountPercent,rule.maxDiscountAmount);
  let amount=money(rule.discountAmount);
  if(rule.maxDiscountAmount!=null&&amount>money(rule.maxDiscountAmount))amount=money(rule.maxDiscountAmount);
  return amount>base?base:amount;
}
export function bestProductRule(rules:Row[],variant:Row,quantity:number):{rule:Row|null;amount:bigint}{
  let rule:Row|null=null,amount=0n;
  for(const candidate of rules){
    if(candidate.productId!==variant.productId||(candidate.variantId!==null&&candidate.variantId!==variant.id)||quantity<Number(candidate.minQuantity))continue;
    const value=ruleDiscount(money(variant.salePrice)*BigInt(quantity),candidate);
    if(value>amount){rule=candidate;amount=value;}
  }
  return {rule,amount};
}
// Count distinct orders, not lines: one program consumes one use per order.
export async function promotionAvailability(db:Database,editingOrderId?:string):Promise<Row[]>{
  return db.query(`SELECT p.*,(SELECT count(DISTINCT d.order_id)::integer FROM order_discounts d JOIN orders o ON o.id=d.order_id
    WHERE d.promotion_id=p.id AND o.status<>'CANCELLED' AND ($1::uuid IS NULL OR o.id<>$1)) AS committed_uses
    FROM promotions p WHERE p.status='ACTIVE' AND p.starts_at<=statement_timestamp() AND p.ends_at>=statement_timestamp() ORDER BY p.id`,[editingOrderId||null]);
}
export async function publicProductPrices(db:Database,products:Row[],quantity=1):Promise<Row[]>{
  if(!products.length)return products;
  const active=(await promotionAvailability(db)).filter(p=>p.maxUses===null||Number(p.committedUses)<Number(p.maxUses));
  const rules=await db.query(`SELECT r.*,p.name AS promotion_name FROM product_promotion_rules r JOIN promotions p ON p.id=r.promotion_id
    WHERE r.promotion_id=ANY($1::uuid[]) AND r.product_id=ANY($2::uuid[]) ORDER BY r.id`,[active.map(p=>p.id),products.map(p=>p.id)]);
  const variants=await db.query("SELECT v.id,v.product_id,v.sale_price,(COALESCE(b.stock_quantity,0)>v.low_stock_threshold) AS in_stock FROM product_variants v LEFT JOIN inventory_balances b ON b.variant_id=v.id WHERE v.product_id=ANY($1::uuid[]) AND v.status='ACTIVE' ORDER BY v.id",[products.map(p=>p.id)]);
  const price=(v:Row)=>{
    const {rule,amount}=bestProductRule(rules,v,quantity),base=money(v.salePrice)*BigInt(quantity);
    return {...v,discountedPrice:((base-amount)/BigInt(quantity)).toString(),productDiscountAmount:amount.toString(),lineTotal:(base-amount).toString(),discountPercent:effectivePercentage(base,amount),promotionName:rule?.promotionName||null};
  };
  return products.map(p=>{
    // Summary prices always describe a single unit. Detail lines describe the selected quantity.
    const priced=variants.filter(v=>v.productId===p.id).map(v=>{
      const {amount}=bestProductRule(rules,v,1);return {original:money(v.salePrice),effective:money(v.salePrice)-amount,inStock:v.inStock===true};
    }).sort((a,b)=>a.effective<b.effective?-1:a.effective>b.effective?1:0);
    const first=priced[0],last=priced[priced.length-1];
    return {...p,discountPercent:first?effectivePercentage(first.original,first.original-first.effective):'0.00',originalPriceFrom:first?.original.toString()??null,discountedPriceFrom:first?.effective.toString()??null,discountedPriceTo:last?.effective.toString()??null,
      ...(Array.isArray(p.searchSkus)?{filterVariants:priced.map(v=>({discountedPrice:v.effective.toString(),inStock:v.inStock}))}:{}),
      ...(Array.isArray(p.variants)?{variants:(p.variants as Row[]).map(price)}:{})};
  });
}
