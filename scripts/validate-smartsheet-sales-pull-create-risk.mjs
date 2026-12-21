import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { salesRunRequiresReview } from '../base44/shared/smartsheetSalesSafety.mjs';
import {
  classifySalesPullCreateAttemptRisks,
  readSalesPullCreateAttemptRisks,
  classifySalesPullLinkedRowRisks,
  readSalesPullLinkedRowRisks,
  classifySalesPullDuplicateLinkedRowRisks,
  classifySalesPushRowOwnershipRisks,
  readSalesPushRowOwnershipRisks,
  verifySalesPushWriteOwnership,
} from '../base44/shared/smartsheetSalesPullCreateRisk.mjs';

let checks = 0;
function yes(value, label) { assert.ok(value, label); checks++; }
function equal(actual, expected, label) { assert.deepEqual(actual, expected, label); checks++; }
const sheetId = '8702703019812740';
const alternateSheet = '8702703019812741';
const reserved = {id:'wo-reserved',updated_date:'r1',in_pipeline:true,
  smartsheet_create_attempt:{status:'reserved',sheet_id:sheetId,attempt_id:'attempt-1',
    expected_snapshot:{'111':'Owner'}}};
const acknowledged = {id:'wo-known-row',updated_date:'r2',
  smartsheet_create_attempt:{status:'created_unlinked',sheet_id:sheetId,
    attempt_id:'attempt-2',row_id:'90555',expected_snapshot:{'111':'Owner'}}};
const linked = {id:'wo-linked',smartsheet_sheet_id:sheetId,smartsheet_row_id:'90888',
  smartsheet_create_attempt:{status:'linked',sheet_id:sheetId,row_id:'90888'}};
const crossSheet = {id:'wo-other',smartsheet_create_attempt:{status:'reserved',sheet_id:alternateSheet}};
const invalidLinked = {id:'wo-incomplete-link',smartsheet_sheet_id:sheetId,smartsheet_row_id:'90000',
  smartsheet_create_attempt:{status:'linked',sheet_id:sheetId,row_id:'90001'}};
const unknownSheet = {id:'wo-unknown-sheet',smartsheet_create_attempt:{status:'reserved',
  sheet_id:'broken-sheet-id'}};
const deleted = {id:'wo-softdeleted',deleted:true,
  smartsheet_create_attempt:{status:'reserved',sheet_id:sheetId}};
const unknownBelongsElsewhere = {id:'wo-uncertain-but-other',smartsheet_sheet_id:alternateSheet,
  smartsheet_create_attempt:{status:'reserved'}};

let result = classifySalesPullCreateAttemptRisks([
  reserved,acknowledged,linked,crossSheet,invalidLinked,
  unknownSheet,deleted,unknownBelongsElsewhere,{id:'older-unlinked-no-marker'},
],sheetId);
equal(result.count,5,
  'Reserved, known-row-unlinked, malformed, inconsistent, and soft-deleted attempts require review.');
equal(result.workorder_ids,['wo-reserved','wo-known-row','wo-incomplete-link',
  'wo-unknown-sheet','wo-softdeleted'], 'Review identifies WorkOrders without guessing customer names.');
equal(result.attempt_states,{reserved:3,created_unlinked:1,linked:1},
  'Review summarizes durable attempt states, including inconsistent linked evidence.');
equal(result.known_permanent_row_ids,['90555','90001'],
  'Existing permanent IDs appear only as review evidence, not as inferred matches.');
equal(classifySalesPullCreateAttemptRisks([crossSheet,linked],sheetId).count,0,
  'A different-sheet attempt and exact completed link do not block this sheet.');
equal(classifySalesPullCreateAttemptRisks([unknownBelongsElsewhere],sheetId).count,0,
  'Missing attempt sheet ID with a trustworthy different-sheet link stays outside scope.');
equal(classifySalesPullCreateAttemptRisks([{id:'no-row',
  smartsheet_create_attempt:{status:'unexpected',sheet_id:sheetId}}],sheetId).count,1,
  'Unknown attempt state is held for review instead of automatically trusted.');
equal(classifySalesPullCreateAttemptRisks([],sheetId).count,0,
  'Empty reviewed attempt set permits normal import.');
