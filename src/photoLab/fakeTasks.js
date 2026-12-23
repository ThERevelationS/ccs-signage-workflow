// TEMPORARY test aid, removed once the photo screens are checked.
// Answers task requests in the server's shape. The real rules are tested apart.
const OFFICE = "office";
const keyOf = (row) => `${row.work_order_id}:${row.task_id}`;

export function makeTasks({ db, open, describe, refusal, user }) {
  let named = 0;
  const jobOf = (id) => db.WorkOrder.rows.find((row) => row.id === id);
  const view = (task, job) => ({
    work_order_id: job?.id || OFFICE, task_id: String(task.id || ""), text: task.text, timestamp: task.timestamp || "", completed: task.completed === true,
    assigned_to: [task.assigned_to, task.additional_assignees].flat().filter(Boolean), due_date: task.due_date || "", stage: task.stage || "", open_steps: 0,
    blocked: (task.depends_on || []).some((id) => job.notes.some((one) => one.id === id && !one.completed)),
  });
  const look = (ref, name) => {
    if (ref.work_order_id === OFFICE) return { task: view(db.GeneralTask.rows.find((row) => row.id === ref.task_id)), job: null };
    const job = jobOf(ref.work_order_id);
    const raw = job.notes.find((one) => (ref.task_id ? one.id === ref.task_id : one.text === ref.text && one.timestamp === ref.timestamp));
    if (!raw) throw refusal("That task is no longer on this job.", 404);
    if (name) raw.id ||= `task_named_${named += 1}`;
    return { task: view(raw, job), job };
  };
  const linksOf = (key) => db.MediaTaskLink.rows.filter((row) => keyOf(row) === key && db.MediaAsset.rows.some((one) => one.id === row.media_id && one.status === "ready"));
  const needOf = (key) => db.TaskRequirement.rows.find((row) => keyOf(row) === key);
  const linesOf = (key) => {
    const { rules = {}, answers = {} } = needOf(key) || {};
    const photos = linksOf(key).filter((row) => row.role !== "reference").map((row) => ({ ...db.MediaAsset.rows.find((one) => one.id === row.media_id), role: row.role }));
    const done = photos.filter((one) => one.role === "done").length;
    const before = photos.length - done;
    const line = (on, name, label, have, want = 1) => (on ? [{ key: name, label, have: Math.min(have, want), want, met: have >= want }] : []);
    return [
      ...line(rules.before, "before", "A photo from before the work", before),
      ...line(rules.photos, "photos", rules.photos === 1 ? "A photo of the finished work" : `${rules.photos} photos of the finished work`, done, rules.photos),
      ...line(rules.marked_up, "marked_up", "A photo with markup", photos.filter((one) => one.annotated).length),
      ...line(rules.note, "note", "A written explanation", answers.note ? 1 : 0),
      ...line(rules.number, "number", `${rules.number?.label} (${rules.number?.unit})`, Number.isFinite(answers.number) ? 1 : 0),
    ];
  };
  const state = ({ task, job }) => {
    const need = needOf(keyOf(task));
    const lines = linesOf(keyOf(task));
    return {
      task, job: job && describe(job), rules: need?.rules || null, answers: need?.answers || {}, lines, met: lines.every((line) => line.met),
      override: need?.overridden ? need.override : null, can: { override: true, change_needs: true },
      photos: linksOf(keyOf(task)).map((row) => ({ ...open(db.MediaAsset.rows.find((one) => one.id === row.media_id)), role: row.role, pin: row.pin || null })),
    };
  };
  const setNeed = (values) => async ({ task: ref, ...body }) => {
    const found = look(ref, true);
    const need = needOf(keyOf(found.task)) || await db.TaskRequirement.create({ work_order_id: found.task.work_order_id, task_id: found.task.task_id }).then(() => needOf(keyOf(found.task)));
    Object.assign(need, values(body));
    return state(found);
  };
  const attach = async ({ task: ref, ids, role, pin }) => {
    const { task } = look(ref, true);
    for (const media_id of ids) {
      const known = db.MediaTaskLink.rows.find((row) => row.media_id === media_id && keyOf(row) === keyOf(task));
      if (known) Object.assign(known, role && { role }, pin !== undefined && { pin });
      else await db.MediaTaskLink.create({ media_id, work_order_id: task.work_order_id, task_id: task.task_id, role: role || "reference", pin });
    }
    return { task };
  };
  const marksFor = (tasks) => Object.fromEntries(tasks.map((task) => {
    const links = linksOf(keyOf(task));
    return [keyOf(task), { photos: links.length, lines: linesOf(keyOf(task)), overridden: needOf(keyOf(task))?.overridden === true, before: links.find((row) => row.role !== "done")?.media_id || "", done: links.findLast((row) => row.role === "done")?.media_id || "" }];
  }).filter(([, mark]) => mark.photos || mark.lines.length));
  const everything = (id) => [
    ...db.WorkOrder.rows.filter((job) => !id || job.id === id).flatMap((job) => job.notes.map((task) => ({ ...view(task, job), job: describe(job) }))),
    ...(id ? [] : db.GeneralTask.rows.map((task) => ({ ...view(task), job: null }))),
  ];

  return {
    attach,
    check: (type, record, patch) => {
      const finished = type === "GeneralTask" ? (patch.completed ? [{ ...view(record), text: record.text }] : [])
        : (patch.notes || []).filter((task) => task.completed && !record.notes.find((one) => one.id === task.id)?.completed).map((task) => view(task, record));
      const short = finished.find((task) => !needOf(keyOf(task))?.overridden && linesOf(keyOf(task)).some((line) => !line.met));
      if (!short) return;
      const missing = linesOf(keyOf(short)).filter((line) => !line.met).map((line) => line.label[0].toLowerCase() + line.label.slice(1)).join(" and ");
      throw refusal(`"${short.text}" still needs ${missing}.`, 422, "evidence");
    },
    answers: {
      task_open: ({ task }) => state(look(task)),
      job_tasks: ({ work_order_id }) => ({ tasks: jobOf(work_order_id).notes.map((task) => view(task, jobOf(work_order_id))) }),
      photo_tasks: ({ media_id }) => {
        const asset = db.MediaAsset.rows.find((one) => one.id === media_id);
        const drawn = asset.annotated && db.MediaAnnotation.rows.find((row) => row.media_id === media_id && row.version === asset.annotation_version)?.document;
        const { rotation, flipped, crop, width, height } = drawn || {};
        return { tasks: db.MediaTaskLink.rows.filter((row) => row.media_id === media_id).map((row) => ({ ...look(row).task, role: row.role, pin: row.pin || null })), frame: drawn ? { rotation, flipped, crop, width, height } : null };
      },
      task_marks: () => ({ marks: marksFor(everything()), covers: {} }),
      punch_list: ({ work_order_id }) => {
        const marks = marksFor(everything(work_order_id));
        return { tasks: everything(work_order_id).filter((task) => marks[keyOf(task)]).map((task) => ({ ...task, mark: marks[keyOf(task)] })), covers: Object.fromEntries(db.MediaAsset.rows.map((asset) => [asset.id, open(asset)])), more: false };
      },
      task_attach: attach,
      task_detach: async ({ task, ids }) => { await db.MediaTaskLink.deleteMany({ work_order_id: task.work_order_id, task_id: task.task_id, media_id: { $in: ids } }); return {}; },
      task_needs: setNeed(({ rules }) => ({ rules: { ...rules, number: rules.number?.label ? rules.number : null } })),
      task_answers: setNeed(({ note, number }) => ({ answers: { note, number: number === "" ? null : Number(number) } })),
      task_override: setNeed(({ reason }) => ({ overridden: true, override: { reason, by_name: user.full_name } })),
    },
  };
}