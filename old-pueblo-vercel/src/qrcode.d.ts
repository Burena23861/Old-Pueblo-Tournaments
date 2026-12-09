declare module "qrcode" {
  export function toDataURL(
    text: string,
    options?: {
      margin?: number;
      width?: number;
      color?: { dark?: string; light?: string };
    },
  ): Promise<string>;
  const qrcode: { toDataURL: typeof toDataURL };
  export default qrcode;
}
