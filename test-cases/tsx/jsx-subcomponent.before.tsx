export function OrderList({ orders }: { orders: Order[] }) {
  return (
    <ul className="divide-y">
      {orders.map((o) => (
        <li key={o.id} className="flex items-center justify-between py-2">
          <span className="font-medium">{o.customer}</span>
          <span className="text-sm text-gray-500">{formatMoney(o.total)}</span>
        </li>
      ))}
    </ul>
  );
}
