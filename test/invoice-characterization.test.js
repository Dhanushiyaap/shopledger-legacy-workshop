'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');
const reports = require('../lib/reports');

test('invoice figures match the billed order totals for an HSN-priced coupon order', function () {
  const items = [{ id: 10, name: 'Rice', sku: 'RICE-10', hsn: '1006', price: 1000, qty: 1 }];
  const billed = pricing.computeTotals(items, 'SAVE10');
  const invoiced = invoice.computeInvoiceFigures({ items: items, coupon: 'SAVE10' });

  assert.deepEqual({
    subtotal: invoiced.subtotal,
    discount: invoiced.discount,
    tax: invoiced.tax,
    cgst: invoiced.cgst,
    sgst: invoiced.sgst,
    total: invoiced.total,
    gstPercent: invoiced.rows[0].gstPercent,
    lineTax: invoiced.rows[0].lineTax
  }, {
    subtotal: billed.subtotal,
    discount: billed.discount,
    tax: billed.tax,
    cgst: billed.cgst,
    sgst: billed.sgst,
    total: billed.total,
    gstPercent: billed.lines[0].gstPercent,
    lineTax: billed.lines[0].tax
  });
});

test('CURRENT BEHAVIOUR: pricing uses the HSN slab and applies the discount before GST', function () {
  const items = [{ id: 1, name: 'Rice', hsn: '1006', price: 1000, qty: 1 }];
  const totals = pricing.computeTotals(items, 'SAVE10');

  assert.deepEqual({
    subtotal: totals.subtotal,
    discount: totals.discount,
    taxable: totals.taxable,
    tax: totals.tax,
    cgst: totals.cgst,
    sgst: totals.sgst,
    total: totals.total
  }, {
    subtotal: 1000,
    discount: 100,
    taxable: 900,
    tax: 45,
    cgst: 22.5,
    sgst: 22.5,
    total: 945
  });
  assert.equal(totals.lines[0].gstPercent, 5);
  assert.equal(totals.lines[0].tax, 45);
});

test('invoice uses the HSN slab when order lines do not store gstRate', function () {
  const items = [{ id: 1, name: 'Rice', sku: 'RICE-1', hsn: '1006', price: 100, qty: 2 }];
  const orderTotals = pricing.computeTotals(items, '');
  const invoiceTotals = invoice.computeInvoiceFigures({ items: items, coupon: '' });

  assert.equal(orderTotals.tax, 10);
  assert.equal(orderTotals.total, 210);
  assert.equal(invoiceTotals.rows[0].gstPercent, 5);
  assert.equal(invoiceTotals.tax, 10);
  assert.equal(invoiceTotals.cgst, 5);
  assert.equal(invoiceTotals.sgst, 5);
  assert.equal(invoiceTotals.total, 210);
});

test('invoice applies coupon discount before GST and matches the billed totals', function () {
  const items = [{ id: 2, name: 'Rice', sku: 'RICE-2', hsn: '1006', price: 1000, qty: 1 }];
  const orderTotals = pricing.computeTotals(items, 'SAVE10');
  const invoiceTotals = invoice.computeInvoiceFigures({ items: items, coupon: 'SAVE10' });

  assert.deepEqual({
    subtotal: orderTotals.subtotal,
    discount: orderTotals.discount,
    tax: orderTotals.tax,
    total: orderTotals.total
  }, { subtotal: 1000, discount: 100, tax: 45, total: 945 });
  assert.deepEqual({
    subtotal: invoiceTotals.subtotal,
    discount: invoiceTotals.discount,
    tax: invoiceTotals.tax,
    cgst: invoiceTotals.cgst,
    sgst: invoiceTotals.sgst,
    total: invoiceTotals.total
  }, { subtotal: 1000, discount: 100, tax: 45, cgst: 22.5, sgst: 22.5, total: 945 });
  assert.equal(invoiceTotals.rows[0].line, 1000);
  assert.equal(invoiceTotals.rows[0].lineTax, 45);
});

test('invoice enforces the coupon maximum discount used for the billed order', function () {
  const items = [{ id: 4, name: 'Rice', hsn: '1006', price: 5000, qty: 1 }];
  const orderTotals = pricing.computeTotals(items, 'SAVE10');
  const invoiceTotals = invoice.computeInvoiceFigures({ items: items, coupon: 'SAVE10' });

  assert.deepEqual({
    discount: orderTotals.discount,
    tax: orderTotals.tax,
    total: orderTotals.total
  }, { discount: 150, tax: 242.5, total: 5092.5 });
  assert.deepEqual({
    discount: invoiceTotals.discount,
    tax: invoiceTotals.tax,
    total: invoiceTotals.total
  }, { discount: 150, tax: 242.5, total: 5092.5 });
});

test('GST reconciliation matches the invoice to the order ledger', function () {
  const order = {
    id: 7001,
    date: '01/04/2022',
    customer: 'In-memory customer',
    coupon: 'SAVE10',
    status: 'completed',
    items: [{ id: 3, name: 'Rice', sku: 'RICE-3', hsn: '1006', price: 1000, qty: 1 }],
    subtotal: 1000,
    discount: 100,
    tax: 45,
    total: 945
  };

  const result = reports.getGstReconciliation({ orders: [order] });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.deepEqual({
    ledgerTax: result.rows[0].ledgerTax,
    invoiceTax: result.rows[0].invoiceTax,
    ledgerTotal: result.rows[0].ledgerTotal,
    invoiceTotal: result.rows[0].invoiceTotal,
    delta: result.rows[0].delta,
    matched: result.rows[0].matched
  }, { ledgerTax: 45, invoiceTax: 45, ledgerTotal: 945, invoiceTotal: 945, delta: 0, matched: true });
});

test('invoice does not apply a coupon that order pricing considers inactive', function () {
  const result = invoice.computeInvoiceFigures({
    items: [{ name: 'Staples', hsn: '1006', price: 1000, qty: 1 }],
    coupon: 'DIWALI20'
  });

  assert.equal(result.discount, 0);
  assert.equal(result.tax, 50);
  assert.equal(result.total, 1050);
});
