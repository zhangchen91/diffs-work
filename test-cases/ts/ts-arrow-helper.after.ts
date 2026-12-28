const computeTotal = (order) => {
  const subtotal = order.items.reduce((s, i) => s + i.price * i.qty, 0);
  const tax = subtotal * 0.2;
  return subtotal + tax;
};

function process(order) {
  const total = computeTotal(order);
  console.log('total', total);
  return total;
}
