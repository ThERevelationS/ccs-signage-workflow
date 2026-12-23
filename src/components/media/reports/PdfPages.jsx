import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Document, Page, pdfjs } from "react-pdf";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const Opening = () => <Loader2 className="mx-auto my-16 h-7 w-7 animate-spin text-muted-foreground" aria-label="Opening the PDF" />;

// Only drawn while it is near the screen, so a long report opens quickly and
// doesn't fill a phone's memory.
function LazyPage({ number, count, width, shape }) {
  const box = useRef(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { root: box.current.closest("[data-scroller]"), rootMargin: "700px 0px" });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  return (
    <li ref={box} aria-label={`Page ${number} of ${count}`} style={{ width, height: width * shape }} className="overflow-hidden bg-white shadow-md ring-1 ring-black/10">
      {near && <Page pageNumber={number} width={width} renderTextLayer={false} renderAnnotationLayer={false} loading="" />}
    </li>
  );
}

export default function PdfPages({ blob }) {
  const box = useRef(null);
  const [width, setWidth] = useState(0);
  const [pages, setPages] = useState(null);
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([entry]) => setWidth(Math.min(820, Math.floor(entry.contentRect.width))));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const opened = async (pdf) => {
    const { width: wide, height: high } = (await pdf.getPage(1)).getViewport({ scale: 1 });
    setPages({ count: pdf.numPages, shape: high / wide });
  };
  return (
    <div ref={box}>
      <Document file={blob} onLoadSuccess={opened} loading={<Opening />} error={<p role="alert" className="p-6 text-center text-sm">This PDF can&apos;t be shown here. Download it to open it.</p>}>
        {pages && width > 0 && <ol className="flex flex-col items-center gap-4">{Array.from({ length: pages.count }, (_, place) => <LazyPage key={place} number={place + 1} count={pages.count} width={width} shape={pages.shape} />)}</ol>}
      </Document>
    </div>
  );
}