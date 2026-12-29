import { useEffect, useState } from "react";
import "../styles/publication-media.css";

export default function FallbackImage({ src, fallback, unavailableLabel, alt, ...props }) {
  const incoming = src || fallback;
  const [display, setDisplay] = useState({ source: incoming, currentSrc: incoming });
  const currentSrc = display.source === incoming ? display.currentSrc : incoming;

  useEffect(() => {
    setDisplay({ source: incoming, currentSrc: incoming });
  }, [incoming, fallback]);

  if (!currentSrc) return unavailableLabel ? (
    <span className={["publication-media-unavailable", props.className].filter(Boolean).join(" ")} role="img" aria-label={`${alt}: ${unavailableLabel}`}>{unavailableLabel}</span>
  ) : null;

  return (
    <img
      src={currentSrc}
      alt={alt}
      onError={() => {
        if (fallback && currentSrc !== fallback) {
          setDisplay({ source: incoming, currentSrc: fallback });
        } else if (unavailableLabel) {
          setDisplay({ source: incoming, currentSrc: null });
        }
      }}
      {...props}
    />
  );
}