assert.throws(()=>classifySalesPullCreateAttemptRisks([],'not-numeric'),/sheet ID/);
checks++;

const calls=[];
const entity={async filter(query,sort,limit,skip){
  calls.push({query,sort,limit,skip});
  return [
    // Filler scaled past the shared pager's default page size (now 2000) so
    // the two-page choreography stays observable whatever the constant is.
    ...Array.from({length:2100},(_,i)=>({id:'linked-'+i,
      smartsheet_sheet_id:sheetId,smartsheet_row_id:String(70000+i),
      smartsheet_create_attempt:{status:'linked',sheet_id:sheetId,row_id:String(70000+i)}})),
    reserved,acknowledged,
    linked,crossSheet,invalidLinked,
  ].slice(skip,skip+limit);
}};
const paged=await readSalesPullCreateAttemptRisks(entity,sheetId);
equal(paged.count,3,'Paged durable marker scan spans the first page of WorkOrders and the next page.');
yes(calls.length===2 && calls[0].skip===0 && calls[1].skip===calls[0].limit && calls[1].limit===calls[0].limit,
  'Production review uses bounded pagination, not an incomplete first page.');
equal(calls[0].query,{smartsheet_create_attempt:{$exists:true}},
  'Creation evidence is discovered by its marker, not a top-level Smartsheet link or all-history list.');
equal(calls[0].sort,'id','Durable attempt review pages through a stable sort.');
await assert.rejects(readSalesPullCreateAttemptRisks({async filter(){throw new Error('Query unavailable');}},sheetId),
  /Query unavailable/);
checks++;
await assert.rejects(readSalesPullCreateAttemptRisks({async filter(){return {items:[reserved]};}},sheetId),
  /could not be verified completely/);
checks++;

const planned=['90555','90556'];
const legacyLinked={id:'legacy-linked',smartsheet_row_id:'90555',smartsheet_sheet_id:''};
const malformedSheetLinked={id:'legacy-malformed',smartsheet_row_id:'90556',smartsheet_sheet_id:'unknown'};
const unrelatedSheetLinked={id:'other-sheet',smartsheet_row_id:'90555',smartsheet_sheet_id:alternateSheet};
const softDeletedLinked={id:'deleted-linked',smartsheet_row_id:'90555',deleted:true};
const linkRisks=classifySalesPullLinkedRowRisks([
  legacyLinked,malformedSheetLinked,unrelatedSheetLinked,softDeletedLinked,
  {id:'unrelated-row',smartsheet_row_id:'99999',smartsheet_sheet_id:sheetId},
],sheetId,planned);
equal(linkRisks.count,3,'Legacy, malformed-sheet, and deleted linked WorkOrders block duplicate Sales imports.');
equal(linkRisks.workorder_ids,['legacy-linked','legacy-malformed','deleted-linked'],
  'Linked claim review includes bounded permanent WorkOrder identities.');
equal(linkRisks.known_permanent_row_ids,planned,
  'Only exact planned permanent row IDs are reported.');
equal(classifySalesPullLinkedRowRisks([unrelatedSheetLinked],sheetId,['90555']).count,0,
  'A verified other-sheet row with the same numeric ID does not block this sheet.');
equal(classifySalesPullLinkedRowRisks([linked],sheetId,['90888']).count,1,
  'A matching configured-sheet link is never duplicated during import.');
equal(classifySalesPullLinkedRowRisks([],sheetId,planned).count,0,
  'Clean complete linked scan permits normal Sales import.');
assert.throws(()=>classifySalesPullLinkedRowRisks([{}],sheetId,['']),/exact permanent row IDs/);checks++;
assert.throws(()=>classifySalesPullLinkedRowRisks([{smartsheet_row_id:'123'}],sheetId,['123']),
  /Unidentified WorkOrder/);checks++;
equal(classifySalesPullLinkedRowRisks([{}],sheetId,['123']).count,0,
  'Unlinked records do not constitute permanent row claims.');
