function process(order) {
  const subtotal = order.items.reduce((s, i) => s + i.price * i.qty, 0);
  const tax = subtotal * 0.2;
  const total = subtotal + tax;
  console.log('total', total);
  return total;
}
