import { useCallback, useEffect, useMemo, useState } from "react";
import { duplicateObjects, removeObjects, replaceObjects, restack, unitOf } from "./markup/document";
import { moveObject } from "./markup/geometry";
import { COLORS, fitText, keepStyle, loadStyle, restyle, styleOf } from "./markup/styles";

// Everything that can happen to the marks: which are selected, how they look,
// and each edit as one undoable step.
export function useMarkupActions(doc, commit) {
  const [tool, setTool] = useState("select");
  const [style, setStyle] = useState(loadStyle);
  const [picked, setPicked] = useState([]);
  const [scaleLine, setScaleLine] = useState(null);
  const [focus, setFocus] = useState({ id: "", at: 0 });
  useEffect(() => keepStyle(style), [style]);

  // Undo can take a selected mark away, so only marks that exist count.
  const chosen = useMemo(() => doc.objects.filter((object) => picked.includes(object.id)), [doc.objects, picked]);
  const selected = useMemo(() => chosen.map((object) => object.id), [chosen]);
  const only = chosen.length === 1 ? chosen[0] : null;
  const changeStyle = (patch) => setStyle((current) => ({ ...current, ...patch }));

  const pickTool = useCallback((next) => {
    setTool(next);
    setScaleLine(null);
    if (next !== "select") setPicked([]);
  }, []);

  const applyStyle = (patch, key = "") => {
    changeStyle(patch);
    if (!selected.length) return;
    commit((current) => replaceObjects(current, current.objects.filter(({ id }) => selected.includes(id)).map((object) => restyle(object, patch, current))), key && `${key}:${selected.join()}`);
  };

  const edit = (change, key) => commit((current) => {
    const object = current.objects.find(({ id }) => id === only.id);
    const next = { ...object, ...change };
    return replaceObjects(current, [object.type === "text" ? fitText(next) : next]);
  }, `${key}:${only.id}`);

  const remove = () => {
    commit((current) => removeObjects(current, selected));
    setPicked([]);
  };
  const duplicate = () => {
    const copies = duplicateObjects(doc, selected);
    commit(copies.doc);
    setPicked(copies.ids);
  };
  const nudge = (x, y) => {
    const step = unitOf(doc) * 2;
    commit((current) => replaceObjects(current, current.objects.filter(({ id }) => selected.includes(id)).map((object) => moveObject(object, x * step, y * step))), `nudge:${selected.join()}`);
  };
  const add = (object) => {
    commit((current) => ({ ...current, objects: [...current.objects, object] }));
    pickTool("select");
    setPicked([object.id]);
  };

  // What to do once a drag or tap on the photo is over.
  const finish = ({ doc: next, selected: now, created, scale }) => {
    const text = created?.type === "text";
    commit(text ? replaceObjects(next, [fitText({ ...created, text: "Text" })]) : next);
    if (now) setPicked(now);
    if (scale) setScaleLine(scale);
    if (!created) return;
    if (created.type !== "redact" && !COLORS.includes(created.color)) changeStyle({ recent: [created.color, ...style.recent.filter((color) => color !== created.color)].slice(0, 3) });
    if (text) setTool("select");
    if (text || created.type === "dimension") setFocus({ id: created.id, at: Date.now() });
  };

  return {
    tool, pickTool, style, shownStyle: chosen.length ? { ...style, ...styleOf(chosen[0], doc) } : style, applyStyle,
    chosen, selected, only, select: setPicked, focus, setFocus, scaleLine, setScaleLine,
    edit, remove, duplicate, nudge, add, finish, reorder: (direction) => commit((current) => restack(current, selected, direction)),
  };
}