const linkedCalls=[];
const linkedEntity={async filter(query,sort,limit,skip){
  linkedCalls.push({query,sort,limit,skip});
  return [...Array.from({length:2100},(_,i)=>({id:'other-'+i,smartsheet_row_id:String(80000+i)})),
    legacyLinked].slice(skip,skip+limit);
}};
const linkedPaged=await readSalesPullLinkedRowRisks(linkedEntity,sheetId,['90555']);
equal(linkedPaged.count,1,'Legacy permanent row on page two blocks import.');
yes(linkedCalls.length===2 && linkedCalls[1].skip===linkedCalls[0].limit,
  'Existing link scan requires all pages, not just the first page of records.');
equal(linkedCalls[0].query,{smartsheet_row_id:{$exists:true}},
  'Linked owner scan includes missing-sheet legacy WorkOrders.');
await assert.rejects(readSalesPullLinkedRowRisks({async filter(){return {items:[]};}},sheetId,planned),
  /could not be verified completely/);checks++;
await assert.rejects(readSalesPullLinkedRowRisks({async filter(){throw Error('read unavailable');}},sheetId,planned),
  /read unavailable/);checks++;
const duplicateLinked = classifySalesPullDuplicateLinkedRowRisks([
  {id:'first',smartsheet_sheet_id:sheetId,smartsheet_row_id:'90555'},
  {id:'second',smartsheet_sheet_id:sheetId,smartsheet_row_id:'90555',deleted:true},
  {id:'third',smartsheet_sheet_id:sheetId,smartsheet_row_id:'90556'},
  {id:'other-sheet',smartsheet_sheet_id:alternateSheet,smartsheet_row_id:'90555'},
],sheetId);
equal(duplicateLinked.count,1,
  'Two distinct Sales WorkOrders linked to one permanent row block pull, including deleted ownership.');
equal(duplicateLinked.permanent_row_ids,['90555'],
  'Only exact conflicting permanent IDs appear in review evidence.');
equal(duplicateLinked.workorder_ids,['first','second'],
  'Review exposes bounded exact WorkOrder owners, not customer-name guesses.');
equal(classifySalesPullDuplicateLinkedRowRisks([
  {id:'first',smartsheet_sheet_id:sheetId,smartsheet_row_id:'90555'},
  {id:'first',smartsheet_sheet_id:sheetId,smartsheet_row_id:'90555'},
],sheetId).count,0,'Repeated projection of the same WorkOrder is not a competing owner.');
equal(classifySalesPullDuplicateLinkedRowRisks([
  {id:'first',smartsheet_sheet_id:sheetId,smartsheet_row_id:'90555'},
  {id:'second',smartsheet_sheet_id:alternateSheet,smartsheet_row_id:'90555'},
],sheetId).count,0,'Different verified sheet identity does not create a false collision.');
assert.throws(()=>classifySalesPullDuplicateLinkedRowRisks([
  {smartsheet_sheet_id:sheetId,smartsheet_row_id:'90555'},
],sheetId),/missing an ID/);checks++;
assert.throws(()=>classifySalesPullDuplicateLinkedRowRisks({},sheetId),/complete linked WorkOrders/);checks++;
assert.throws(()=>classifySalesPullDuplicateLinkedRowRisks([],'invalid'),/numeric sheet ID/);checks++;
const manyDuplicates=Array.from({length:26},(_,i)=>[
  {id:'a-'+i,smartsheet_sheet_id:sheetId,smartsheet_row_id:String(90000+i)},
  {id:'b-'+i,smartsheet_sheet_id:sheetId,smartsheet_row_id:String(90000+i)},
]).flat();
const boundedDuplicates=classifySalesPullDuplicateLinkedRowRisks(manyDuplicates,sheetId);
equal(boundedDuplicates.count,26,'Complete collision count is preserved.');
equal(boundedDuplicates.permanent_row_ids.length,20,'Review row ID samples are bounded.');
yes(boundedDuplicates.rows_truncated,'Truncated collision samples are disclosed.');
const backend=readFileSync('base44/functions/smartsheetSyncAction/entry.ts','utf8').replace(/\r\n/g,"\n");
const duplicateGateIndex=backend.indexOf('const duplicateSalesLinks = classifySalesPullDuplicateLinkedRowRisks(existingRecords, sheetId)');
const deletedFilterIndex=backend.indexOf('existingRecords = (Array.isArray(existingRecords) ? existingRecords : []).filter');
const matchingIndex=backend.indexOf('const recordsByRowId: Record<string, any> = {}');
yes(duplicateGateIndex>=0 && deletedFilterIndex>duplicateGateIndex &&
  matchingIndex>duplicateGateIndex &&
  backend.includes('if (duplicateSalesLinks.count) return {') &&
  backend.includes('duplicate_sales_row_links: duplicateSalesLinks.count') &&
  backend.includes('automatic_relink_attempted:false'),
  'Production Sales pull refuses ambiguous permanent row links before filtering deleted/targeted records or matching writes.');
