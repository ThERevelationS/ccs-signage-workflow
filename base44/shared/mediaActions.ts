// Every media action the browser can ask for, by name.
import {
  addChecklist, attachToItem, detachFromItem, finishChecklist, listChecklists, openChecklist, removeChecklist, reopenChecklist, restoreChecklist, saveAnswer,
} from './checklists.ts';
import {
  addStarters, copyTemplate, deleteTemplate, listTemplates, listTemplateVersions, openTemplate, openTemplateVersion, saveTemplate, setTemplateStatus,
} from './checklistTemplates.ts';
import { approveGallery, deleteGallery, hideGallery, listGalleries, openGallery, saveGallery } from './customerGalleries.ts';
import { MediaContext } from './mediaContext.ts';
import { deleteView, listViews, nearbyJobs, saveView } from './mediaFind.ts';
import { storageHealth } from './mediaHealth.ts';
import { jobTimeline } from './mediaTimeline.ts';
import { listVersions, openAnnotation, openEditedParts, saveAnnotation } from './mediaAnnotations.ts';
import { deleteMedia, moveMedia, restoreMedia, tagMedia, updateMedia } from './mediaEdits.ts';
import { mediaError } from './mediaModel.ts';
import { bootstrap, getLinks, getMedia, getTiles, jobSummary, listMedia, listMediaIds, listPeople } from './mediaReads.ts';
import { getSettings, previewRoute, renameTag, saveSettings, saveTagLibrary, testProvider } from './mediaSettings.ts';
import { beginReportFile, deleteReport, deleteReportFile, finishReportFile, listReports, openReport, openReportFile, reportParts, saveReport } from './photoReports.ts';
import { attachPhotos, detachPhotos, jobTasks, openTask, overrideTaskNeeds, photoTasks, punchList, saveTaskAnswers, saveTaskNeeds, taskMarks } from './mediaTasks.ts';
import { listTransfers, retryTransfers } from './mediaTransfers.ts';
import { beginUploads, cancelUploads, completeUploads } from './mediaUploads.ts';

const ACTIONS: Record<string, (ctx: MediaContext, body: any) => Promise<any>> = {
  bootstrap,
  list: listMedia,
  ids: listMediaIds,
  people: listPeople,
  get: getMedia,
  links: getLinks,
  tiles: getTiles,
  job_summary: jobSummary,
  begin_uploads: beginUploads,
  complete_uploads: completeUploads,
  cancel_uploads: cancelUploads,
  update: updateMedia,
  tag: tagMedia,
  move: moveMedia,
  delete: deleteMedia,
  restore: restoreMedia,
  annotation_open: openAnnotation,
  annotation_targets: openEditedParts,
  annotation_save: saveAnnotation,
  annotation_versions: listVersions,
  task_open: openTask,
  task_marks: taskMarks,
  job_tasks: jobTasks,
  photo_tasks: photoTasks,
  punch_list: punchList,
  task_attach: attachPhotos,
  task_detach: detachPhotos,
  task_needs: saveTaskNeeds,
  task_answers: saveTaskAnswers,
  task_override: overrideTaskNeeds,
  checklists: listChecklists,
  checklist_open: openChecklist,
  checklist_add: addChecklist,
  checklist_answer: saveAnswer,
  checklist_attach: attachToItem,
  checklist_detach: detachFromItem,
  checklist_finish: finishChecklist,
  checklist_reopen: reopenChecklist,
  checklist_remove: removeChecklist,
  checklist_restore: restoreChecklist,
  templates: listTemplates,
  template_open: openTemplate,
  template_save: saveTemplate,
  template_status: setTemplateStatus,
  template_delete: deleteTemplate,
  template_versions: listTemplateVersions,
  template_version: openTemplateVersion,
  template_copy: copyTemplate,
  template_starters: addStarters,
  timeline: jobTimeline,
  nearby_jobs: nearbyJobs,
  views: listViews,
  view_save: saveView,
  view_delete: deleteView,
  galleries: listGalleries,
  gallery_open: openGallery,
  gallery_save: saveGallery,
  gallery_approve: approveGallery,
  gallery_hide: hideGallery,
  gallery_delete: deleteGallery,
  reports: listReports,
  report_open: openReport,
  report_parts: reportParts,
  report_save: saveReport,
  report_delete: deleteReport,
  report_file_begin: beginReportFile,
  report_file_finish: finishReportFile,
  report_file_open: openReportFile,
  report_file_delete: deleteReportFile,
  storage_health: storageHealth,
  settings_get: getSettings,
  settings_save: saveSettings,
  settings_test: (ctx, body) => testProvider(ctx, String(body?.provider || '')),
  route_preview: previewRoute,
  tags_save: saveTagLibrary,
  tag_rename: renameTag,
  transfers: listTransfers,
  transfers_retry: retryTransfers,
};

export async function runMediaAction(ctx: MediaContext, body: any) {
  const action = ACTIONS[String(body?.action || '')];
  if (!action) throw mediaError('That photo action is not available.');
  return action(ctx, body);
}