function OrderRow({ order }: { order: Order }) {
  return (
    <li className="flex items-center justify-between py-2">
      <span className="font-medium">{order.customer}</span>
      <span className="text-sm text-gray-500">{formatMoney(order.total)}</span>
    </li>
  );
}

export function OrderList({ orders }: { orders: Order[] }) {
  return (
    <ul className="divide-y">
      {orders.map((o) => (
        <OrderRow key={o.id} order={o} />
      ))}
    </ul>
  );
}