yes(salesRunRequiresReview([{dataset:'sales',direction:'pull',skipped:true,
  duplicate_sales_row_links:1,errors:0}]),
  'A blocked ambiguous Sales pull is surfaced as Needs Review, not success.');
yes(backend.includes('readSalesPullCreateAttemptRisks(base44.asServiceRole.entities.WorkOrder, sheetId)'),
  'Production pull reads unresolved Sales create markers independently of linked WorkOrders.');
const scanIndex=backend.indexOf('salesCreateAttemptReview = await readSalesPullCreateAttemptRisks');
const bulkCreateIndex=backend.indexOf('const result = await base44.asServiceRole.entities[entityName].bulkCreate(batch);',scanIndex);
const gateIndex=backend.indexOf('if (salesCreateAttemptReview.count > 0)',scanIndex);
yes(scanIndex>=0 && gateIndex>scanIndex && bulkCreateIndex>gateIndex,
  'Unresolved attempt review gates Sales bulkCreate before any new WorkOrder mutation.');
yes(backend.includes('if (i > 0) salesCreateAttemptReview = await readSalesPullCreateAttemptRisks'),
  'Later Sales create batches recheck durable markers rather than trusting one old preflight.');
yes(backend.includes('salesLinkedClaimReview = await readSalesPullLinkedRowRisks(') &&
  backend.indexOf('salesLinkedClaimReview = await readSalesPullLinkedRowRisks(') <
  backend.indexOf('bulkCreate(batch);',scanIndex),
  'Every Sales import batch independently verifies legacy-aware permanent row ownership before creating.');
yes(backend.includes('if (salesLinkedClaimReview.count > 0)') &&
  backend.includes('new_workorder_imports_held_for_link_review: salesImportLinkedCreatesHeld') &&
  backend.includes('existing_link_claim_workorder_ids: salesLinkedClaimReview.workorder_ids'),
  'Linked-row overlaps hold new imports and expose bounded exact-ID review evidence.');
yes(backend.includes('salesImportCreatesHeld = toCreate.length - i') &&
  backend.includes('new_workorder_imports_held_for_create_review: salesImportCreatesHeld'),
  'Blocked new Sales imports are counted and surfaced explicitly.');
yes(backend.includes('create_attempt_workorder_ids: salesCreateAttemptReview.workorder_ids') &&
  backend.includes('create_attempt_states: salesCreateAttemptReview.attempt_states') &&
  backend.includes('create_attempt_known_row_ids: salesCreateAttemptReview.known_permanent_row_ids'),
  'Pull result exposes bounded workorder, state, and permanent-ID review metadata.');
yes(backend.includes('automatic_create_relink_attempted: false'),
  'Pull never pretends to reconcile or auto-link uncertain Sales create attempts.');
yes(backend.includes('const toUpdate: any[] = []') &&
  backend.includes('for (let i = 0; i < toUpdate.length; i += bulkBatchSize)'),
  'Linked updates remain on their existing independent pull path.');
const orderGuard=backend.indexOf('if (dataset === \'orders\') {\n    const unresolved = existingRecords.filter(orderSmartsheetCreateNeedsReview)');
yes(orderGuard>=0,'Existing Order Form uncertainty protection is preserved.');
yes(salesRunRequiresReview([{dataset:'sales',direction:'pull',created:0,updated:3,
  create_attempts_need_review:1,new_workorder_imports_held_for_create_review:0,errors:0}]),
  'Even when no new imports were planned, an unresolved Sales creation attempt marks the run Needs Review.');
yes(salesRunRequiresReview([{dataset:'sales',direction:'pull',created:0,updated:3,
  create_attempts_need_review:1,new_workorder_imports_held_for_create_review:2,errors:1}]),
  'Partial linked updates plus held imports still report overall Sales sync as needing review.');
