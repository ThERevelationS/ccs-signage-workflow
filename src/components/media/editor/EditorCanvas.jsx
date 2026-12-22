import { useLayoutEffect, useRef } from "react";
import { drawDocument } from "./markup/draw";

const CURSORS = { select: "default", text: "text", crop: "crosshair" };

export default function EditorCanvas({ viewport, pointers, doc, picture, logo, box, tool, onDoubleClick, children }) {
  const { frame, screen, view } = viewport;
  const canvas = useRef(null);

  useLayoutEffect(() => {
    if (!screen || !view) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
    const element = canvas.current;
    const width = Math.round(screen.width * ratio);
    const height = Math.round(screen.height * ratio);
    if (element.width !== width || element.height !== height) Object.assign(element, { width, height });
    const context = element.getContext("2d");
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, width, height);
    context.save();
    context.setTransform(view.scale * ratio, 0, 0, view.scale * ratio, view.x * ratio, view.y * ratio);
    context.beginPath();
    context.rect(box.x, box.y, box.w, box.h);
    context.clip();
    context.imageSmoothingQuality = "high";
    drawDocument(context, doc, picture, logo);
    context.restore();
  }, [screen, view, box, doc, picture, logo]);

  return (
    <div ref={frame} {...pointers} onDoubleClick={onDoubleClick} onContextMenu={(event) => event.preventDefault()} className="absolute inset-0 touch-none overflow-hidden" style={{ cursor: CURSORS[tool] || "crosshair" }}>
      <canvas ref={canvas} role="img" aria-label={`Photo with ${doc.objects.length} marks`} className="absolute inset-0 h-full w-full" />
      {children}
    </div>
  );
}