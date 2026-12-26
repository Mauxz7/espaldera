import { useEffect, useState } from "react";

// Sigue una media query (por ejemplo, para mostrar los cuadros compactos solo en el celular).
export function useMedia(query) {
  const [match, setMatch] = useState(() => typeof window !== "undefined" && Boolean(window.matchMedia) && window.matchMedia(query).matches);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(query);
    const onChange = () => setMatch(mq.matches);
    onChange();
    // addListener: Firefox y Safari antiguos no tienen addEventListener en MediaQueryList.
    if (mq.addEventListener) mq.addEventListener("change", onChange); else mq.addListener(onChange);
    return () => { if (mq.removeEventListener) mq.removeEventListener("change", onChange); else mq.removeListener(onChange); };
  }, [query]);
  return match;
}
