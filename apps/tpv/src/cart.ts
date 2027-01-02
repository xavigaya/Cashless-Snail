/** Cistella de la venda: unitats per producte. */
export type Cart = Record<string, number>;

/** Treu una unitat d'un producte i deixa la resta igual. */
export function removeOne(cart: Cart, id: string): Cart {
  const { [id]: quantity = 0, ...rest } = cart;
  return quantity > 1 ? { ...cart, [id]: quantity - 1 } : rest;
}

/** Línies de la venda, sempre en el mateix ordre: la mateixa cistella ha de donar la mateixa petició. */
export function cartLines(cart: Cart): { productId: string; quantity: number }[] {
  return Object.entries(cart)
    .filter(([, quantity]) => quantity > 0)
    .map(([productId, quantity]) => ({ productId, quantity }))
    .sort((a, b) => (a.productId < b.productId ? -1 : 1));
}
