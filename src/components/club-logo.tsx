"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";

type Props = {
  src: string;
  alt: string;
  size: number;
  fallback?: ReactNode;
};

export function ClubLogo(props: Props) {
  // The revisioned URL is also the identity of the image's failure state.
  return <LogoImage key={props.src} {...props} />;
}

function LogoImage({ src, alt, size, fallback }: Props) {
  const [failed, setFailed] = useState(false);
  if (failed && fallback) return fallback;
  if (failed) {
    return (
      <span
        className="logo-fallback"
        style={{ width: size, height: size }}
        role={alt ? "img" : undefined}
        aria-label={alt ? "Club logo unavailable" : undefined}
        aria-hidden={!alt}
      >
        —
      </span>
    );
  }
  return (
    <Image
      src={src}
      alt={alt}
      width={size}
      height={size}
      unoptimized
      className="logo"
      onError={() => setFailed(true)}
    />
  );
}
