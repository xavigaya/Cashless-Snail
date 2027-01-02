/** Cistella de la venda: unitats per producte. */
export type Cart = Record<string, number>;

/** Treu una unitat d'un producte i deixa la resta igual. */
export function removeOne(cart: Cart, id: string): Cart {
  const { [id]: quantity = 0, ...rest } = cart;
  return quantity > 1 ? { ...cart, [id]: quantity - 1 } : rest;
}
