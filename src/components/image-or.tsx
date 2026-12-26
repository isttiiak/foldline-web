"use client";

import Image, { type ImageProps } from "next/image";
import { useEffect, useRef, useState } from "react";

/**
 * A picture from somewhere else, or `fallback` when it cannot be loaded: a dead link
 * never shows as a broken image.
 */
export function ImageOr({
  fallback,
  ...props
}: Omit<ImageProps, "alt" | "src"> & {
  src: string;
  fallback: React.ReactNode;
}) {
  // A new address gets a new chance.
  return <Attempt key={props.src} fallback={fallback} {...props} />;
}

function Attempt({
  fallback,
  ...props
}: Omit<ImageProps, "alt"> & { fallback: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);

  // It may have failed before the page was ready to hear about it.
  useEffect(() => {
    const image = ref.current;
    if (image?.complete && image.naturalWidth === 0) setFailed(true);
  }, []);

  if (failed) return fallback;
  return (
    <Image
      {...props}
      ref={ref}
      alt=""
      unoptimized
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