yes(salesRunRequiresReview([{dataset:'sales',direction:'pull',created:0,updated:3,
  existing_link_claims_need_review:1,new_workorder_imports_held_for_link_review:2,errors:0}]),
  'Overlapping legacy permanent links make the Sales pull require review.');
yes(!salesRunRequiresReview([{dataset:'sales',direction:'pull',created:0,updated:3,
  create_attempts_need_review:0,new_workorder_imports_held_for_create_review:0,errors:0}]),
  'A clean Sales pull is not mislabeled Needs Review by the new guard.');
const admin=readFileSync('src/components/admin/SmartsheetSyncSettings.jsx','utf8').replace(/\r\n/g,"\n");
yes(admin.includes('r.direction === "pull" && Number(r.create_attempts_need_review) > 0') &&
  admin.includes('new_workorder_imports_held_for_create_review'),
  'Admin sync result displays held new-workorder count only for affected Sales pull.');
yes(admin.includes('create_attempt_workorder_ids.join(", ")') &&
  admin.includes('create_attempt_known_row_ids.join(", ")') &&
  admin.includes('Object.entries(r.create_attempt_states)'),
  'Admin result exposes bounded IDs and attempt states without guessing permanent ownership.');
yes(admin.includes('r.existing_link_claims_need_review') &&
  admin.includes('r.existing_link_claim_workorder_ids.join(", ")') &&
  admin.includes('r.existing_link_claim_row_ids.join(", ")'),
  'Admin Sales sync result displays permanent-row overlap without offering automatic relinking.');
// Phase 5V: scoped Sales push must not trust a selected WorkOrder's linked
// row if another WorkOrder (even off-pipeline or deleted) has claimed it.
const pushSelected = [{id:'push-owner',smartsheet_sheet_id:sheetId,
  smartsheet_row_id:'90555',in_pipeline:true}];
const pushOwner = {...pushSelected[0]};
const pushOther = {id:'outside-pipeline',smartsheet_sheet_id:sheetId,
  smartsheet_row_id:'90555',in_pipeline:false};
const pushDeleted = {id:'deleted-claim',smartsheet_row_id:'90555',deleted:true};
equal(classifySalesPushRowOwnershipRisks([pushOwner],sheetId,pushSelected).count,0,
  'One exact permanent owner permits Sales push.');
equal(classifySalesPushRowOwnershipRisks([pushOwner,pushOther],sheetId,pushSelected).count,1,
  'Off-pipeline direct WorkOrder link conflict holds selected Sales push.');
equal(classifySalesPushRowOwnershipRisks([pushOwner,pushDeleted],sheetId,pushSelected).count,1,
  'Soft-deleted legacy link still blocks a competing remote Sales write.');
equal(classifySalesPushRowOwnershipRisks([pushOwner,legacyLinked],sheetId,pushSelected).count,1,
  'Missing-sheet legacy WorkOrder remains competing permanent-row evidence.');
equal(classifySalesPushRowOwnershipRisks([pushOwner,unrelatedSheetLinked],sheetId,pushSelected).count,0,
  'Independently verified other-sheet link does not block Sales push.');
equal(classifySalesPushRowOwnershipRisks([pushOther],sheetId,pushSelected).count,1,
  'Missing selected owner in fresh read fails closed.');
equal(classifySalesPushRowOwnershipRisks([pushOwner,pushOther],sheetId,pushSelected).workorder_ids,
  ['push-owner','outside-pipeline'],'Block response includes exact WorkOrder owner IDs.');
equal(classifySalesPushRowOwnershipRisks([pushOwner,{...pushOwner}],sheetId,pushSelected).count,0,
  'Repeated projection of same owner is not a duplicate.');
equal(classifySalesPushRowOwnershipRisks([pushOwner,pushOther],sheetId,
  [...pushSelected,pushOther]).count,1,
  'Two selected Sales WorkOrders cannot push the same permanent row.');
equal(classifySalesPushRowOwnershipRisks([],sheetId,[{id:'unlinked',in_pipeline:true}]).count,0,
  'Unlinked Sales creates do not invent row ownership.');
