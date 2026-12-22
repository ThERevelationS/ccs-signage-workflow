import { useCallback, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

// Filters and the open photo live in the page address, so refresh, Back and
// copied links all work. A gallery sharing the screen with another page keeps
// its own instead, because the address belongs to that page.
export function useGalleryAddress(local) {
  const navigate = useNavigate();
  const [routed, setRouted] = useSearchParams();
  const [own, setOwn] = useState(() => new URLSearchParams());
  const params = local ? own : routed;
  const openedHere = useRef(false);

  const update = useCallback((edit, push = false) => {
    const change = (current) => {
      const next = new URLSearchParams(current);
      return edit(next) || next;
    };
    if (local) setOwn(change);
    else setRouted(change, { replace: !push });
  }, [local, setRouted]);

  const photoId = params.get("photo") || "";
  const openPhoto = useCallback((id) => {
    // Opening adds a step to go Back from; moving between photos doesn't.
    if (!photoId) openedHere.current = !local;
    update((next) => { next.set("photo", id); }, !photoId);
  }, [local, photoId, update]);
  const closePhoto = useCallback(() => {
    if (openedHere.current) navigate(-1);
    else update((next) => { next.delete("photo"); });
    openedHere.current = false;
  }, [navigate, update]);

  return { params, update, photoId, openPhoto, closePhoto };
}