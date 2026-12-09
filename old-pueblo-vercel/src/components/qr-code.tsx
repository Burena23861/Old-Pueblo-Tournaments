import { useEffect, useState } from "react";

export function QrCode({ value }: { value: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void import("qrcode")
      .then((mod) =>
        mod.toDataURL(value, {
          margin: 1,
          width: 360,
          color: { dark: "#10110f", light: "#ece8e1" },
        }),
      )
      .then((url) => {
        if (live) setSrc(url);
      })
      .catch(() => {
        if (live) setSrc(null);
      });
    return () => {
      live = false;
    };
  }, [value]);
  if (!src) return <div className="size-40 rounded-2xl bg-raised" aria-hidden />;
  return (
    <img
      src={src}
      alt="QR code"
      className="size-40 rounded-2xl outline outline-1 -outline-offset-1 outline-white/10"
    />
  );
}
