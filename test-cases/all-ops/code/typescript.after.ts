import type { Customer, Invoice, LineItem } from './types';
const TAX_RATE = 0.08;

export function invoiceTotal(invoice: Invoice): number {
  let subtotal = 0;
  for (const item of invoice.items) {
    subtotal += item.unitPrice * item.quantity;
  }
  const discount = discountFor(invoice.customer, subtotal);
  auditSubtotal(invoice, subtotal);

  return roundCents((subtotal - discount) * (1 + TAX_RATE));
}

function discountFor(customer: Customer, subtotal: number): number {
  if (customer.tier !== 'gold') return 0;
    return subtotal * 0.1;
}

function auditSubtotal(invoice: Invoice, subtotal: number): void {
  const stamp = new Date().toISOString();
  console.info(`[${stamp}] ${invoice.id} subtotal ${subtotal.toFixed(2)}`);
}

export function formatLine(item: LineItem): string {
  const amt= item.unitPrice * item.quantity;
  label = item.sku.padEnd(10);
  
  return `${label} ${item.quantity} x ${amt.toFixed(2)}`;
}

export function roundCents(value: number): number {
    return Math.round(value * 100) / 100;
}
