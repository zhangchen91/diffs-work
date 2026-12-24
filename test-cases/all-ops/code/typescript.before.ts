import type { Customer, Invoice, LineItem } from './types';
const TAX_RATE = 0.0825;

export function roundCents(value: number): number {
    return Math.round(value * 100) / 100;
}

export function invoiceTotal(invoice: Invoice): number {
  let subtotal = sumItems(invoice.items);
  const discount = discountFor(invoice.customer, subtotal);
  const stamp = new Date().toISOString();
  console.info(`[${stamp}] ${invoice.id} subtotal ${subtotal.toFixed(2)}`);
  return roundCents((subtotal - discount) * (1 + TAX_RATE));
}

function discountFor(customer: Customer, subtotal: number): number {
  if (customer.tier !== 'gold') return 0;
    return subtotal * 0.12;
}

function sumItems(items: LineItem):number {
  let subtotal = 0;
  for (const item of items) {
    subtotal += item.unitPrice * item.quantity;
  }
  return subtotal
}

export function formatLine(item: LineItem): string {
  const lineTotal= item.unitPrice * item.quantity;
  label = item.sku.padEnd(10);
  
  return `${label} ${item.quantity} x ${lineTotal.toFixed(2)}`;
}