assert.throws(()=>classifySalesPushRowOwnershipRisks([],sheetId,[{
  smartsheet_sheet_id:sheetId,smartsheet_row_id:'90555'}]),/lacks/);checks++;
assert.throws(()=>classifySalesPushRowOwnershipRisks([{smartsheet_row_id:'90555'}],sheetId,
  pushSelected),/lacks/);checks++;
assert.throws(()=>classifySalesPushRowOwnershipRisks([], 'invalid',pushSelected),/numeric/);checks++;
const pushCalls=[];
const pushEntity={async filter(query,sort,limit,skip) {
  pushCalls.push({query,sort,limit,skip});
  return [...Array.from({length:2100},(_,i)=>({id:'noise-'+i,
    smartsheet_sheet_id:alternateSheet,smartsheet_row_id:'90555'})),
    pushOwner,pushDeleted].slice(skip,skip+limit);
}};
const pushPaged=await readSalesPushRowOwnershipRisks(pushEntity,sheetId,pushSelected);
equal(pushPaged.count,1,'Scoped paginated ownership read finds conflicting deleted link past page one.');
equal(pushCalls[0].query,{smartsheet_row_id:{$in:['90555']}},
  'Push ownership scan queries only exact permanent row IDs.');
yes(pushCalls.length===2 && pushCalls[1].skip===pushCalls[0].limit,
  'Push ownership scan reads all matching pages before remote writes.');
// A scheduled push can plan thousands of linked WorkOrders; serializing them
// all into one $in URL is rejected with HTTP 414 before any Smartsheet write.
const bulkSelected = Array.from({length:250},(_,i)=>({id:'bulk-owner-'+i,
  smartsheet_sheet_id:sheetId,smartsheet_row_id:String(90000+i),in_pipeline:true}));
const bulkQueries=[];
const bulkPaged=await readSalesPushRowOwnershipRisks({
  async filter(query,sort,limit,skip) {
    bulkQueries.push(query);
    if (query?.smartsheet_row_id?.$in) throw new Error('Request failed with status code 414');
    return bulkSelected.slice(skip,skip+limit);
  }},sheetId,bulkSelected);
equal(bulkPaged.count,0,'Bulk push ownership scan verifies every unique planned owner.');
yes(bulkQueries.every(q=>q?.smartsheet_row_id?.$exists===true),
  'Large planned ID sets page all linked rows instead of an overlong $in URL.');
checks++;
await assert.rejects(readSalesPushRowOwnershipRisks({
  async filter(){return {items:[]};}},sheetId,pushSelected),
  /could not be verified completely/);checks++;
await assert.rejects(readSalesPushRowOwnershipRisks({
  async filter(){throw new Error('connection unavailable');}},sheetId,pushSelected),
  /connection unavailable/);checks++;
const pushGuardIndex=backend.indexOf('const ownership = await readSalesPushRowOwnershipRisks(');
const salesPushPlanIndex=backend.indexOf('const pendingRecords = dataset === \'sales\'');
yes(pushGuardIndex>=0 && salesPushPlanIndex>pushGuardIndex &&
  backend.includes('duplicate_sales_push_row_links: ownership.count') &&
  backend.includes('if (ownership.count) return {'),
  'Sales push refuses permanent-row collisions before preparing any remote writes.');
yes(salesRunRequiresReview([{dataset:'sales',direction:'push',skipped:true,
  duplicate_sales_push_row_links:1}]),
  'Blocked Sales push is surfaced as needs review, not successful sync.');
// Phase 5W: a clean Phase 5V ownership preflight is NOT durable authority
// for an in-flight PUT after backups, approvals, or a rate-limit wait.
const phase5vWrites = [{id:'90555',cells:[{columnId:'111',value:'Updated'}]}];
let currentClaims = [pushOwner];
const lateOwnershipQueries = [];
const lateEntity = {async filter(query,sort,limit,skip) {
  lateOwnershipQueries.push({query,sort,limit,skip});
  return currentClaims.slice(skip,skip+limit);
}};
equal(await verifySalesPushWriteOwnership(lateEntity,sheetId,pushSelected,phase5vWrites),
  {verified:true,row_count:1},
  'Fresh ownership verified immediately before first Sales PUT.');
