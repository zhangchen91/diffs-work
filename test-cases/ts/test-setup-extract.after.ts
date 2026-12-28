async function storeWithTwoItems() {
  const store = createStore({ reducer });
  await store.dispatch(addItem({ sku: 'A1', qty: 2, price: 10 }));
  await store.dispatch(addItem({ sku: 'B2', qty: 1, price: 5 }));
  return store;
}

describe('cart', () => {
  it('applies coupons', async () => {
    const store = await storeWithTwoItems();
    store.dispatch(applyCoupon('TENOFF'));
    expect(store.getState().cart.total).toBe(22.5);
  });
});
