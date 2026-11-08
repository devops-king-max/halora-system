import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogPriceCeiling, priceAtSliderPosition, priceSliderState } from '../dist/index.js';

test('slider bounds use complete SKU prices and distinguish unloaded, empty and zero-price catalogs', () => {
  assert.equal(catalogPriceCeiling(undefined), undefined);
  assert.equal(catalogPriceCeiling([]), '0');
  assert.equal(catalogPriceCeiling([{filterVariants:[{discountedPrice:'0',inStock:true}]}]), '0');
  assert.equal(catalogPriceCeiling([{filterVariants:[{discountedPrice:'100000',inStock:true}]},{filterVariants:[{discountedPrice:'900000',inStock:false}]}]), '900000');
  assert.throws(()=>catalogPriceCeiling([{}]),/cập nhật máy chủ/);
  assert.equal(priceSliderState(undefined,'500000').maximum,undefined);
  assert.equal(priceSliderState('0').steps,0);
});

test('dragging and editing map in both directions without converting money to floating point', () => {
  assert.equal(priceAtSliderPosition('1000000',0),'0');
  assert.equal(priceAtSliderPosition('1000000',250),'250000');
  assert.equal(priceAtSliderPosition('1000000',1000),'1000000');
  assert.equal(priceSliderState('1000000','250000').position,250);
  const exact=priceSliderState('999999999999999999','9007199254740993');
  assert.equal(exact.amount,'9007199254740993');
  assert.equal(exact.maximum,'999999999999999999');
  assert.equal(priceAtSliderPosition(exact.maximum,500),'500000000000000000');
  assert.equal(priceSliderState('3','2').position,2);
  assert.equal(priceAtSliderPosition('3',1),'1');
  assert.equal(priceAtSliderPosition('0',500),'0');
});

test('typing above the catalog expands bounds and remembered bounds do not jump during a drag', () => {
  const typed=priceSliderState('1000000','2000000');
  assert.equal(typed.maximum,'2000000');assert.equal(typed.position,1000);
  const dragged=priceAtSliderPosition(typed.maximum,750);
  assert.equal(dragged,'1500000');
  const state=priceSliderState('1000000',dragged,typed.maximum);
  assert.equal(state.maximum,'2000000');assert.equal(state.position,750);
  assert.equal(priceSliderState('1000000','0',state.maximum).maximum,'2000000');
  assert.equal(priceSliderState('1000000','250001').amount,'250001');
});

test('empty and invalid typed values are not silently replaced or used to expand slider bounds', () => {
  for(const value of ['', ' ', '-1','1.5','1e3','1000000000000000000']) {
    const state=priceSliderState('500000',value);
    assert.equal(state.amount,undefined);assert.equal(state.maximum,'500000');assert.equal(state.position,0);
  }
  assert.equal(priceSliderState('1000','0005').amount,'5');
  assert.equal(priceAtSliderPosition('1000',Infinity),'0');
  assert.equal(priceAtSliderPosition('1000',-100),'0');
  assert.equal(priceAtSliderPosition('1000',2000),'1000');
});