currentClaims = [pushOwner,pushOther];
await assert.rejects(
  verifySalesPushWriteOwnership(lateEntity,sheetId,pushSelected,phase5vWrites),
  /ownership changed/,
  'An off-pipeline claim arriving after initial preflight blocks late Sales PUT.');
checks++;
currentClaims = [pushOwner,pushDeleted];
await assert.rejects(
  verifySalesPushWriteOwnership(lateEntity,sheetId,pushSelected,phase5vWrites),
  /ownership changed/,
  'A deleted legacy claimant arriving during sync blocks the next Sales PUT.');
checks++;
currentClaims = [pushOwner];
equal(await verifySalesPushWriteOwnership(lateEntity,sheetId,pushSelected,phase5vWrites),
  {verified:true,row_count:1},
  'An independent fresh read after a resolved claim permits the correct row.');
yes(lateOwnershipQueries.every(call =>
  JSON.stringify(call.query) === JSON.stringify({smartsheet_row_id:{$in:['90555']}})),
  'Late ownership rechecks use exact row filters, not full WorkOrder archives.');
currentClaims = [{...pushOwner,smartsheet_row_id:'90556'}];
await assert.rejects(
  verifySalesPushWriteOwnership(lateEntity,sheetId,pushSelected,phase5vWrites),
  /ownership changed/,
  'Selected WorkOrder missing its claimed row in current datastore is held.');
checks++;
await assert.rejects(
  verifySalesPushWriteOwnership(lateEntity,sheetId,pushSelected,
    [{id:'90555'},{id:'90555'}]),
  /duplicated/,
  'Duplicate outgoing Smartsheet row writes fail before a query or PUT.');
checks++;
await assert.rejects(
  verifySalesPushWriteOwnership(lateEntity,sheetId,pushSelected,[{id:'invalid'}]),
  /invalid/,
  'Invalid outgoing Smartsheet row identity fails before any write.');
checks++;
await assert.rejects(
  verifySalesPushWriteOwnership(lateEntity,sheetId,pushSelected,[{id:'90556'}]),
  /missing or competing planned/,
  'PUT row without an exact planned WorkOrder owner is held.');
checks++;
await assert.rejects(
  verifySalesPushWriteOwnership(lateEntity,sheetId,[...pushSelected,pushOther],
    phase5vWrites),
  /missing or competing planned/,
  'Two planned owners cannot authorize the same outgoing PUT.');
checks++;
await assert.rejects(
  verifySalesPushWriteOwnership({async filter(){return {items:[]};}},
    sheetId,pushSelected,phase5vWrites),
  /could not be verified completely/,
  'Incomplete read response fails the fresh authorization preflight.');
checks++;
await assert.rejects(
  verifySalesPushWriteOwnership({async filter(){throw Error('offline');}},
    sheetId,pushSelected,phase5vWrites),
  /offline/,
  'Read failure blocks remote PUT instead of falling back to stale claims.');
checks++;
const retryGuard = backend.indexOf('const revalidateSalesRateLimitedPut = async () =>');
const retryOwnership = backend.indexOf('await verifySalesPushWriteOwnership(',retryGuard);
const firstPutOwnership = backend.indexOf('await verifySalesPushWriteOwnership(',retryOwnership+1);
const putSubmit = backend.indexOf("await smartsheetWriteNoTimeoutRetry(\n        'PUT', '/sheets/' + sheetId + '/rows'");
yes(retryGuard>=0 && retryOwnership>retryGuard &&
  firstPutOwnership>retryOwnership && putSubmit>firstPutOwnership,
  'Fresh ownership verification runs both after rate limit and just before the initial Sales PUT.');
yes(backend.includes('salesOwnershipRecheckBlocked: true') &&
  backend.includes('err?.salesRateLimitRecheckBlocked || err?.salesOwnershipRecheckBlocked') &&
  backend.includes('salesFailedRecordIds.add(recordId)') &&
  backend.includes('Matching remote values do not clear the ownership/retry hold'),
  'An unauthorized or rate-limited blocked PUT cannot advance metadata or silently report success.');
console.log('Sales pull/create and Phase 5V/5W late push ownership: '+checks+'/'+checks+' PASS.');
