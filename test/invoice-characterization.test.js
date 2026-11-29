'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');
var tax = require('../lib/tax');

// Mirrors the line item shape assembled in routes/orders.js. The data stays in
// memory; these tests never load or write data/db.json.
function orderFrom(items, coupon) {
  var charged = pricing.computeTotals(items, coupon);
  return {
    id: 42,
    date: '2026-11-29',
    customer: 'Test Customer',
    paymentMode: 'cash',
    status: 'completed',
    items: items,
    coupon: coupon,
    subtotal: charged.subtotal,
    discount: charged.discount,
    tax: charged.tax,
    total: charged.total
  };
}

test('pricing records the order total and GST using the HSN slab and post-discount taxable value', function () {
  var items = [
    { id: 1, sku: 'RICE-1', name: 'Rice', hsn: '1006', price: 100, qty: 2 }
  ];

  var charged = pricing.computeTotals(items, 'WELCOME');

  assert.deepEqual({
    subtotal: charged.subtotal,
    discount: charged.discount,
    taxable: charged.taxable,
    tax: charged.tax,
    cgst: charged.cgst,
    sgst: charged.sgst,
    total: charged.total
  }, {
    subtotal: 200,
    discount: 10,
    taxable: 190,
    tax: 9.5,
    cgst: 4.75,
    sgst: 4.75,
    total: 199.5
  });
  assert.equal(tax.getRateForItem(items[0]), 0.05);
});

test('invoice matches the HSN rate and post-discount GST used for the charged order', function () {
  var order = orderFrom([
    { id: 1, sku: 'RICE-1', name: 'Rice', hsn: '1006', price: 100, qty: 2 }
  ], 'WELCOME');

  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(order.total, 199.5); // amount recorded as billed by the order path
  assert.deepEqual({
    subtotal: figures.subtotal,
    discount: figures.discount,
    tax: figures.tax,
    total: figures.total,
    rowGstPercent: figures.rows[0].gstPercent,
    rowTax: figures.rows[0].lineTax
  }, {
    subtotal: 200,
    discount: 10,
    tax: 9.5,
    total: 199.5,
    rowGstPercent: 5,
    rowTax: 9.5
  });
});

test('invoice renders the CGST and SGST breakdown from the charged GST', function () {
  var order = orderFrom([
    { id: 1, sku: 'RICE-1', name: 'Rice', hsn: '1006', price: 100, qty: 2 }
  ], 'WELCOME');

  var figures = invoice.computeInvoiceFigures(order);
  var html = invoice.render(order);

  assert.equal(figures.cgst, 4.75);
  assert.equal(figures.sgst, 4.75);
  assert.match(html, /<td>CGST<\/td><td class="r">[^<]*4\.75/);
  assert.match(html, /<td>SGST<\/td><td class="r">[^<]*4\.75/);
  assert.doesNotMatch(html, /Invoice computed total/);
  assert.doesNotMatch(html, /differs from Order Ledger recorded total/);
});
