/**
 * What the product is called and where to write to it. Both are set where the
 * app is deployed, so no name is written into the screens.
 */
export const productName = process.env.NEXT_PUBLIC_PRODUCT_NAME?.trim() || 'FresiCMT';

export const supportEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? 'support@example.org';

/** The address people open the product at, without the "https://". */
export const productHost = (process.env.NEXT_PUBLIC_WEB_URL ?? process.env.WEB_URL ?? '')
  .replace(/^https?:\/\//, '')
  .replace(/\/$/, '');
