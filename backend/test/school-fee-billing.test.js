import test from "node:test";
import assert from "node:assert/strict";
import { normalizeFeeLines, feeScheduleInput, invoicePaymentState, publicInvoice } from "../src/services/schoolFeeBilling.js";
import { schoolFeeConfigurationReady, publicSchoolFeeGateway } from "../src/services/schoolFeeGateway.js";

test("school fees use exact decimal line totals and reject duplicate, negative or empty lines", () => {
  const result=normalizeFeeLines([{label:"Tuition fixture",amount:"100.10"},{label:"Lab fixture",amount:"0.20"}]);
  assert.equal(result.amount.toFixed(2),"100.30");
  assert.deepEqual(result.lines,[{label:"Tuition fixture",amount:"100.10"},{label:"Lab fixture",amount:"0.20"}]);
  for(const lines of [[],[{label:"Tuition",amount:"0"}],[{label:"Tuition",amount:"-1"}],[{label:"Tuition",amount:"1.001"}],[{label:"Tuition",amount:"1"},{label:"tuition",amount:"2"}]]) assert.throws(()=>normalizeFeeLines(lines),error=>error.statusCode===422);
  assert.throws(()=>feeScheduleInput.parse({amount:"100"}));
});

test("only verified live tuition reduces the real invoice balance", () => {
  const invoice={amount:"500.25",payments:[]};
  assert.equal(invoicePaymentState(invoice),"UNPAID");
  invoice.payments=[{mode:"test",status:"VERIFIED"}];
  assert.equal(publicInvoice(invoice).balance,"500.25");
  assert.equal(invoicePaymentState(invoice),"DEMO_VERIFIED");
  invoice.payments.push({mode:"live",status:"PENDING"});
  assert.equal(publicInvoice(invoice).balance,"500.25");
  invoice.payments[1].status="VERIFIED";
  assert.equal(publicInvoice(invoice).balance,"0.00");
});

test("tuition config stays disabled until separate matching key, hash, mode and student return URL", () => {
  const test={enabled:true,mode:"test",secretKey:"FLWSECK_TEST-fixture",webhookHash:"fixture",returnUrl:"https://portal.uniquecollegekwali.com/fees"};
  assert.equal(schoolFeeConfigurationReady(test),true);
  for(const change of [{enabled:false},{secretKey:""},{mode:"live"},{webhookHash:""},{returnUrl:"https://apply.uniquecollegekwali.com/payments"},{returnUrl:"https://untrusted.invalid/fees"},{returnUrl:"https://portal.uniquecollegekwali.com/fees?next=bad"},{returnUrl:"https://portal.uniquecollegekwali.com/fees#bad"},{returnUrl:"http://portal.uniquecollegekwali.com/fees"}]) assert.equal(schoolFeeConfigurationReady({...test,...change}),false);
  assert.deepEqual(publicSchoolFeeGateway(test),{ready:true,mode:"test"});
});
