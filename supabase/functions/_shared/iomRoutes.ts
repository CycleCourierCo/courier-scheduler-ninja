/**
 * Isle of Man categorisation: which Shopify product an order came from, which
 * way it crosses, and the tags staff see. No imports, so the Shopify webhook,
 * the orders API, the portal and Vitest all share exactly one rule.
 */

export type IomRoute = 'iom_ew' | 'iom_ni';
export type IomDirection = 'outbound' | 'inbound';

export const IOM_PRODUCTS: { route: IomRoute; productId: string; handle: string; label: string }[] = [
  { route: 'iom_ew', productId: '15450101907842', handle: 'collection-and-delivery-isle-of-man', label: 'IoM ↔ E&W' },
  { route: 'iom_ni', productId: '15450101973378', handle: 'collection-and-delivery-isle-of-man-northern-ireland', label: 'IoM ↔ NI' },
];

export const IOM_MISMATCH_WARNING = 'IoM postcode on non-IoM product';

const squash = (v: unknown) => String(v ?? '').replace(/\s+/g, '');

/** Isle of Man postcodes start with "IM" followed by a digit (IM1 1AA). */
export const isIomPostcode = (postcode?: unknown): boolean => /^im\d/i.test(squash(postcode));

export const isIomRoute = (v: unknown): v is IomRoute => v === 'iom_ew' || v === 'iom_ni';

/** Product ID first, then handle, then the product title as a last resort. */
export function iomRouteForLineItem(item: any): IomRoute | null {
  if (!item) return null;
  const id = String(item.product_id ?? item.productId ?? '').replace(/^gid:\/\/shopify\/Product\//i, '').trim();
  const byId = id ? IOM_PRODUCTS.find((p) => p.productId === id) : undefined;
  if (byId) return byId.route;
  const handle = String(item.handle ?? item.product_handle ?? item.productHandle ?? '').trim().toLowerCase();
  const byHandle = handle ? IOM_PRODUCTS.find((p) => p.handle === handle) : undefined;
  if (byHandle) return byHandle.route;
  const title = String(item.title ?? item.name ?? '').toLowerCase();
  if (!title.includes('isle of man')) return null;
  if (title.includes('northern ireland')) return 'iom_ni';
  if (title.includes('england')) return 'iom_ew';
  return null;
}

export function iomRouteForLineItems(items: any[] | null | undefined): IomRoute | null {
  for (const item of items || []) {
    const route = iomRouteForLineItem(item);
    if (route) return route;
  }
  return null;
}

/** Delivered on the island = outbound; collected on the island = inbound. */
export function iomDirection(collectionPostcode?: unknown, deliveryPostcode?: unknown): IomDirection | null {
  if (isIomPostcode(deliveryPostcode)) return 'outbound';
  if (isIomPostcode(collectionPostcode)) return 'inbound';
  return null;
}

export function categoriseIom(input: { route?: IomRoute | null; collectionPostcode?: unknown; deliveryPostcode?: unknown }) {
  const route = isIomRoute(input.route) ? input.route : null;
  const direction = iomDirection(input.collectionPostcode, input.deliveryPostcode);
  const is_isle_of_man = !!route || direction !== null;
  return {
    is_isle_of_man,
    iom_route: route,
    iom_direction: direction,
    /** An IM postcode booked through some other product: staff should check the price. */
    postcode_on_other_product: is_isle_of_man && !route,
  };
}

const postcodeOf = (party: any) => party?.address?.zipCode ?? party?.address?.postcode ?? party?.address?.zip;

/** Tags for an order row (database or app shape). Empty when the order has nothing to do with the island. */
export function iomTags(order: any): { labels: string[]; warning: string | null } {
  if (!order) return { labels: [], warning: null };
  const stored = order.is_isle_of_man ?? order.isIsleOfMan;
  const route = order.iom_route ?? order.iomRoute ?? null;
  const fromPostcodes = iomDirection(postcodeOf(order.sender), postcodeOf(order.receiver));
  const isIom = stored === true || isIomRoute(route) || fromPostcodes !== null
    || (order.ferry_region ?? order.ferryRegion) === 'isle_of_man';
  if (!isIom) return { labels: [], warning: null };
  const direction = order.iom_direction ?? order.iomDirection ?? fromPostcodes;
  const labels = ['Isle of Man'];
  if (route === 'iom_ni') labels.push('Northern Ireland');
  const product = IOM_PRODUCTS.find((p) => p.route === route);
  if (product) labels.push(product.label);
  if (direction === 'outbound') labels.push('Outbound');
  if (direction === 'inbound') labels.push('Inbound');
  return { labels, warning: isIomRoute(route) ? null : IOM_MISMATCH_WARNING };
}
