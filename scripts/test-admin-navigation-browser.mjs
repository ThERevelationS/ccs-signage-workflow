// Isolated Chromium acceptance for the *real* AdminSettings JSX, navigation and search.
// Non-navigation dependencies are synthetic, no live Base44 credentials/data or outside requests.
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, symlink, readFile, readdir, copyFile, writeFile, rm, realpath } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

// Canonical paths keep Vite's fs.allow check working when os.tmpdir() or the
// shell cwd resolve through an 8.3 short name on Windows.
const appRoot = realpathSync(process.cwd());
// Vite /@fs/ URLs take an absolute filesystem path with forward slashes,
// including the drive letter on Windows ("/@fs/C:/...").
const viteFsPath = p => '/' + p.replace(/\\/g, '/');
const { chromium } = await import(process.env.ADMIN_PLAYWRIGHT_PATH ||
  '/tmp/fleet-browser-check/node_modules/playwright/index.mjs');
const scratch = await realpath(await mkdtemp(path.join(tmpdir(), 'ccs-admin-nav-')));
let server, browser, passed = 0;

const syntheticPanels = [
  'FaceRecognition', 'GmailConnector',
  'ProjectTrash', 'OrderTrash', 'TimeClockAdmin', 'TimeClockReportsDashboard',
  'ActivityFeed', 'PTOManagement', 'BackupManager', 'OvertimeRulesManager',
  'SalesPipelineDefaultSort', 'ResourceAllocationView', 'CorebridgeApiSettings',
  'SmartsheetSyncSettings', 'SyncConflictReview', 'OpportunityBridgeReview',
  'TaskAssignmentRules', 'WipImporter', 'PermittingRepositoryAdmin',
  'PermittingCompletenessDashboard', 'PermittingRulesReview', 'PermittingTestSuite',
  'JurisdictionMonitoringSettings', 'AdminCalendarSettings', 'PasswordMigrationButton',
];
const sources = [
  '../components/admin/GmailConnector',
  '../components/admin/ProjectTrash',
  '../components/admin/OrderTrash',
  '../components/timeclock/FaceRecognition', '../components/timeclock/TimeClockAdmin',
  '../components/timeclock/TimeClockReportsDashboard',
  '../components/admin/ActivityFeed', '../components/admin/PTOManagement',
  '../components/admin/BackupManager', '../components/admin/OvertimeRulesManager',
  '@/components/admin/SalesPipelineDefaultSort',
  '@/components/workflow/ResourceAllocationView',
  '@/components/admin/CorebridgeApiSettings', '@/components/admin/SmartsheetSyncSettings',
  '@/components/admin/SyncConflictReview', '@/components/admin/OpportunityBridgeReview',
  '@/components/admin/TaskAssignmentRules', '@/components/admin/WipImporter',
  '@/components/permitting/PermittingRepositoryAdmin.jsx',
  '@/components/permitting/PermittingCompletenessDashboard.jsx',
  '@/components/admin/PermittingRulesReview',
  '@/components/permitting/PermittingTestSuite',
  '@/components/admin/JurisdictionMonitoringSettings',
  '@/components/admin/AdminCalendarSettings',
  '@/components/admin/PasswordMigrationButton',
];

function monitor(page, origin, errors) {
  page.on('pageerror', e => errors.push('Browser: ' + e.message));
  page.on('request', request => {
    if (request.url().startsWith('http') && !request.url().startsWith(origin)) {
      errors.push('External request: ' + request.url());
    }
  });
  page.route('**/*', route => {
    const url = route.request().url();
    return url.startsWith('http') && !url.startsWith(origin)
      ? route.abort('blockedbyclient') : route.continue();
  });
}

async function check(name, width, urlSuffix, fn, { allowSyntheticPanelError = false, height = 860 } = {}) {
  const context = await browser.newContext({ viewport: { width, height } });
  const errors = [];
  try {
    const page = await context.newPage();
    monitor(page, origin, errors);
    await page.goto(origin + urlSuffix, { waitUntil: 'networkidle' });
    await page.getByRole('search', { name: 'Search Admin pages and settings' }).waitFor();
    await fn(page);
    // Chromium can report intentionally thrown render errors even after React
    // catches them in the panel boundary. Never allow unexpected exceptions.
    const unexpectedErrors = allowSyntheticPanelError
      ? errors.filter(error => error !== 'Browser: synthetic-private-panel-error')
      : errors;
    assert.deepEqual(unexpectedErrors, [], 'No unexpected browser errors or external requests');
    if (allowSyntheticPanelError) {
      assert.ok(errors.includes('Browser: synthetic-private-panel-error'),
        'Fixture exercised the real render error path');
    }
    console.log('PASS ' + name);
    passed += 1;
  } finally {
    await context.close();
  }
}

let origin;
try {
  await symlink(path.join(appRoot, 'node_modules'), path.join(scratch, 'node_modules'), process.platform==='win32'?'junction':'dir');
  const css = (await readdir(path.join(appRoot, 'dist/assets'))).find(name => name.endsWith('.css'));
  assert.ok(css, 'Build the app first to provide actual Tailwind CSS');
  await copyFile(path.join(appRoot, 'dist/assets', css), path.join(scratch, 'styles.css'));
  await writeFile(path.join(scratch, 'index.html'),
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<link rel="stylesheet" href="/styles.css"></head><body><div id="root"></div>' +
    '<script type="module" src="/main.jsx"></script></body></html>');
  await writeFile(path.join(scratch, 'main.jsx'), [
    'import React from "react";',
    'import { createRoot } from "react-dom/client";',
    'import { BrowserRouter } from "react-router-dom";',
    'import AdminSettings from "/@fs' + viteFsPath(path.join(appRoot, 'src/pages/AdminSettings.jsx')) + '";',
    'createRoot(document.getElementById("root")).render(<BrowserRouter><AdminSettings /></BrowserRouter>);',
  ].join('\n'));
  await writeFile(path.join(scratch, 'mockData.js'), [
    'export const isRetryableFunction=()=>false;',
    'export const base44={entities:{AutomationRule:{},EmailGroup:{},AuthorizedEmail:{}},functions:{async invoke(name,payload){',
    'if(!["onboardingAccountAction","smartsheetSyncAction"].includes(name))throw Error("Unexpected live API call");',
    '(window.__adminInviteFunctionCalls??=[]).push({name,session:payload.session_token,email:payload.target_email||payload.user_email});',
    'if(window.__adminInviteHoldStage===name&&payload.session_token==="synthetic")',
    'await new Promise(resolve=>{window.__adminInvitePendingFunction=resolve;});',
    'if(window.__adminInviteRejectStage===name&&payload.session_token==="synthetic")throw Error("synthetic-private-old-invite-error");',
    'return {data:{success:true}};',
    '}}};',
  ].join('\n'));
  await writeFile(path.join(scratch, 'mockAuth.js'), [
    'import React from "react";',
    'export function useAuth(){const params=new URLSearchParams(window.location.search);',
    'const [token,setToken]=React.useState(window.__adminSyntheticSessionToken||"synthetic");',
    'React.useEffect(()=>{const refresh=()=>setToken(window.__adminSyntheticSessionToken||"synthetic");',
    'window.addEventListener("admin-synthetic-session-change",refresh);return ()=>window.removeEventListener("admin-synthetic-session-change",refresh);},[]);',
    'return {currentUser:{id:params.get("user")||"synthetic-admin-user",role:params.get("role")==="basic"?"user":"admin"},sessionToken:token};}',
    'export function getStoredAdminSettingsCapability(){return window.__adminCapabilityExpired?"":"synthetic";}',
    'export function getStoredAdminSettingsCapabilityExpiry(){',
    'const m=window.location.search.match(/admin_cap_expire_ms=(\\d+)/);return m?Date.now()+Number(m[1]):null;}',
    'export function hasStoredAdminSettingsAuthorization(){return true;}',
    'export function getSessionToken(){return window.__adminSyntheticSessionToken||"synthetic";}',
    'export function getSessionUser(){const params=new URLSearchParams(window.location.search);return {id:params.get("user")||"synthetic-admin-user",role:params.get("role")==="basic"?"user":"admin"};}',
    'export function storeAdminSettingsAuthorization(){throw Error("Unexpected write to synthetic auth");}',
  ].join('\n'));
  await writeFile(path.join(scratch, 'mockPersistence.js'), [
    'async function syntheticWrite(kind,record,data){',
    'if(window.__adminAutomationPreDispatch===kind||window.__adminAutomationPreDispatch===true)throw Object.assign(new Error("synthetic-pre-dispatch-"+kind),{automationPreDispatch:true});',
    'if(window.__adminAutomationAllowSyntheticWrite!==true)throw Error("Unexpected synthetic automation write");',
    '(window.__adminAutomationWriteCalls??=[]).push({kind,id:record?.id,name:data?.name});',
    'if(window.__adminAutomationHoldWrite)await new Promise(resolve=>{window.__adminAutomationPendingWrite=resolve;});',
    'if(window.__adminAutomationSimulateLostReceipt){window.__adminAutomationSavedSnapshot={...data,id:record?.id||"synthetic-created-rule",updated_date:"synthetic-new-version"};throw Error("synthetic-lost-save-receipt");}',
    'if(kind==="create"){',
    'const status=window.__adminAutomationCreateReceiptStatus||"created";',
    'const winner={...data,id:"synthetic-created",updated_date:"synthetic-created-version",',
    'priority:window.__adminAutomationCreateWinnerDifferent?Number(data.priority||0)+1:data.priority};',
    'window.__adminAutomationSavedSnapshot=winner;',
    'if(status==="unversioned_created")return {status:"created",record:{...winner,updated_date:null}};',
    'if(status==="missing_record")return {status:"created"};',
    'return {status,record:winner};',
    '}',
    'return {...record,...data,updated_date:"synthetic-updated"};',
    '}',
    'export async function createAutomationRuleIfAbsent({data}={}){return syntheticWrite("create",null,data);}',
    'export async function deleteAutomationRuleIfUnchanged({record}={}){await syntheticWrite("delete",record,{});return {deleted:true};}',
    'export async function updateAutomationRuleIfUnchanged({record,nextFields}={}){return syntheticWrite("update",record,nextFields);}',
  ].join('\n'));
  await writeFile(path.join(scratch, 'mockAutomationReadDeadline.js'), [
    'import {AutomationReadTimeoutError,withAutomationReadDeadline as actual} from "/@fs' +
      viteFsPath(path.join(appRoot,'src/components/admin/automationReadDeadline.js')) + '";',
    'export {AutomationReadTimeoutError};',
    'export const withAutomationReadDeadline=(operation)=>actual(operation,',
    ' new URLSearchParams(location.search).get("automation_timeout")==="1"?160:25000);',
  ].join('\n'));
  await writeFile(path.join(scratch, 'mockEmailGroupPersistence.js'), [
    'function requireCapability(adminCapability,label){',
    'const capability=String(adminCapability||"").trim();',
    'if(!capability)throw new Error(`${label} requires a current Admin Settings authorization. Lock and unlock Admin Settings before retrying.`);',
    'return capability;}',
    'function dispatch(kind,args){const capability=requireCapability(args.adminCapability,args.label||"Email group");',
    '(window.__adminEmailGroupWriteCalls??=[]).push({kind,capability});',
    'throw Error("Unexpected email group write");}',
    'export async function createEmailGroupIfAbsent(args={}){const name=String(args?.data?.name||"").trim();',
    'if(!name||!Array.isArray(args?.data?.emails)||args.data.emails.length===0)',
    'throw new Error(`${args.label||"Email group"} requires a name and at least one email address.`);',
    'dispatch("create",args);}',
    'export async function updateEmailGroupIfUnchanged(args={}){',
    'if(!args?.group?.id)throw new Error(`${args.label||"Email group"} is no longer loaded. Reload before saving.`);',
    'dispatch("update",args);}',
    'export async function deleteEmailGroupIfUnused(args={}){',
    'if(!args?.group?.id)throw new Error(`${args.label||"Email group deletion"} is no longer loaded. Reload before deleting.`);',
    'dispatch("delete",args);}',
  ].join('\n'));
  await writeFile(path.join(scratch, 'mockLogin.js'), 'export async function verifyLogin(){throw Error("Unexpected login");}');
  await writeFile(path.join(scratch, 'mockEntityList.js'),
    'export async function loadAllEntityRows({label}={}){const q=new URLSearchParams(location.search);if(label==="Admin Settings uncertain Automation verification"||label==="Admin Settings uncertain Automation acknowledgment"){if(label==="Admin Settings uncertain Automation acknowledgment"){window.__adminAutomationAckReadCount=(window.__adminAutomationAckReadCount||0)+1;if(window.__adminAutomationAckHold)await new Promise(resolve=>{window.__adminAutomationAckRelease=resolve;});if(window.__adminAutomationAckFail)throw Error("synthetic-private-ack-read-failed");if(window.__adminAutomationAckOverrideRows)return window.__adminAutomationAckOverrideRows;}window.__adminAutomationVerifyReadCount=(window.__adminAutomationVerifyReadCount||0)+1;if(window.__adminAutomationVerifyHold)await new Promise(resolve=>{window.__adminAutomationVerifyRelease=resolve;});if(window.__adminAutomationVerifyFail)throw Error("synthetic-private-read-failed");if(window.__adminAutomationVerifyOverrideRows)return window.__adminAutomationVerifyOverrideRows;return window.__adminAutomationVerifyAbsent?[]:(window.__adminAutomationSavedSnapshot?[window.__adminAutomationSavedSnapshot]:[]);}if(label==="Admin Settings Automation operation reconciliation"){window.__adminOperationReads=(window.__adminOperationReads||0)+1;if(window.__adminOperationHold)await new Promise(resolve=>{window.__adminOperationRelease=resolve;});if(window.__adminOperationFail)throw Error("synthetic-operation-read-failure");return window.__adminOperationRows||[];}if(label==="Admin Settings automation rules"){window.__adminAutomationReadAttempts=(window.__adminAutomationReadAttempts||0)+1;if(window.__adminAutomationListHold)await new Promise(resolve=>{window.__adminAutomationListRelease=resolve;});if(window.__adminAutomationListOverrideRows)return window.__adminAutomationListOverrideRows;if(window.__adminAutomationFailure===true||(window.__adminAutomationFailure!==false&&q.get("automation_read_fail")==="1"))throw Error("synthetic-private-automation-read-error");return q.get("automation_rows")==="1"?[{id:"synthetic-rule-1",name:"Synthetic rule",enabled:true,updated_date:"synthetic",triggers:q.get("automation_editable")==="1"?[{trigger_type:"work_order_created",trigger_condition:{},logic:"or"}]:[],actions:q.get("automation_editable")==="1"?[{action_type:"send_email",action_config:{}}]:[]}]:[];}if(label==="Email Groups admin catalog"){window.__adminEmailManagerAttempts=(window.__adminEmailManagerAttempts||0)+1;if(window.__adminEmailManagerFailure===true||(window.__adminEmailManagerFailure!==false&&q.get("email_manager_fail")==="1"))throw Error("synthetic-private-email-manager-read-error");return q.get("email_group_rows")==="1"?[{id:"synthetic-group-1",name:"Synthetic Email Group",description:"Synthetic only",emails:["test@example.invalid"]}]:[];}if(label==="Admin Settings email groups"){window.__adminEmailChoicesAttempts=(window.__adminEmailChoicesAttempts||0)+1;if(window.__adminEmailChoicesFailure===true||(window.__adminEmailChoicesFailure!==false&&q.get("email_parent_fail")==="1"))throw Error("synthetic-private-email-choices-read-error");return q.get("email_group_rows")==="1"?[{id:"synthetic-group-1",name:"Synthetic Email Group",emails:["test@example.invalid"]}]:[];}return [];}');
  for (const name of syntheticPanels) {
    await writeFile(path.join(scratch, 'mock-' + name + '.jsx'),
      'import React from "react";export default function ' + name +
      '(){if(window.__adminPanelFailures?.includes("'+name+'"))throw new Error("synthetic-private-panel-error");return <div data-testid="synthetic-' + name + '">Synthetic ' + name + '</div>;}');
  }
  await writeFile(path.join(scratch, 'mock-UserManagement.jsx'), [
    'import React from "react";',
    'import RealUserManagement from "/@fs' + viteFsPath(path.join(appRoot, 'src/components/admin/UserManagement.jsx')) + '";',
    'export default function UserManagement(){',
    'if(window.__adminPanelFailures?.includes("UserManagement"))throw Error("synthetic-private-panel-error");',
    'return new URLSearchParams(location.search).get("real_users")==="1"?<RealUserManagement />:',
    '<div data-testid="synthetic-UserManagement">Synthetic UserManagement</div>;',
    '}',
  ].join('\n'));
  for (const name of ['UserQRCode','FaceEnrollmentDialog','UserHRDataForm']) {
    await writeFile(path.join(scratch, 'mock-'+name+'.jsx'),
      'import React from "react";export default function '+name+'(){return <div data-testid="synthetic-'+name+'"/>;}');
  }
  await writeFile(path.join(scratch, 'mockAuthorizedUserPersistence.js'), [
    'import { validateDeletionImpactReport } from "/@fs' + viteFsPath(path.join(appRoot, 'src/components/admin/deletionImpactValidation.js')) + '";',
    'import { runCoordinatedDeletionImpact } from "/@fs' + viteFsPath(path.join(appRoot, 'src/components/admin/deletionImpactRetryCoordinator.js')) + '";',
    'const fail=()=>{throw Error("Unexpected synthetic user mutation");};',
    'export const deleteAuthorizedUserAdmin=fail;',
    'export const getUserDeletionImpactAdmin=fail;',
    'export const updateAuthorizedUserHrAdmin=fail;',
    'export async function updateAuthorizedUserAdmin({record,nextFields,sessionToken}={}){',
    '(window.__adminEditUpdateCalls??=[]).push({session:sessionToken,email:record.email,role:nextFields.role});',
    'if(window.__adminEditHoldStage==="update"&&sessionToken==="synthetic")',
    'await new Promise(resolve=>{window.__adminEditPendingUpdate=resolve;});',
    'if(window.__adminEditRejectStage==="update"&&sessionToken==="synthetic")throw Error("synthetic-private-old-edit-failure");',
    'const saved={...record,...nextFields,updated_date:sessionToken==="synthetic-new"?"newer-account-confirmed":"synthetic-account-confirmed"};',
    'if(sessionToken==="synthetic-new")window.__adminEditSavedRecordNew=saved;else window.__adminEditSavedRecord=saved;',
    'return saved;',
    '}', 
    'export async function createAuthorizedUserAdmin({data,sessionToken}={}){',
    '(window.__adminInviteCreateCalls??=[]).push({email:data.email,session:sessionToken});',
    'if(window.__adminInviteHoldStage==="create"&&sessionToken==="synthetic")',
    'await new Promise(resolve=>{window.__adminInvitePendingCreate=resolve;});',
    'if(window.__adminInviteRejectStage==="create"&&sessionToken==="synthetic")throw Error("synthetic-private-old-invite-error");',
    'return {status:"created",record:{id:"synthetic-"+data.email,...data}};',
    '}',
    'export async function resolveAccountDeletionRequestAdmin({request,resolution,sessionToken}={}){',
    ' window.__adminDecisionCalls=(window.__adminDecisionCalls||0)+1;',
    ' if(window.__adminDecisionHold)await new Promise(resolve=>{window.__adminDecisionPending=resolve;});',
    ' if(window.__adminDecisionReject&&sessionToken==="synthetic")throw Error("synthetic-private-old-session-resolution");',
    ' const newer=sessionToken==="synthetic-new";',
    ' const current=(newer?window.__adminSyntheticDeletionRowNew:window.__adminSyntheticDeletionRow)||request;',
    ' if(current.id!==request.id||current.status!=="pending"||current.updated_date!==request.updated_date)throw Error("synthetic-decision-conflict");',
    ' const saved={...current,status:resolution,resolution_source_updated_date:request.updated_date,processed_by:"synthetic-admin@example.invalid",processed_at:"2026-10-12T12:00:00Z",updated_date:"2026-10-12T12:00:01Z"};',
    ' if(newer)window.__adminSyntheticDeletionRowNew=saved;else window.__adminSyntheticDeletionRow=saved;',
    ' return saved;',
    '}',
    'export async function getAccountDeletionImpactAdmin({request}={}){',
    ' const params=new URLSearchParams(location.search);',
    ' return runCoordinatedDeletionImpact(async()=>{',
    ' window.__adminImpactAttempts=(window.__adminImpactAttempts||0)+1;',
    ' if(window.__adminImpactFailure===true||(window.__adminImpactFailure!==false&&params.get("impact_fail")==="1"))',
    ' throw Error("secret-synthetic-impact-diagnostic");',
    ' const entities=list=>list.split(",").map(entity=>({entity,count:0}));',
    ' const report={read_only:true,request:{...request},target:{email:request.user_email,authorized_email_id:request.authorized_email_id,authorized_email_exists:true,base44_user_count:1,base44_user_ids:["synthetic-user"]},',
    ' assignments:{WorkOrder:2,GeneralTask:0,CalendarEvent:0},blockers:["Synthetic review verified"],',
    ' history:entities("TimeEntry,TimeClockAudit,TimeOffRequest,TimeClockBreak,TimeClockWorkPause,TimeClockCorrectionRequest,TimeClockLaborSegment,ImportJob"),',
    ' account_state:entities("TimeClockEmployeeState,TimeClockBadge,UserPTOBalance,UserCalendarSettings,UserCapacity,UserCredential,FleetDashboardPreference"),',
    ' ownership:entities("AllInOneEstimate,BuilderProduct,BuilderPart,BuilderPartGroup,QuickProduct,PartTemplate,ProjectTemplate,EstimateClipboardItem,CustomerSummary,FoundationProject,ChannelLetterInstallation,VinylProject,CNCProject,LaserProject,MetalProject,MaintenanceProject,Project,BrickStoneProject,Report,SaveColor")};',
    ' const invalid=window.__adminImpactInvalid??params.get("impact_invalid");',
    ' if(invalid==="request")report.request.id="other-request";',
    ' if(invalid==="version")report.request.updated_date="2025-01-01";',
    ' if(invalid==="target")report.target.email="other@example.invalid";',
    ' if(invalid==="counts")report.history[0].count=-1;',
    ' if(invalid==="partial")report.ownership.pop();',
    ' if(window.__adminImpactDelay===true)await new Promise(resolve=>{(window.__adminImpactPending??=[]).push({resolve,report});});',
    ' return validateDeletionImpactReport(report,request);',
    ' },{deadlineMs:params.get("impact_timeout")==="1"?110:75000,cooldownMs:params.get("impact_timeout")==="1"?1200:90000});',
    '}',
    'export async function listAccountDeletionRequestsAdmin({sessionToken}={}){',
    ' window.__adminDeletionListAttempts=(window.__adminDeletionListAttempts||0)+1;',
    ' (window.__adminDeletionReadSessions??=[]).push(sessionToken);',
    ' if(sessionToken==="synthetic-new")return [window.__adminSyntheticDeletionRowNew||{id:"synthetic-new-request",user_name:"New Session Request",user_email:"new-session@example.invalid",authorized_email_id:"synthetic-authorized-new",status:"pending",updated_date:"2026-03-01T00:00:00Z",requested_at:"2026-03-01T00:00:00Z"}];',
    ' const params=new URLSearchParams(location.search);',
    ' if(window.__adminDeletionListFailure===true||(window.__adminDeletionListFailure!==false&&params.get("deletion_read_fail")==="1"))',
    ' throw Error("synthetic-private-deletion-request-error");',
    ' return params.get("deletion_rows")==="1"?',
    ' [window.__adminSyntheticDeletionRow||{id:"synthetic-deletion-request",user_name:"Synthetic Review Request",user_email:"review@example.invalid",authorized_email_id:"synthetic-authorized-1",status:"pending",updated_date:"2026-01-01T00:00:00Z",requested_at:"2026-01-01T00:00:00Z"}]:[];',
    '}', 
    'export async function listAuthorizedUsersAdmin({sessionToken}={}){',
    ' window.__adminUserDirectoryAttempts=(window.__adminUserDirectoryAttempts||0)+1;',
    ' (window.__adminUserReadSessions??=[]).push(sessionToken);',
    ' if(sessionToken==="synthetic-new")return [window.__adminEditSavedRecordNew||{id:"synthetic-person-new",email:"new@example.invalid",full_name:"New Admin Directory User",role:"admin",updated_date:"new-version"}];',
    ' const params=new URLSearchParams(location.search);',
    ' if(window.__adminUserDirectoryFailure===true||(window.__adminUserDirectoryFailure!==false&&params.get("user_directory_fail")==="1"))',
    ' throw Error("synthetic-private-user-directory-error");',
    ' return params.get("user_rows")==="1"?',
    ' [window.__adminEditSavedRecord||{id:"synthetic-person-1",email:"staff@example.invalid",full_name:"Synthetic Directory User",role:"user",updated_date:"synthetic"}]:[];',
    '}',
  ].join('\n'));
  await writeFile(path.join(scratch, 'mockSetPassword.js'), [
    'export async function setPassword({session_token}={}){',
    '(window.__adminEditPasswordCalls??=[]).push(session_token);',
    'if(window.__adminEditHoldStage==="password"&&session_token==="synthetic")',
    'await new Promise(resolve=>{window.__adminEditPendingPassword=resolve;});',
    'if(window.__adminEditRejectStage==="password"&&session_token==="synthetic")throw Error("synthetic-private-old-password-failure");',
    'return {data:{success:true}};',
    '}',
  ].join('\n'));
  const aliases = [
    {find:'@/api/base44Client',replacement:path.join(scratch,'mockData.js')},
    {find:'@/components/auth/EmailGate',replacement:path.join(scratch,'mockAuth.js')},
    {find:'@/functions/verifyLogin',replacement:path.join(scratch,'mockLogin.js')},
    {find:'@/components/admin/automationRulePersistence',replacement:path.join(scratch,'mockPersistence.js')},
    {find:'@/components/admin/automationReadDeadline',replacement:path.join(scratch,'mockAutomationReadDeadline.js')},
    {find:'@/components/admin/emailGroupPersistence',replacement:path.join(scratch,'mockEmailGroupPersistence.js')},
    {find:'../components/admin/UserManagement',replacement:path.join(scratch,'mock-UserManagement.jsx')},
    {find:'@/components/admin/authorizedUserAdminPersistence',replacement:path.join(scratch,'mockAuthorizedUserPersistence.js')},
    {find:'@/functions/setPassword',replacement:path.join(scratch,'mockSetPassword.js')},
    {find:'@/components/timeclock/UserQRCode',replacement:path.join(scratch,'mock-UserQRCode.jsx')},
    {find:'@/components/timeclock/FaceEnrollmentDialog',replacement:path.join(scratch,'mock-FaceEnrollmentDialog.jsx')},
    {find:'@/components/user/UserHRDataForm',replacement:path.join(scratch,'mock-UserHRDataForm.jsx')},
    {find:'@/components/estimator/loadAllEntityRows',replacement:path.join(scratch,'mockEntityList.js')},
    ...sources.map((find) => ({
      find,
      replacement:path.join(scratch,'mock-'+path.basename(find).replace(/\.jsx$/, '')+'.jsx'),
    })),
    {find:/^@\//,replacement:path.join(appRoot,'src')+'/'},
  ];
  server = await createServer({
    configFile:false, root:scratch, plugins:[react()],
    resolve:{alias:aliases},
    server:{host:'127.0.0.1',port:0,fs:{allow:[appRoot,scratch]}},
    logLevel:'error',
  });
  await server.listen();
  origin='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});

  await check('Desktop group switching and selected-panel behavior', 1440, '/', async page=>{
    await page.getByRole('group',{name:'Admin navigation categories'}).getByRole('button',{name:'Integrations'}).click();
    assert.equal(new URL(page.url()).searchParams.get('tab'),'smartsheet');
    await page.getByTestId('synthetic-SmartsheetSyncSettings').waitFor();
    await page.getByRole('tab',{name:'CoreBridge Migration'}).click();
    await page.getByTestId('synthetic-CorebridgeApiSettings').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('tab'),'corebridge');
    assert.equal(await page.getByRole('group',{name:'Admin navigation categories'}).getByRole('button',{name:'Integrations'}).getAttribute('aria-pressed'),'true');
  });

  await check('Deep links to nested Time Clock and Backend settings', 1366,
    '/?tab=timeclock&subtab=pto', async page=>{
      await page.getByTestId('synthetic-PTOManagement').waitFor();
      await page.getByRole('tab',{name:'Overtime Rules'}).click();
      await page.getByTestId('synthetic-OvertimeRulesManager').waitFor();
      assert.equal(new URL(page.url()).searchParams.get('subtab'),'overtime');
      await page.getByRole('combobox',{name:'Find an Admin page or setting'}).fill('Data Backup');
      await page.getByRole('option',{name:/Data Backup/}).first().click();
      await page.getByTestId('synthetic-BackupManager').waitFor();
      assert.equal(new URL(page.url()).searchParams.get('tab'),'backend');
      assert.equal(new URL(page.url()).searchParams.get('subtab'),'backup');
    });

  await check('Keyboard Enter opens first result and Escape clears query', 1440, '/', async page=>{
    const box=page.getByRole('combobox',{name:'Find an Admin page or setting'});
    await box.fill('PTO');
    await box.press('Enter');
    await page.getByTestId('synthetic-PTOManagement').waitFor();
    assert.equal(await box.inputValue(),'');
    await box.fill('Smartsheet');
    await box.press('Escape');
    assert.equal(await box.inputValue(),'');
    assert.equal(await page.getByRole('button',{name:'Clear Admin search'}).count(),0);
  });

  await check('Browser Back/Forward restores selected category and panel', 1440, '/', async page=>{
    await page.getByRole('group',{name:'Admin navigation categories'}).getByRole('button',{name:'People'}).click();
    await page.getByTestId('synthetic-UserManagement').waitFor();
    await page.getByRole('group',{name:'Admin navigation categories'}).getByRole('button',{name:'Permitting'}).click();
    await page.getByTestId('synthetic-PermittingCompletenessDashboard').waitFor();
    await page.goBack();
    await page.getByTestId('synthetic-UserManagement').waitFor();
    await page.goForward();
    await page.getByTestId('synthetic-PermittingCompletenessDashboard').waitFor();
  });

  for (const width of [320,375,768,1440]) {
    await check('No Admin nav overflow at '+width+'px', width, '/?tab=smartsheet', async page=>{
      const bounds=await page.evaluate(()=>{
        const shell=document.querySelector('[aria-label="Admin navigation categories"]').parentElement;
        const root=document.documentElement;
        const viewport=innerWidth;
        const card=shell.getBoundingClientRect();
        const categories=shell.querySelector('[aria-label="Admin navigation categories"]');
        const categoryBounds=categories.getBoundingClientRect();
        const selectedCategory=categories.querySelector('[aria-pressed="true"]')?.getBoundingClientRect();
        const descendants=[...shell.querySelectorAll('button,[role="tab"],input,[role="tablist"]')];
        return {
          viewport,
          documentWidth:root.scrollWidth,
          cardLeft:card.left,
          cardRight:card.right,
          categoryLeft:categoryBounds.left,
          categoryRight:categoryBounds.right,
          selectedVisible:!!selectedCategory &&
            selectedCategory.left>=categoryBounds.left-2 &&
            selectedCategory.right<=categoryBounds.right+2,
          categoryScrollWidth:categories.scrollWidth,
          categoryClientWidth:categories.clientWidth,
          bad:descendants.filter(node=>{
            // Offscreen categories are intentionally contained by the
            // horizontal scroller; page tabs and search must stay in the card.
            if(categories.contains(node))return false;
            const box=node.getBoundingClientRect();
            return box.width>0 && (box.left < card.left-2 || box.right > card.right+2);
          }).map(node=>({text:node.textContent?.trim().slice(0,40),rect:node.getBoundingClientRect().toJSON()})),
        };
      });
      assert.ok(bounds.cardLeft>=-1 && bounds.cardRight<=width+1,JSON.stringify(bounds));
      assert.deepEqual(bounds.bad,[],JSON.stringify(bounds));
      assert.ok(bounds.categoryLeft>=bounds.cardLeft-2 && bounds.categoryRight<=bounds.cardRight+2,
        'Category scroller is bounded: '+JSON.stringify(bounds));
      assert.equal(bounds.selectedVisible,true,'Active category is visible: '+JSON.stringify(bounds));
      assert.ok(bounds.documentWidth<=width+1,'Document horizontal overflow: '+JSON.stringify(bounds));
      await page.getByRole('combobox',{name:'Find an Admin page or setting'}).fill('permitting');
      const results=page.getByRole('option',{name:/Permitting/});
      await results.first().waitFor();
      const resultBounds=await page.evaluate(()=>{
        const card=document.querySelector('[aria-label="Admin navigation categories"]').parentElement.getBoundingClientRect();
        return [...document.querySelectorAll('[aria-label="Admin search results"] button')].filter(node=>{
          const rect=node.getBoundingClientRect();
          return rect.left<card.left-2 || rect.right>card.right+2;
        }).map(node=>node.textContent);
      });
      assert.deepEqual(resultBounds,[],'Search results remain inside card');
    });
  }

  await check('Phone category strip scrolls to deep-linked System without widening Admin', 320,
    '/?tab=backend&subtab=monitoring', async page=>{
      await page.getByTestId('synthetic-JurisdictionMonitoringSettings').waitFor();
      const bounds=await page.getByRole('group',{name:'Admin navigation categories'}).evaluate(scroller=>{
        const active=scroller.querySelector('[aria-pressed="true"]');
        const nav=scroller.getBoundingClientRect(), tab=active.getBoundingClientRect();
        return {scrollWidth:scroller.scrollWidth,clientWidth:scroller.clientWidth,
          scrollLeft:scroller.scrollLeft,active:active.textContent.trim(),
          selectedVisible:tab.left>=nav.left-2 && tab.right<=nav.right+2};
      });
      assert.equal(bounds.active,'System');
      assert.ok(bounds.scrollWidth>bounds.clientWidth,'Phone categories scroll rather than wrap');
      assert.ok(bounds.scrollLeft>0,'Deep-linked System category is brought into view');
      assert.equal(bounds.selectedVisible,true);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await page.getByRole('tab',{name:'Jurisdiction Monitoring'}).click();
      assert.equal(new URL(page.url()).searchParams.get('subtab'),'monitoring');
    });

  await check('Phone grids retain every Backend and Time Clock subtab without clipping', 320,
    '/?tab=backend&subtab=backup', async page=>{
      const backend=page.getByRole('tablist',{name:'Backend administration'});
      assert.equal(await backend.getByRole('tab').count(),7);
      const boxes=await backend.evaluate(list=>{
        const outer=list.getBoundingClientRect();
        return [...list.querySelectorAll('[role="tab"]')].map(tab=>{
          const box=tab.getBoundingClientRect();
          return {name:tab.textContent.trim(),left:box.left,right:box.right,
            visible:box.left>=outer.left-2 && box.right<=outer.right+2};
        });
      });
      assert.ok(boxes.every(box=>box.visible),JSON.stringify(boxes));
      await backend.getByRole('tab',{name:'Jurisdiction Monitoring'}).click();
      await page.getByTestId('synthetic-JurisdictionMonitoringSettings').waitFor();
      await page.getByRole('group',{name:'Admin navigation categories'}).getByRole('button',{name:'People'}).click();
      await page.getByRole('tab',{name:'Time Clock'}).click();
      const clock=page.getByRole('tablist',{name:'Time Clock administration'});
      assert.equal(await clock.getByRole('tab').count(),4);
      await clock.getByRole('tab',{name:'Overtime Rules'}).click();
      await page.getByTestId('synthetic-OvertimeRulesManager').waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    });

  await check('Wide Admin panel scrolls internally and does not widen 320px page', 320,
    '/?tab=smartsheet', async page=>{
      const table=page.getByTestId('synthetic-SmartsheetSyncSettings');
      const bounds=await table.evaluate(node=>{
        const panel=node.closest('[role="tabpanel"]');
        const wide=document.createElement('div');
        wide.style.width='1450px'; wide.textContent='Synthetic wide data';
        node.appendChild(wide);
        return {panelExists:!!panel,overflowX:getComputedStyle(panel).overflowX,
          panelWidth:panel.clientWidth,panelScrollWidth:panel.scrollWidth,
          documentWidth:document.documentElement.scrollWidth,viewport:innerWidth};
      });
      assert.equal(bounds.panelExists,true);
      assert.equal(bounds.overflowX,'auto');
      assert.ok(bounds.panelScrollWidth>bounds.panelWidth,'Panel has independent horizontal scroll');
      assert.ok(bounds.documentWidth<=bounds.viewport+1,JSON.stringify(bounds));
    });

  await check('Short mobile viewport restores the active Backend subtab without stealing focus', 320,
    '/?tab=backend&subtab=monitoring', async page=>{
      const active=page.getByRole('tablist',{name:'Backend administration'})
        .getByRole('tab',{name:'Jurisdiction Monitoring'});
      await active.waitFor();
      const bounds=await page.evaluate(()=>{
        const tab=document.querySelector('[aria-label="Backend administration"] [data-state="active"]');
        const scroller=document.querySelector('[aria-label="Admin navigation categories"]')
          ?.closest('.clay-card')?.parentElement?.parentElement?.parentElement;
        const r=tab.getBoundingClientRect(),area=scroller?.getBoundingClientRect();
        return {top:r.top,bottom:r.bottom,areaBottom:area?.bottom,
          scrollTop:scroller?.scrollTop,active:document.activeElement?.getAttribute('role')};
      });
      assert.ok(bounds.bottom<=bounds.areaBottom+2,JSON.stringify(bounds));
      assert.notEqual(bounds.active,'tab','Deep link must not steal keyboard focus');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }, {height:420});

  await check('Nested keyboard arrows retain focus and selected tab during mobile switches', 320,
    '/?tab=timeclock&subtab=entries', async page=>{
      const list=page.getByRole('tablist',{name:'Time Clock administration'});
      const entries=list.getByRole('tab',{name:'Time Entries'});
      await entries.focus();
      await entries.press('ArrowRight');
      await page.getByTestId('synthetic-TimeClockReportsDashboard').waitFor();
      assert.equal(new URL(page.url()).searchParams.get('subtab'),'reports');
      assert.equal(await list.getByRole('tab',{name:'Reports'})
        .evaluate(tab=>document.activeElement===tab),true);
      await page.keyboard.press('End');
      await page.getByTestId('synthetic-OvertimeRulesManager').waitFor();
      assert.equal(await list.getByRole('tab',{name:'Overtime Rules'})
        .evaluate(tab=>document.activeElement===tab),true);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }, {height:420});

  await check('History restores nested selection and keeps focus on the active nested tab', 375,
    '/?tab=backend&subtab=backup', async page=>{
      const list=page.getByRole('tablist',{name:'Backend administration'});
      const backup=list.getByRole('tab',{name:'Data Backup'});
      await backup.focus();
      await list.getByRole('tab',{name:'Jurisdiction Monitoring'}).click();
      await page.getByTestId('synthetic-JurisdictionMonitoringSettings').waitFor();
      await page.goBack();
      await page.getByTestId('synthetic-BackupManager').waitFor();
      assert.equal(await backup.evaluate(tab=>document.activeElement===tab),true,
        'Focused nested tab bar follows the selected history entry');
      assert.equal(await backup.getAttribute('data-state'),'active');
      assert.equal(new URL(page.url()).searchParams.get('subtab'),'backup');
    }, {height:420});

  await check('Search-selected nested settings preserve search focus at mobile width', 320,
    '/?tab=users', async page=>{
      const input=page.getByRole('combobox',{name:'Find an Admin page or setting'});
      await input.fill('Jurisdiction Monitoring');
      await input.press('Enter');
      await page.getByTestId('synthetic-JurisdictionMonitoringSettings').waitFor();
      assert.equal(await input.evaluate(node=>document.activeElement===node),true);
      assert.equal(await page.getByRole('tablist',{name:'Backend administration'})
        .getByRole('tab',{name:'Jurisdiction Monitoring'}).getAttribute('data-state'),'active');
    }, {height:420});

  await check('History reveal scrolls only the constrained Admin viewport to nested active tab', 320,
    '/?tab=backend&subtab=backup', async page=>{
      const list=page.getByRole('tablist',{name:'Backend administration'});
      await page.evaluate(()=>{
        const card=document.querySelector('[aria-label="Admin navigation categories"]').closest('.clay-card');
        const scroller=card.parentElement.parentElement.parentElement;
        scroller.style.height='250px';
        scroller.style.overflowY='auto';
      });
      await list.getByRole('tab',{name:'Jurisdiction Monitoring'}).click();
      await page.getByTestId('synthetic-JurisdictionMonitoringSettings').waitFor();
      await page.goBack();
      await page.getByTestId('synthetic-BackupManager').waitFor();
      await page.evaluate(()=>{
        const card=document.querySelector('[aria-label="Admin navigation categories"]').closest('.clay-card');
        card.parentElement.parentElement.parentElement.scrollTop=0;
      });
      await page.goForward();
      await page.getByTestId('synthetic-JurisdictionMonitoringSettings').waitFor();
      const position=await page.evaluate(()=>{
        const card=document.querySelector('[aria-label="Admin navigation categories"]').closest('.clay-card');
        const scroller=card.parentElement.parentElement.parentElement;
        const selected=document.querySelector('[aria-label="Backend administration"] [data-state="active"]');
        const area=scroller.getBoundingClientRect(),tab=selected.getBoundingClientRect();
        return {scrollTop:scroller.scrollTop,selectedTop:tab.top,selectedBottom:tab.bottom,
          areaTop:area.top,areaBottom:area.bottom,
          documentWidth:document.documentElement.scrollWidth,viewport:innerWidth};
      });
      assert.ok(position.scrollTop>0,JSON.stringify(position));
      assert.ok(position.selectedTop>=position.areaTop-2,JSON.stringify(position));
      assert.ok(position.selectedBottom<=position.areaBottom+2,JSON.stringify(position));
      assert.ok(position.documentWidth<=position.viewport+1,JSON.stringify(position));
    }, {height:420});

  await check('Orientation resize keeps the active category and nested Backend tab visible', 768,
    '/?tab=backend&subtab=monitoring', async page=>{
      const categories=page.getByRole('group',{name:'Admin navigation categories'});
      const active=page.getByRole('tablist',{name:'Backend administration'})
        .getByRole('tab',{name:'Jurisdiction Monitoring'});
      for(const viewport of [{width:320,height:420},{width:812,height:375},{width:375,height:667}]){
        await page.setViewportSize(viewport);
        await page.waitForFunction(()=>{
          const categories=document.querySelector('[aria-label="Admin navigation categories"]');
          const selected=categories?.querySelector('[aria-pressed="true"]');
          const active=document.querySelector('[aria-label="Backend administration"] [data-state="active"]');
          const area=categories?.closest('.clay-card')?.parentElement?.parentElement?.parentElement;
          if(!selected||!active||!area)return false;
          const box=categories.getBoundingClientRect(),c=selected.getBoundingClientRect();
          const r=active.getBoundingClientRect(),s=area.getBoundingClientRect();
          return c.left>=box.left-2 && c.right<=box.right+2 &&
            r.top>=s.top-2 && r.bottom<=s.bottom+2;
        });
        assert.equal(await active.getAttribute('data-state'),'active');
        assert.equal(await categories.getByRole('button',{name:'System'}).getAttribute('aria-pressed'),'true');
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      }
    });

  await check('Dynamic Admin navigation height reveals an active nested tab without moving focus', 320,
    '/?tab=backend&subtab=monitoring', async page=>{
      const selected=page.getByRole('tablist',{name:'Backend administration'})
        .getByRole('tab',{name:'Jurisdiction Monitoring'});
      await page.evaluate(()=>{
        const card=document.querySelector('[aria-label="Admin navigation categories"]').closest('.clay-card');
        const scrollArea=card.parentElement.parentElement.parentElement;
        scrollArea.style.height='340px';
        scrollArea.style.overflowY='auto';
        const extra=document.createElement('div');
        extra.id='synthetic-dynamic-admin-header';
        extra.style.height='180px';
        card.prepend(extra);
      });
      await page.waitForFunction(()=>{
        const card=document.querySelector('[aria-label="Admin navigation categories"]').closest('.clay-card');
        const scrollArea=card.parentElement.parentElement.parentElement;
        const r=document.querySelector('[aria-label="Backend administration"] [data-state="active"]').getBoundingClientRect();
        const b=scrollArea.getBoundingClientRect();
        return r.top>=b.top-2 && r.bottom<=b.bottom+2 && scrollArea.scrollTop>0;
      });
      assert.equal(await selected.getAttribute('data-state'),'active');
      assert.equal(await selected.evaluate(node=>document.activeElement===node),false);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }, {height:420});

  await check('Scrolling into a long Admin panel prevents layout observer snap-back', 320,
    '/?tab=backend&subtab=monitoring', async page=>{
      await page.evaluate(()=>{
        const card=document.querySelector('[aria-label="Admin navigation categories"]').closest('.clay-card');
        const scrollArea=card.parentElement.parentElement.parentElement;
        scrollArea.style.height='250px';
        scrollArea.style.overflowY='auto';
        const filler=document.createElement('div');
        filler.style.height='1200px';
        filler.id='synthetic-dynamic-admin-content';
        scrollArea.appendChild(filler);
      });
      await page.mouse.move(160,190);
      await page.mouse.wheel(0,850);
      await page.waitForFunction(()=>{
        const scroller=document.querySelector('[aria-label="Admin navigation categories"]')
          .closest('.clay-card').parentElement.parentElement.parentElement;
        return scroller.scrollTop>300;
      });
      const before=await page.evaluate(()=>{
        const scroller=document.querySelector('[aria-label="Admin navigation categories"]')
          .closest('.clay-card').parentElement.parentElement.parentElement;
        return scroller.scrollTop;
      });
      await page.evaluate(()=>{
        const card=document.querySelector('[aria-label="Admin navigation categories"]').closest('.clay-card');
        card.style.paddingBottom='70px';
        window.dispatchEvent(new Event('resize'));
      });
      await page.waitForTimeout(130);
      const after=await page.evaluate(()=>{
        const scroller=document.querySelector('[aria-label="Admin navigation categories"]')
          .closest('.clay-card').parentElement.parentElement.parentElement;
        return scroller.scrollTop;
      });
      assert.ok(after>=before-20,'Do not jump to navigation while reading panel: '+JSON.stringify({before,after}));
    }, {height:420});

  await check('Focused Admin search is not displaced by dynamic navigation layout', 320,
    '/?tab=backend&subtab=monitoring', async page=>{
      const input=page.getByRole('combobox',{name:'Find an Admin page or setting'});
      await input.focus();
      await page.evaluate(()=>{
        const card=document.querySelector('[aria-label="Admin navigation categories"]').closest('.clay-card');
        const scrollArea=card.parentElement.parentElement.parentElement;
        scrollArea.style.height='340px';
        scrollArea.style.overflowY='auto';
        scrollArea.style.overflowAnchor='none';
        scrollArea.scrollTop=0;
        const extra=document.createElement('div');
        extra.style.height='180px';
        card.prepend(extra);
      });
      await page.waitForTimeout(130);
      assert.equal(await input.evaluate(node=>document.activeElement===node),true);
      const position=await page.evaluate(()=>{
        const scrollArea=document.querySelector('[aria-label="Admin navigation categories"]')
          .closest('.clay-card').parentElement.parentElement.parentElement;
        return scrollArea.scrollTop;
      });
      assert.ok(position<30,'Do not scroll a focused search away: '+position);
    }, {height:420});

  await check('Non-admin excludes restricted sections from search and category bar', 375,
    '/?role=basic&tab=smartsheet', async page=>{
      assert.equal(await page.getByRole('group',{name:'Admin navigation categories'}).getByRole('button',{name:'Integrations'}).count(),0);
      await page.getByRole('combobox',{name:'Find an Admin page or setting'}).fill('Smartsheet');
      await page.getByText('No matching Admin settings. Try another term.').waitFor();
      assert.equal(await page.getByRole('tab',{name:'Smartsheet Sync'}).count(),0);
    });

  await check('Keyboard arrows move category focus without changing the selected page', 375, '/', async page => {
    const categories = page.getByRole('group', { name: 'Admin navigation categories' });
    const workflow = categories.getByRole('button', { name: 'Workflow' });
    const people = categories.getByRole('button', { name: 'People' });
    const system = categories.getByRole('button', { name: 'System' });
    await workflow.focus();
    await page.keyboard.press('ArrowLeft');
    assert.equal(await system.evaluate(node => document.activeElement === node), true, 'Left wraps to last category');
    assert.equal(await workflow.getAttribute('aria-pressed'), 'true', 'Arrow keys must not activate a new category');
    await page.keyboard.press('Home');
    assert.equal(await workflow.evaluate(node => document.activeElement === node), true, 'Home returns to first');
    await page.keyboard.press('ArrowRight');
    assert.equal(await people.evaluate(node => document.activeElement === node), true, 'Right focuses next');
    assert.equal(await people.getAttribute('aria-pressed'), 'false');
    const outline = await people.evaluate(node => getComputedStyle(node).boxShadow);
    assert.notEqual(outline, 'none', 'Keyboard focus must be visually distinguishable');
    await page.keyboard.press('Enter');
    await page.getByTestId('synthetic-UserManagement').waitFor();
    assert.equal(await people.getAttribute('aria-pressed'), 'true', 'Enter activates category');
    assert.equal(await people.evaluate(node => document.activeElement === node), true, 'Focus remains on activating category');
  });

  await check('Non-admin category keyboard wraps only through accessible buttons', 375, '/?role=basic', async page => {
    const categories = page.getByRole('group', { name: 'Admin navigation categories' });
    const workflow = categories.getByRole('button', { name: 'Workflow' });
    const people = categories.getByRole('button', { name: 'People' });
    assert.equal(await categories.locator('button').count(), 2);
    await people.focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await workflow.evaluate(node => document.activeElement === node), true);
    await page.keyboard.press('End');
    assert.equal(await people.evaluate(node => document.activeElement === node), true);
    await page.keyboard.press(' ');
    await page.getByTestId('synthetic-UserManagement').waitFor();
  });

  await check('Clicking a search result retains focus on the search control', 375, '/', async page => {
    const input = page.getByRole('combobox', { name: 'Find an Admin page or setting' });
    await input.fill('PTO');
    await page.getByRole('option', { name: /PTO Policies/ }).click();
    await page.getByTestId('synthetic-PTOManagement').waitFor();
    assert.equal(await input.evaluate(node => document.activeElement === node), true, 'Search input receives focus after clicked result disappears');
    assert.equal(await input.inputValue(), '');
  });

  await check('Search arrows highlight and Enter opens the selected result without losing input focus', 375, '/', async page => {
    const input = page.getByRole('combobox', { name: 'Find an Admin page or setting' });
    await input.fill('time');
    const rows = page.locator('[aria-label="Admin search results"] button');
    assert.ok(await rows.count() > 1, 'Fixture needs several matching settings');
    await input.press('ArrowDown');
    assert.equal(await rows.nth(0).getAttribute('data-admin-search-active'), 'true');
    await input.press('ArrowDown');
    assert.equal(await rows.nth(1).getAttribute('data-admin-search-active'), 'true');
    assert.equal(await input.evaluate(node => document.activeElement === node), true);
    assert.match(await page.getByRole('status').first().innerText(), /Selected .*2 of/);
    const expected = (await import('../src/components/admin/adminTabNavigation.js')).searchAdminSettings('time', true)[1];
    await input.press('Enter');
    assert.equal(await input.inputValue(), '');
    assert.equal(await input.evaluate(node => document.activeElement === node), true);
    assert.equal(new URL(page.url()).searchParams.get('tab'), expected.tab);
    assert.equal(new URL(page.url()).searchParams.get('subtab'), expected.subtab || null);
  });

  await check('Search reverse arrows wrap; editing and Escape reset the highlighted result', 320, '/', async page => {
    const input = page.getByRole('combobox', { name: 'Find an Admin page or setting' });
    await input.fill('time');
    const rows = page.locator('[aria-label="Admin search results"] button');
    const count = await rows.count();
    assert.ok(count > 1);
    await input.press('ArrowUp');
    assert.equal(await rows.nth(count - 1).getAttribute('data-admin-search-active'), 'true');
    const visible = await page.evaluate(() => {
      const item = document.querySelector('[data-admin-search-active="true"]')?.getBoundingClientRect();
      const list = document.querySelector('[aria-label="Admin search results"] .overflow-y-auto')?.getBoundingClientRect();
      return Boolean(item && list && item.top >= list.top - 2 && item.bottom <= list.bottom + 2);
    });
    assert.equal(visible, true, 'Keyboard selection scrolls into visible results');
    await input.press('ArrowDown');
    assert.equal(await rows.nth(0).getAttribute('data-admin-search-active'), 'true');
    await input.fill('timecl');
    assert.equal(await page.locator('[data-admin-search-active="true"]').count(), 0);
    await input.fill('time');
    await input.press('ArrowDown');
    await input.press('Escape');
    assert.equal(await input.inputValue(), '');
    await input.fill('nonexistent-admin-category-123');
    await input.press('ArrowDown');
    assert.equal(await page.locator('[data-admin-search-active="true"]').count(), 0);
    await input.press('Enter');
    assert.equal(new URL(page.url()).searchParams.has('tab'), false);
  });

  await check('Screen reader combobox points to the highlighted option and retains input focus', 375, '/', async page => {
    const input = page.getByRole('combobox', { name: 'Find an Admin page or setting' });
    assert.equal(await input.getAttribute('aria-expanded'), 'false');
    assert.equal(await input.getAttribute('aria-activedescendant'), null);
    await input.fill('time');
    const listbox = page.getByRole('listbox', { name: 'Matching Admin settings' });
    const options = listbox.getByRole('option');
    assert.ok(await options.count() > 1);
    assert.equal(await input.getAttribute('aria-expanded'), 'true');
    assert.equal(await input.getAttribute('aria-controls'), await listbox.getAttribute('id'));
    assert.equal(await input.getAttribute('aria-activedescendant'), null);
    await input.press('ArrowDown');
    const firstOptionId = await options.nth(0).getAttribute('id');
    assert.equal(await input.getAttribute('aria-activedescendant'), firstOptionId);
    assert.equal(await options.nth(0).getAttribute('aria-selected'), 'true');
    assert.equal(await options.nth(1).getAttribute('aria-selected'), 'false');
    assert.equal(await input.evaluate(node => document.activeElement === node), true);
    await input.press('ArrowDown');
    assert.equal(await input.getAttribute('aria-activedescendant'), await options.nth(1).getAttribute('id'));
    assert.equal(await options.nth(0).getAttribute('aria-selected'), 'false');
    assert.equal(await options.nth(1).getAttribute('aria-selected'), 'true');
    await input.press('Enter');
    assert.equal(await input.getAttribute('aria-expanded'), 'false');
    assert.equal(await input.getAttribute('aria-controls'), null);
    assert.equal(await input.getAttribute('aria-activedescendant'), null);
  });

  await check('Screen reader search attributes reset after no matches or Escape', 320, '/', async page => {
    const input = page.getByRole('combobox', { name: 'Find an Admin page or setting' });
    await input.fill('time');
    await input.press('ArrowUp');
    assert.ok(await input.getAttribute('aria-activedescendant'));
    await input.fill('not-a-real-admin-setting-9999');
    assert.equal(await input.getAttribute('aria-expanded'), 'false');
    assert.equal(await input.getAttribute('aria-controls'), null);
    assert.equal(await input.getAttribute('aria-activedescendant'), null);
    assert.equal(await page.getByRole('listbox').count(), 0);
    await input.fill('pto');
    const listbox = page.getByRole('listbox');
    assert.equal(await input.getAttribute('aria-expanded'), 'true');
    assert.equal(await input.getAttribute('aria-controls'), await listbox.getAttribute('id'));
    await input.press('Escape');
    assert.equal(await input.getAttribute('aria-expanded'), 'false');
    assert.equal(await input.getAttribute('aria-controls'), null);
    assert.equal(await input.getAttribute('aria-activedescendant'), null);
    assert.equal(await input.evaluate(node => document.activeElement === node), true);
  });

  await check('Returning to Admin restores the most recent nested tab and direct links win', 375, '/?user=persistence-a', async page => {
    const search = page.getByRole('combobox', { name: 'Find an Admin page or setting' });
    await search.fill('PTO');
    await search.press('Enter');
    await page.getByTestId('synthetic-PTOManagement').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('subtab'), 'pto');

    await page.goto(origin+'/?user=persistence-a', { waitUntil: 'networkidle' });
    await page.getByTestId('synthetic-PTOManagement').waitFor();
    assert.equal(new URL(page.url()).searchParams.has('tab'), false, 'Restoration need not rewrite a direct URL');
    assert.equal(await page.getByRole('tab', { name: 'PTO Policies' }).getAttribute('data-state'), 'active');
    assert.equal(await page.getByRole('group', { name: 'Admin navigation categories' }).getByRole('button', { name: 'People' }).getAttribute('aria-pressed'), 'true');

    await page.goto(origin+'/?user=persistence-a&tab=backend&subtab=monitoring', { waitUntil: 'networkidle' });
    await page.getByTestId('synthetic-JurisdictionMonitoringSettings').waitFor();
    await page.goto(origin+'/?user=persistence-a', { waitUntil: 'networkidle' });
    await page.getByTestId('synthetic-JurisdictionMonitoringSettings').waitFor();

    await page.goto(origin+'/?user=persistence-a&tab=users', { waitUntil: 'networkidle' });
    await page.getByTestId('synthetic-UserManagement').waitFor();
    assert.equal(await page.getByTestId('synthetic-JurisdictionMonitoringSettings').count(), 0);
    await page.goto(origin+'/?user=persistence-a', { waitUntil: 'networkidle' });
    await page.getByTestId('synthetic-UserManagement').waitFor();
  });

  await check('Saved Admin navigation never crosses user identities', 375, '/?user=persistence-isolation-a&tab=smartsheet', async page => {
    await page.getByTestId('synthetic-SmartsheetSyncSettings').waitFor();
    await page.goto(origin+'/?user=persistence-isolation-b', { waitUntil: 'networkidle' });
    assert.equal(await page.getByRole('group', { name: 'Admin navigation categories' }).getByRole('button', { name: 'Workflow' }).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByTestId('synthetic-SmartsheetSyncSettings').count(), 0);
    await page.goto(origin+'/?user=persistence-isolation-a', { waitUntil: 'networkidle' });
    await page.getByTestId('synthetic-SmartsheetSyncSettings').waitFor();
  });

  await check('Role downgrade hides and clears previously saved restricted destinations', 375, '/?user=persistence-downgrade&tab=backend&subtab=monitoring', async page => {
    await page.getByTestId('synthetic-JurisdictionMonitoringSettings').waitFor();
    await page.goto(origin+'/?user=persistence-downgrade&role=basic', { waitUntil: 'networkidle' });
    await page.getByRole('search', { name: 'Search Admin pages and settings' }).waitFor();
    assert.equal(await page.getByRole('tab', { name: 'Backend Functions' }).count(), 0);
    assert.equal(await page.getByRole('group', { name: 'Admin navigation categories' }).getByRole('button', { name: 'System' }).count(), 0);
    assert.equal(await page.getByTestId('synthetic-JurisdictionMonitoringSettings').count(), 0);

    await page.goto(origin+'/?user=persistence-downgrade&role=basic&tab=backend&subtab=monitoring', { waitUntil: 'networkidle' });
    assert.equal(await page.getByRole('tab', { name: 'Backend Functions' }).count(), 0);
    assert.equal(await page.getByTestId('synthetic-JurisdictionMonitoringSettings').count(), 0);
    await page.goto(origin+'/?user=persistence-downgrade', { waitUntil: 'networkidle' });
    assert.equal(await page.getByRole('group', { name: 'Admin navigation categories' }).getByRole('button', { name: 'Workflow' }).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByTestId('synthetic-JurisdictionMonitoringSettings').count(), 0);
  });

  await check('Nested Backend panel render failure is isolated, retryable and does not reveal exception', 375, '/?tab=backend&subtab=client_trash', async page => {
    await page.getByTestId('synthetic-ProjectTrash').waitFor();
    await page.evaluate(() => { window.__adminPanelFailures = ['BackupManager']; });
    await page.getByRole('tab', { name: 'Data Backup' }).click();
    const failure = page.getByRole('alert', { name: 'Data Backup panel failed' });
    await failure.waitFor();
    assert.match(await failure.innerText(), /couldn't load/);
    assert.equal((await failure.innerText()).includes('synthetic-private-panel-error'), false,
      'No raw error details or credentials appear in the fallback');
    assert.equal(await page.getByRole('group', { name: 'Admin navigation categories' }).isVisible(), true);
    await failure.getByRole('button', { name: 'Retry panel' }).click();
    await failure.waitFor();
    assert.equal(await failure.getByRole('button', { name: 'Retry panel' }).count(), 1,
      'A repeat failure still gives a recoverable fallback');
    assert.equal(await failure.getByRole('button', { name: 'Retry panel' })
      .evaluate(button => document.activeElement === button), true,
      'A failed retry must leave keyboard focus on the live retry control');
    await page.getByRole('tab', { name: 'Client Trash' }).click();
    await page.getByTestId('synthetic-ProjectTrash').waitFor();
    await page.getByRole('tab', { name: 'Data Backup' }).click();
    await failure.waitFor();
    await page.evaluate(() => { window.__adminPanelFailures = []; });
    const urlBeforeRetry = new URL(page.url()).search;
    const draftSearch = page.getByRole('combobox', { name: 'Find an Admin page or setting' });
    await draftSearch.fill('unsubmitted search draft');
    await failure.getByRole('button', { name: 'Retry panel' }).click();
    await page.getByTestId('synthetic-BackupManager').waitFor();
    assert.equal(await failure.count(), 0);
    assert.equal(await page.getByRole('tab', { name: 'Data Backup' }).evaluate(
      tab => document.activeElement === tab), true,
      'Successful recovery moves focus from the vanished retry button to the selected nested tab');
    assert.equal(await draftSearch.inputValue(), 'unsubmitted search draft',
      'Retry must preserve independent React input state');
    assert.equal(new URL(page.url()).search, urlBeforeRetry,
      'Retry must not rewrite the selected Admin URL or nested subtab');
    assert.equal(await page.getByRole('tab', { name: 'Client Trash' }).getAttribute('data-state'), 'inactive');
    assert.equal(await page.evaluate(() => (window.__adminEditUpdateCalls || []).length), 0);
  }, { allowSyntheticPanelError: true });

  await check('Failed Users panel does not block access to other main Admin categories', 320, '/?tab=calendar', async page => {
    await page.getByTestId('synthetic-AdminCalendarSettings').waitFor();
    await page.evaluate(() => { window.__adminPanelFailures = ['UserManagement']; });
    await page.getByRole('group', { name: 'Admin navigation categories' }).getByRole('button', { name: 'People' }).click();
    const failure = page.getByRole('alert', { name: 'Users panel failed' });
    await failure.waitFor();
    await page.getByRole('group', { name: 'Admin navigation categories' }).getByRole('button', { name: 'Integrations' }).click();
    await page.getByTestId('synthetic-SmartsheetSyncSettings').waitFor();
    assert.equal(await failure.count(), 0);
    await page.getByRole('group', { name: 'Admin navigation categories' }).getByRole('button', { name: 'People' }).click();
    await failure.waitFor();
    await page.evaluate(() => { window.__adminPanelFailures = []; });
    const selectedUrl = new URL(page.url()).search;
    await failure.getByRole('button', { name: 'Retry panel' }).click();
    await page.getByTestId('synthetic-UserManagement').waitFor();
    assert.equal(await page.getByRole('tab', { name: 'Users' })
      .evaluate(tab => document.activeElement === tab), true,
      'A successful main-panel retry must restore focus to its own active tab');
    assert.equal(new URL(page.url()).search, selectedUrl,
      'Main-panel recovery must leave the selected navigation unchanged');
  }, { allowSyntheticPanelError: true });

  await check('Failed automation read shows retry, not an empty rule list or editable controls', 375,
    '/?tab=automations&automation_read_fail=1', async page => {
      const failure = page.getByRole('alert', { name: 'Automation rules unavailable' });
      await failure.waitFor();
      assert.match(await failure.innerText(), /could not be loaded/);
      assert.equal((await failure.innerText()).includes('synthetic-private-automation-read-error'), false);
      assert.equal(await page.getByText('No Automations').count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Create First Automation' }).count(), 0);
      assert.equal(await page.getByRole('button', { name: 'New Automation' }).isDisabled(), true);
      assert.equal(await page.getByText('Total Automations').count(), 0, 'Do not present unverified zero counts');
      const attemptCount = await page.evaluate(() => window.__adminAutomationReadAttempts);
      await failure.getByRole('button', { name: 'Retry loading rules' }).click();
      await failure.waitFor();
      assert.ok(await page.evaluate(() => window.__adminAutomationReadAttempts) > attemptCount);
      assert.equal(await page.getByText('No Automations').count(), 0);
      await page.getByRole('group', { name: 'Admin navigation categories' })
        .getByRole('button', { name: 'People' }).click();
      await page.getByTestId('synthetic-UserManagement').waitFor();
      await page.getByRole('group', { name: 'Admin navigation categories' })
        .getByRole('button', { name: 'Workflow' }).click();
      await failure.waitFor();
      await page.evaluate(() => { window.__adminAutomationFailure = false; });
      await failure.getByRole('button', { name: 'Retry loading rules' }).click();
      await page.getByText('No Automations').waitFor();
      assert.equal(await failure.count(), 0);
      assert.equal(await page.getByRole('button', { name: 'New Automation' }).isEnabled(), true);
    });

  await check('Successful automation retry distinguishes actual rules from a failed read', 768,
    '/?tab=automations&automation_rows=1&automation_read_fail=1', async page => {
      const failure = page.getByRole('alert', { name: 'Automation rules unavailable' });
      await failure.waitFor();
      assert.equal(await page.getByText('Synthetic rule').count(), 0);
      assert.equal(await page.getByText('No Automations').count(), 0);
      await page.evaluate(() => { window.__adminAutomationFailure = false; });
      await failure.getByRole('button', { name: 'Retry loading rules' }).click();
      await page.getByText('Synthetic rule').waitFor();
      assert.equal(await page.getByText('Total Automations').count(), 1);
      assert.equal(await failure.count(), 0);
      assert.equal(await page.getByRole('button', { name: 'New Automation' }).isEnabled(), true);
    });

  await check('Email Groups read failure blocks edits, explains error and recovers only after verified retry',
    375, '/?tab=automations&email_manager_fail=1&email_group_rows=1', async page => {
      const unavailable = page.getByRole('alert', { name: 'Email groups unavailable' });
      await unavailable.waitFor();
      assert.equal(await page.getByText('No email groups yet').count(), 0);
      assert.equal(await page.getByRole('button', { name: 'New Group' }).isDisabled(), true);
      assert.equal(await page.getByText('Synthetic Email Group').count(), 0);
      assert.ok(!(await unavailable.innerText()).includes('synthetic-private-email-manager-read-error'));
      const before = await page.evaluate(() => window.__adminEmailManagerAttempts);
      await unavailable.getByRole('button', { name: 'Retry loading groups' }).click();
      await unavailable.waitFor();
      assert.ok(await page.evaluate(() => window.__adminEmailManagerAttempts) > before);
      await page.evaluate(() => { window.__adminEmailManagerFailure = false; });
      await unavailable.getByRole('button', { name: 'Retry loading groups' }).click();
      await page.getByText('Synthetic Email Group').waitFor();
      assert.equal(await unavailable.count(), 0);
      assert.equal(await page.getByRole('button', { name: 'New Group' }).isEnabled(), true);
      assert.equal(await page.getByRole('group', { name: 'Admin navigation categories' }).isVisible(), true);
    });

  await check('Automations group choices fail independently and retry without enabling unverified editing',
    375, '/?tab=automations&email_parent_fail=1&automation_rows=1', async page => {
      const unavailable = page.getByRole('alert', { name: 'Automation email groups unavailable' });
      await unavailable.waitFor();
      assert.equal(await page.getByRole('button', { name: 'New Automation' }).isDisabled(), true);
      assert.equal(await page.getByRole('button', { name: 'New Group' }).isEnabled(), true,
        'Independent Email Groups manager remains operable');
      const before = await page.evaluate(() => window.__adminEmailChoicesAttempts);
      await unavailable.getByRole('button', { name: 'Retry group choices' }).click();
      await unavailable.waitFor();
      assert.ok(await page.evaluate(() => window.__adminEmailChoicesAttempts) > before);
      await page.evaluate(() => { window.__adminEmailChoicesFailure = false; });
      await unavailable.getByRole('button', { name: 'Retry group choices' }).click();
      await unavailable.waitFor({ state: 'detached' });
      assert.equal(await page.getByRole('button', { name: 'New Automation' }).isEnabled(), true);
      await page.getByRole('button', { name: 'New Automation' }).click();
      const editor = page.getByRole('dialog', { name: /Create Automation/ });
      await editor.waitFor();
      await editor.getByRole('button', { name: 'Discard draft' }).click();
      assert.equal(await page.getByRole('button', { name: 'New Group' }).isEnabled(), true);
    });

  await check('Automation draft resumes after a panel crash and retry without any save', 375,
    '/?tab=automations', async page => {
      await page.getByRole('button',{name:'New Automation'}).click();
      const editor=page.getByRole('dialog',{name:/Create Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Unsent synthetic automation');
      await page.keyboard.press('Escape');
      await editor.waitFor({state:'detached'});
      await page.getByRole('status',{name:'Unsaved Automation draft'}).waitFor();
      await page.getByRole('group',{name:'Admin navigation categories'}).getByRole('button',{name:'People'}).click();
      await page.evaluate(()=>{window.__adminPanelFailures=['GmailConnector'];});
      await page.getByRole('group',{name:'Admin navigation categories'}).getByRole('button',{name:'Workflow'}).click();
      const failed=page.getByRole('alert',{name:'Automations panel failed'});
      await failed.waitFor();
      await page.evaluate(()=>{window.__adminPanelFailures=[];});
      await failed.getByRole('button',{name:'Retry panel'}).click();
      const prompt=page.getByRole('status',{name:'Unsaved Automation draft'});
      await prompt.waitFor();
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length||0),0);
      await prompt.getByRole('button',{name:'Resume Automation draft'}).click();
      await editor.waitFor();
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'Unsent synthetic automation');
      await page.keyboard.press('Escape');
      await prompt.waitFor();
      await prompt.getByRole('button',{name:'Discard Automation draft'}).click();
      assert.equal(await prompt.count(),0);
      await page.getByRole('button',{name:'New Automation'}).click();
      await editor.waitFor();
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'');
      await editor.getByRole('button',{name:'Discard draft'}).click();
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length||0),0);
    }, {allowSyntheticPanelError:true});

  await check('Automation new/edit never overwrite a parked unsaved draft', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.getByRole('button',{name:'New Automation'}).click();
      const editor=page.getByRole('dialog',{name:/Create Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Protected synthetic draft');
      await page.keyboard.press('Escape');
      await editor.waitFor({state:'detached'});
      await page.getByRole('button',{name:'New Automation'}).click();
      await editor.waitFor();
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'Protected synthetic draft');
      await page.keyboard.press('Escape');
      await page.getByRole('status',{name:'Unsaved Automation draft'}).waitFor();
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      await editor.waitFor();
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'Protected synthetic draft');
      await editor.getByRole('button',{name:'Discard draft'}).click();
      assert.equal(await page.getByRole('status',{name:'Unsaved Automation draft'}).count(),0);
    });

  await check('Automation concurrent double Save dispatches one synthetic update', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{window.__adminAutomationAllowSyntheticWrite=true;window.__adminAutomationHoldWrite=true;});
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Updated synthetic rule');
      const save=editor.getByRole('button',{name:'Update Automation'});
      await save.evaluate(button=>{button.click();button.click();});
      await page.waitForFunction(()=>!!window.__adminAutomationPendingWrite);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls.length),1);
      assert.equal(await editor.getByRole('button',{name:'Saving...'}).isDisabled(),true);
      await page.evaluate(()=>{window.__adminAutomationPendingWrite();});
      await editor.waitFor({state:'detached'});
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls.length),1);
      assert.equal(await page.getByRole('status',{name:'Unsaved Automation draft'}).count(),0);
    });

  await check('Delayed confirmed Automation create receipt dispatches only one write', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationHoldWrite=true;
      });
      await page.getByRole('button',{name:'Duplicate Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Create Automation/});
      const save=editor.getByRole('button',{name:'Create Automation'});
      await save.evaluate(button=>{button.click();button.click();});
      await page.waitForFunction(()=>!!window.__adminAutomationPendingWrite);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
      assert.equal(await editor.getByRole('button',{name:'Saving...'}).isDisabled(),true);
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').isDisabled(),true,
        'Changes cannot be typed after the submitted create snapshot while its receipt is pending');
      await page.evaluate(()=>window.__adminAutomationPendingWrite());
      await editor.waitFor({state:'detached'});
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
      assert.equal(await page.getByRole('alert',{name:'Automation save outcome requires review'}).count(),0);
    });

  await check('Recovered delayed create receipt retains draft until matching read-only review', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationCreateReceiptStatus='recovered';
        window.__adminAutomationHoldWrite=true;
      });
      await page.getByRole('button',{name:'Duplicate Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Create Automation/});
      const attempted=await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue();
      await editor.getByRole('button',{name:'Create Automation'}).click();
      await page.waitForFunction(()=>!!window.__adminAutomationPendingWrite);
      await page.evaluate(()=>window.__adminAutomationPendingWrite());
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.getByText(/server located a rule after processing/).waitFor();
      assert.equal(await editor.getByRole('button',{name:'Create Automation'}).isDisabled(),true);
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),attempted);
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
      await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).click();
      await editor.waitFor({state:'detached'});
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
    });

  await check('Existing-name create collision is never treated as a confirmed new rule', 320,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationCreateReceiptStatus='existing';
        window.__adminAutomationCreateWinnerDifferent=true;
      });
      await page.getByRole('button',{name:'Duplicate Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Create Automation/});
      const draft=await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue();
      await editor.getByRole('button',{name:'Create Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.getByText(/rule already used this name/).waitFor();
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/values differ from the attempted save/).waitFor();
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),draft);
      assert.equal(await editor.getByRole('button',{name:'Create Automation'}).isDisabled(),true);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
    });

  await check('Concurrent canonical create winner is flagged for read-only review', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationCreateReceiptStatus='concurrent_duplicate_discarded';
        window.__adminAutomationCreateWinnerDifferent=true;
      });
      await page.getByRole('button',{name:'Duplicate Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Create Automation/});
      await editor.getByRole('button',{name:'Create Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.getByText(/Concurrent creation left a different rule/).waitFor();
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/values differ from the attempted save/).waitFor();
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
      assert.equal(await editor.getByRole('button',{name:'Create Automation'}).isDisabled(),true);
    });

  await check('Missing create receipt version blocks save despite a found rule', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationCreateReceiptStatus='unversioned_created';
      });
      await page.getByRole('button',{name:'Duplicate Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Create Automation/});
      await editor.getByRole('button',{name:'Create Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      assert.equal(await editor.getByRole('button',{name:'Create Automation'}).isDisabled(),true);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
    });

  await check('Lost create receipt with empty verification remains blocked and preserves draft', 320,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationSimulateLostReceipt=true;
        window.__adminAutomationVerifyAbsent=true;
      });
      await page.getByRole('button',{name:'Duplicate Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Create Automation/});
      const original=await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue();
      await editor.getByRole('button',{name:'Create Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/No matching rule was found/).waitFor();
      assert.equal(await editor.getByRole('button',{name:'Create Automation'}).isDisabled(),true);
      await editor.getByRole('button',{name:'Close editor'}).click();
      const parked=page.getByRole('status',{name:'Unsaved Automation draft'});
      await parked.waitFor();
      await parked.getByRole('button',{name:'Resume Automation draft'}).click();
      await editor.waitFor();
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),original);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
    });

  await check('Late create receipt cannot close or overwrite a replacement Admin session', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationHoldWrite=true;
      });
      await page.getByRole('button',{name:'Duplicate Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Create Automation/});
      await editor.getByRole('button',{name:'Create Automation'}).click();
      await page.waitForFunction(()=>!!window.__adminAutomationPendingWrite);
      await page.evaluate(()=>{
        window.__adminSyntheticSessionToken='synthetic-new';
        window.dispatchEvent(new Event('admin-synthetic-session-change'));
      });
      await editor.waitFor({state:'detached'});
      await page.evaluate(()=>window.__adminAutomationPendingWrite());
      await page.waitForTimeout(75);
      assert.equal(await page.getByRole('alert',{name:'Automation save outcome requires review'}).count(),0);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
      await page.getByRole('button',{name:'New Automation'}).click();
      const next=page.getByRole('dialog',{name:/Create Automation/});
      await next.waitFor();
      assert.equal(await next.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'');
      await next.getByRole('button',{name:'Discard draft'}).click();
    });

  await check('Uncertain Automation update has read-only matching review and no duplicate save', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationSimulateLostReceipt=true;
      });
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Updated synthetic rule');
      await editor.getByRole('button',{name:'Update Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      assert.equal(await editor.getByRole('button',{name:'Update Automation'}).isDisabled(),true);
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'Updated synthetic rule');
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
      const before=await page.evaluate(()=>window.__adminAutomationVerifyReadCount||0);
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      assert.equal(await page.evaluate(()=>window.__adminAutomationVerifyReadCount),before+1);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
      await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).click();
      await editor.waitFor({state:'detached'});
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
      assert.equal(await page.getByRole('alert',{name:'Automation save outcome requires review'}).count(),0);
    });

  await check('Failed or absent read leaves uncertain Automation save fenced until explicit discard', 320,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationSimulateLostReceipt=true;
      });
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Review pending synthetic');
      await editor.getByRole('button',{name:'Update Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      await page.evaluate(()=>{window.__adminAutomationVerifyFail=true;});
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/rule list could not be verified/).waitFor();
      assert.equal(await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).count(),0);
      await page.evaluate(()=>{window.__adminAutomationVerifyFail=false;window.__adminAutomationVerifyAbsent=true;});
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/No matching rule was found/).waitFor();
      assert.equal(await editor.getByRole('button',{name:'Update Automation'}).isDisabled(),true);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
      await editor.getByRole('button',{name:'Close editor'}).click();
      await editor.waitFor({state:'detached'});
      const parked=page.getByRole('status',{name:'Unsaved Automation draft'});
      await parked.waitFor();
      assert.equal(await parked.getByRole('button',{name:'Discard Automation draft'}).isDisabled(),true);
      await parked.getByRole('button',{name:'Resume Automation draft'}).click();
      await editor.waitFor();
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'Review pending synthetic');
      await editor.getByRole('alert',{name:'Automation save outcome requires review'})
        .getByRole('button',{name:'Acknowledge and discard this draft'}).click();
      await editor.waitFor({state:'detached'});
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
    });

  await check('Changed Automation version blocks stale acknowledgment without losing the draft', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{window.__adminAutomationAllowSyntheticWrite=true;window.__adminAutomationSimulateLostReceipt=true;});
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Stale snapshot synthetic');
      await editor.getByRole('button',{name:'Update Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      await page.evaluate(()=>{
        window.__adminAutomationAckOverrideRows=[{...window.__adminAutomationSavedSnapshot,updated_date:'newer-version'}];
      });
      const ack=warning.getByRole('button',{name:'Acknowledge and discard this draft'});
      await ack.click();
      await warning.getByText(/reviewed rule changed before acknowledgment/).waitFor();
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'Stale snapshot synthetic');
      assert.equal(await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).count(),0);
      assert.equal(await page.evaluate(()=>window.__adminAutomationAckReadCount),1);
      await page.evaluate(()=>{
        window.__adminAutomationSavedSnapshot={...window.__adminAutomationSavedSnapshot,updated_date:'newer-version'};
        delete window.__adminAutomationAckOverrideRows;
      });
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).click();
      await editor.waitFor({state:'detached'});
      assert.equal(await page.evaluate(()=>window.__adminAutomationAckReadCount),2);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
    });

  await check('New duplicate Automation blocks stale create acknowledgment', 320,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationCreateReceiptStatus='recovered';
      });
      await page.getByRole('button',{name:'Duplicate Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Create Automation/});
      await editor.getByRole('button',{name:'Create Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      await page.evaluate(()=>{
        const original=window.__adminAutomationSavedSnapshot;
        window.__adminAutomationAckOverrideRows=[original,{...original,id:'synthetic-concurrent-duplicate',updated_date:'v2'}];
      });
      await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).click();
      await warning.getByText(/reviewed rule changed before acknowledgment/).waitFor();
      assert.equal(await editor.getByRole('button',{name:'Create Automation'}).isDisabled(),true);
      await page.evaluate(()=>{
        window.__adminAutomationVerifyOverrideRows=window.__adminAutomationAckOverrideRows;
      });
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/Multiple possible matches exist/).waitFor();
      await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).click();
      await editor.waitFor({state:'detached'});
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls.length),1);
    });

  await check('Failed acknowledgment read requires fresh review and never resends Automation', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{window.__adminAutomationAllowSyntheticWrite=true;window.__adminAutomationSimulateLostReceipt=true;});
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Recheck error synthetic');
      await editor.getByRole('button',{name:'Update Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      await page.evaluate(()=>{window.__adminAutomationAckFail=true;});
      await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).click();
      await warning.getByText(/rule list could not be verified/).waitFor();
      assert.equal(await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).count(),0);
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'Recheck error synthetic');
      await page.evaluate(()=>{window.__adminAutomationAckFail=false;});
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).click();
      await editor.waitFor({state:'detached'});
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls.length),1);
    });

  await check('Post-review Automation draft edits cannot be discarded by stale acknowledgment', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{window.__adminAutomationAllowSyntheticWrite=true;window.__adminAutomationSimulateLostReceipt=true;});
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Submitted synthetic');
      await editor.getByRole('button',{name:'Update Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Unsent revised synthetic');
      await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).click();
      await warning.getByText(/draft changed during review/).waitFor();
      assert.equal(await page.evaluate(()=>window.__adminAutomationAckReadCount||0),0);
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'Unsent revised synthetic');
      assert.equal(await editor.getByRole('button',{name:'Update Automation'}).isDisabled(),true);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls.length),1);
    });

  await check('Late acknowledgment read cannot discard next Admin session draft', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationSimulateLostReceipt=true;
        window.__adminAutomationAckHold=true;
      });
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Old user synthetic');
      await editor.getByRole('button',{name:'Update Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      const ack=warning.getByRole('button',{name:'Acknowledge and discard this draft'});
      await ack.evaluate(button=>{button.click();button.click();});
      await page.waitForFunction(()=>!!window.__adminAutomationAckRelease);
      assert.equal(await page.evaluate(()=>window.__adminAutomationAckReadCount),1);
      await page.evaluate(()=>{
        window.__adminSyntheticSessionToken='synthetic-new';
        window.dispatchEvent(new Event('admin-synthetic-session-change'));
      });
      await editor.waitFor({state:'detached'});
      await page.evaluate(()=>window.__adminAutomationAckRelease());
      await page.waitForTimeout(90);
      assert.equal(await page.getByRole('alert',{name:'Automation save outcome requires review'}).count(),0);
      await page.getByRole('button',{name:'New Automation'}).click();
      const next=page.getByRole('dialog',{name:/Create Automation/});
      await next.waitFor();
      assert.equal(await next.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'');
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls.length),1);
      await next.getByRole('button',{name:'Discard draft'}).click();
    });

  await check('Timed-out Automation verification unlocks a fresh read and ignores the late old result', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1&automation_timeout=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationSimulateLostReceipt=true;
        window.__adminAutomationVerifyHold=true;
      });
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Synthetic interrupted verification');
      await editor.getByRole('button',{name:'Update Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      const verify=warning.getByRole('button',{name:'Verify save status (read-only)'});
      await verify.click();
      await page.waitForFunction(()=>!!window.__adminAutomationVerifyRelease);
      await warning.getByText(/read-only check timed out/).waitFor();
      assert.equal(await verify.isEnabled(),true);
      assert.equal(await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).count(),0);
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),
        'Synthetic interrupted verification');
      await page.evaluate(()=>{
        window.__adminAutomationOldVerifyRelease=window.__adminAutomationVerifyRelease;
        window.__adminAutomationVerifyHold=false;
      });
      await verify.click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      assert.equal(await page.evaluate(()=>window.__adminAutomationVerifyReadCount),2);
      await page.evaluate(()=>window.__adminAutomationOldVerifyRelease());
      await page.waitForTimeout(80);
      assert.equal(await warning.getByText(/A current rule matches the attempted values/).count(),1);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
      await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).click();
      await editor.waitFor({state:'detached'});
      assert.equal(await page.evaluate(()=>window.__adminAutomationAckReadCount),1);
    });

  await check('Timed-out Automation acknowledgment requires new verification and rejects the late response', 320,
    '/?tab=automations&automation_rows=1&automation_editable=1&automation_timeout=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationSimulateLostReceipt=true;
        window.__adminAutomationAckHold=true;
      });
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Synthetic interrupted acknowledgment');
      await editor.getByRole('button',{name:'Update Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      const verify=warning.getByRole('button',{name:'Verify save status (read-only)'});
      await verify.click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      const ack=warning.getByRole('button',{name:'Acknowledge and discard this draft'});
      await ack.evaluate(button=>{button.click();button.click();});
      await page.waitForFunction(()=>!!window.__adminAutomationAckRelease);
      assert.equal(await page.evaluate(()=>window.__adminAutomationAckReadCount),1);
      await warning.getByText(/read-only check timed out/).waitFor();
      assert.equal(await ack.count(),0);
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),
        'Synthetic interrupted acknowledgment');
      await page.evaluate(()=>{
        window.__adminAutomationOldAckRelease=window.__adminAutomationAckRelease;
        window.__adminAutomationAckHold=false;
      });
      await verify.click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      await page.evaluate(()=>window.__adminAutomationOldAckRelease());
      await page.waitForTimeout(80);
      assert.equal(await warning.getByText(/A current rule matches the attempted values/).count(),1);
      await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).click();
      await editor.waitFor({state:'detached'});
      assert.equal(await page.evaluate(()=>window.__adminAutomationAckReadCount),2);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
    });

  await check('Repeated Automation read failures retain draft, restore retry focus, and allow safe Admin navigation', 320,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationSimulateLostReceipt=true;
        window.__adminAutomationVerifyFail=true;
      });
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Synthetic retained repeated read failure');
      await editor.getByRole('button',{name:'Update Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      const retry=warning.getByRole('button',{name:'Verify save status (read-only)'});
      for(let index=0;index<2;index++){
        await retry.click();
        await warning.getByText(/rule list could not be verified/).waitFor();
        await page.waitForFunction(()=>document.activeElement?.textContent?.includes('Verify save status (read-only)'));
      }
      const summary=warning.getByRole('status',{name:'Repeated Automation verification failures'});
      await summary.getByText(/2 consecutive read-only checks failed or timed out/).waitFor();
      assert.match(await summary.innerText(),/save verification/);
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'Synthetic retained repeated read failure');
      assert.equal(await editor.getByRole('button',{name:'Update Automation'}).isDisabled(),true);
      await warning.getByRole('button',{name:'Return to Automations (keep draft)'}).click();
      await editor.waitFor({state:'detached'});
      await page.getByRole('status',{name:'Unsaved Automation draft'}).waitFor();
      const group=page.getByRole('group',{name:'Admin navigation categories'});
      await group.getByRole('button',{name:'People'}).click();
      await group.getByRole('button',{name:'Workflow'}).click();
      await page.getByRole('status',{name:'Unsaved Automation draft'}).getByRole('button',{name:'Resume Automation draft'}).click();
      await editor.waitFor();
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'Synthetic retained repeated read failure');
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
      await page.evaluate(()=>{window.__adminAutomationVerifyFail=false;});
      await editor.getByRole('alert',{name:'Automation save outcome requires review'})
        .getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      assert.equal(await summary.count(),0);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
    });

  await check('Recovery focus does not steal typing focus on late failed Automation read', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationSimulateLostReceipt=true;
        window.__adminAutomationVerifyHold=true;
        window.__adminAutomationVerifyFail=true;
      });
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Original before failed review');
      await editor.getByRole('button',{name:'Update Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await page.waitForFunction(()=>!!window.__adminAutomationVerifyRelease);
      const field=editor.getByPlaceholder('e.g., Auto-assign fabrication jobs');
      await field.fill('Unsent typing must retain focus');
      await page.evaluate(()=>{window.__adminAutomationVerifyRelease();});
      await warning.getByText(/rule list could not be verified/).waitFor();
      assert.equal(await field.evaluate(element=>document.activeElement===element),true);
      assert.equal(await field.inputValue(),'Unsent typing must retain focus');
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
      assert.equal(await editor.getByRole('button',{name:'Update Automation'}).isDisabled(),true);
    });

  await check('Late uncertain-save verification cannot affect a replacement Admin session', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationSimulateLostReceipt=true;
        window.__adminAutomationVerifyHold=true;
      });
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Old uncertain update');
      await editor.getByRole('button',{name:'Update Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await page.waitForFunction(()=>!!window.__adminAutomationVerifyRelease);
      await page.evaluate(()=>{
        window.__adminSyntheticSessionToken='synthetic-new';
        window.dispatchEvent(new Event('admin-synthetic-session-change'));
      });
      await editor.waitFor({state:'detached'});
      await page.evaluate(()=>window.__adminAutomationVerifyRelease());
      await page.waitForTimeout(75);
      assert.equal(await page.getByRole('alert',{name:'Automation save outcome requires review'}).count(),0);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls.length),1);
      await page.getByRole('button',{name:'New Automation'}).click();
      const next=page.getByRole('dialog',{name:/Create Automation/});
      await next.waitFor();
      assert.equal(await next.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'');
      await next.getByRole('button',{name:'Discard draft'}).click();
    });

  await check('Stale Automation update completion cannot change the next Admin session', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{window.__adminAutomationAllowSyntheticWrite=true;window.__adminAutomationHoldWrite=true;});
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Old session edit');
      await editor.getByRole('button',{name:'Update Automation'}).click();
      await page.waitForFunction(()=>!!window.__adminAutomationPendingWrite);
      await page.evaluate(()=>{window.__adminSyntheticSessionToken='synthetic-new';window.dispatchEvent(new Event('admin-synthetic-session-change'));});
      await editor.waitFor({state:'detached'});
      await page.evaluate(()=>{window.__adminAutomationPendingWrite();});
      await page.waitForTimeout(75);
      assert.equal(await page.getByRole('status',{name:'Unsaved Automation draft'}).count(),0);
      assert.equal(await page.getByRole('dialog',{name:/Edit Automation/}).count(),0);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls.length),1);
      await page.getByRole('button',{name:'New Automation'}).click();
      const newEditor=page.getByRole('dialog',{name:/Create Automation/});
      await newEditor.waitFor();
      assert.equal(await newEditor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'',
        'A changed Admin session cannot inherit an earlier user\'s hidden draft');
      await newEditor.getByRole('button',{name:'Discard draft'}).click();
    });

  await check('Automation acknowledgment adopts complete verified list and rejects older pending list result', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationSimulateLostReceipt=true;
      });
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Acknowledged recovered Automation');
      await editor.getByRole('button',{name:'Update Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      await editor.getByRole('button',{name:'Close editor'}).click();
      await editor.waitFor({state:'detached'});
      await page.evaluate(()=>{window.__adminAutomationListHold=true;});
      await page.getByRole('button',{name:'Refresh Automation rules (read-only)'}).click();
      await page.waitForFunction(()=>!!window.__adminAutomationListRelease);
      await page.getByRole('status',{name:'Unsaved Automation draft'})
        .getByRole('button',{name:'Resume Automation draft'}).click();
      await editor.waitFor();
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).click();
      await editor.waitFor({state:'detached'});
      await page.getByRole('status',{name:'Automation recovery list verified'}).waitFor();
      await page.getByText('Acknowledged recovered Automation',{exact:true}).waitFor();
      assert.equal(await page.getByText('Synthetic rule',{exact:true}).count(),0);
      await page.evaluate(()=>window.__adminAutomationListRelease());
      await page.waitForTimeout(85);
      assert.equal(await page.getByText('Acknowledged recovered Automation',{exact:true}).count(),1);
      assert.equal(await page.getByText('Synthetic rule',{exact:true}).count(),0);
      assert.equal(await page.getByRole('alert',{name:'Automation rules unavailable'}).count(),0);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
    });

  await check('Acknowledgment of twice-verified missing Automation displays true empty state only', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationSimulateLostReceipt=true;
        window.__adminAutomationVerifyAbsent=true;
      });
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Missing verified synthetic rule');
      await editor.getByRole('button',{name:'Update Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/No matching rule was found/).waitFor();
      await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).click();
      await editor.waitFor({state:'detached'});
      await page.getByRole('status',{name:'Automation recovery list verified'}).waitFor();
      await page.getByRole('heading',{name:'No Automations'}).waitFor();
      assert.equal(await page.getByRole('alert',{name:'Automation rules unavailable'}).count(),0);
      assert.equal(await page.getByText('Synthetic rule',{exact:true}).count(),0);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
    });

  await check('Failed read after Automation acknowledgment hides earlier verified list and recovers safely', 320,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page=>{
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationSimulateLostReceipt=true;
      });
      await page.getByRole('button',{name:'Edit Synthetic rule'}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Verified then reloaded recovered rule');
      await editor.getByRole('button',{name:'Update Automation'}).click();
      const warning=editor.getByRole('alert',{name:'Automation save outcome requires review'});
      await warning.waitFor();
      await warning.getByRole('button',{name:'Verify save status (read-only)'}).click();
      await warning.getByText(/A current rule matches the attempted values/).waitFor();
      await warning.getByRole('button',{name:'Acknowledge and discard this draft'}).click();
      await editor.waitFor({state:'detached'});
      await page.getByRole('status',{name:'Automation recovery list verified'}).waitFor();
      await page.evaluate(()=>{window.__adminAutomationFailure=true;});
      await page.getByRole('button',{name:'Refresh Automation rules (read-only)'}).click();
      const error=page.getByRole('alert',{name:'Automation rules unavailable'});
      await error.waitFor();
      assert.equal(await page.getByRole('status',{name:'Automation recovery list verified'}).count(),0);
      assert.equal(await page.getByRole('heading',{name:'No Automations'}).count(),0);
      assert.equal(await page.getByText('Verified then reloaded recovered rule',{exact:true}).count(),0);
      assert.equal(await page.getByText('Total Automations').count(),0);
      assert.equal(await page.getByRole('button',{name:'New Automation'}).isDisabled(),true);
      await page.evaluate(()=>{
        window.__adminAutomationFailure=false;
        window.__adminAutomationListOverrideRows=[window.__adminAutomationSavedSnapshot];
      });
      await error.getByRole('button',{name:'Retry loading rules'}).click();
      await page.getByText('Verified then reloaded recovered rule',{exact:true}).waitFor();
      assert.equal(await error.count(),0);
      assert.equal(await page.getByRole('status',{name:'Automation recovery list verified'}).count(),0);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls?.length),1);
    });

  await check('User directory read failure is explicit and cannot authorize account changes', 375,
    '/?tab=users&real_users=1&user_rows=1&user_directory_fail=1', async page => {
      const error = page.getByRole('alert', { name: 'User directory unavailable' });
      await error.waitFor();
      assert.match(await error.innerText(), /Team directory could not be loaded/);
      assert.equal((await error.innerText()).includes('synthetic-private-user-directory-error'), false);
      assert.equal(await page.getByText('User count unavailable').count(), 1);
      assert.equal(await page.getByText('No users yet. Invite your first team member above.').count(), 0);
      assert.equal(await page.getByText('Synthetic Directory User').count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Add User' }).isDisabled(), true);
      assert.equal(await page.getByRole('heading', { name: 'Account Deletion Requests' }).isVisible(), true);
      const attempts = await page.evaluate(() => window.__adminUserDirectoryAttempts);
      await error.getByRole('button', { name: 'Retry loading users' }).click();
      await error.waitFor();
      assert.ok(await page.evaluate(() => window.__adminUserDirectoryAttempts) > attempts);
      await page.evaluate(() => { window.__adminUserDirectoryFailure = false; });
      await error.getByRole('button', { name: 'Retry loading users' }).click();
      await page.getByText('Synthetic Directory User').waitFor();
      assert.equal(await error.count(), 0);
      assert.equal(await page.getByText('1 users in your organization').count(), 1);
      assert.equal(await page.getByRole('button', { name: 'Add User' }).isEnabled(), true);
      assert.equal(await page.getByRole('search', { name: 'Search Admin pages and settings' }).isVisible(), true);
    });

  await check('User directory verified-empty state is distinct from an unsuccessful read', 320,
    '/?tab=users&real_users=1&user_directory_fail=1', async page => {
      const error = page.getByRole('alert', { name: 'User directory unavailable' });
      await error.waitFor();
      assert.equal(await page.getByText('No users yet. Invite your first team member above.').count(), 0);
      await page.evaluate(() => { window.__adminUserDirectoryFailure = false; });
      await error.getByRole('button', { name: 'Retry loading users' }).click();
      await page.getByText('No users yet. Invite your first team member above.').waitFor();
      assert.equal(await error.count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Add User' }).isEnabled(), true);
      await page.getByRole('group', { name: 'Admin navigation categories' }).getByRole('button', { name: 'Integrations' }).click();
      await page.getByTestId('synthetic-SmartsheetSyncSettings').waitFor();
    });

  await check('Failed deletion-request read never looks empty or enables review actions', 375,
    '/?tab=users&real_users=1&deletion_read_fail=1&deletion_rows=1', async page => {
      const error = page.getByRole('alert', { name: 'Account deletion requests unavailable' });
      await error.waitFor();
      assert.match(await error.innerText(), /could not be loaded/);
      assert.equal((await error.innerText()).includes('synthetic-private-deletion-request-error'), false);
      assert.equal(await page.getByText('Pending request count unavailable').count(), 1);
      assert.equal(await page.getByText('No account deletion requests have been submitted.').count(), 0);
      assert.equal(await page.getByText('Synthetic Review Request').count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Mark Reviewed' }).count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Review Impact' }).count(), 0);
      const attempts = await page.evaluate(() => window.__adminDeletionListAttempts);
      await error.getByRole('button', { name: 'Retry loading requests' }).click();
      await error.waitFor();
      assert.ok(await page.evaluate(() => window.__adminDeletionListAttempts) > attempts);
      assert.equal(await page.getByText('Synthetic Review Request').count(), 0);
      await page.evaluate(() => { window.__adminDeletionListFailure = false; });
      await error.getByRole('button', { name: 'Retry loading requests' }).click();
      await page.getByText('Synthetic Review Request').waitFor();
      assert.equal(await error.count(), 0);
      assert.equal(await page.getByText('1 pending review').count(), 1);
      assert.equal(await page.getByRole('button', { name: 'Mark Reviewed' }).isEnabled(), true);
      await page.getByRole('button', { name: 'Mark Reviewed' }).click();
      const decision = page.getByRole('alertdialog', { name: /Mark deletion request reviewed/ });
      await decision.waitFor();
      await decision.getByRole('button', { name: 'Back' }).click();
      // Failed refreshing previously verified requests must hide stale decision actions.
      await page.evaluate(() => { window.__adminDeletionListFailure = true; });
      await page.getByRole('button', { name: 'Refresh' }).click();
      await error.waitFor();
      assert.equal(await page.getByRole('button', { name: 'Mark Reviewed' }).count(), 0);
      assert.equal(await page.getByText('Synthetic Review Request').count(), 0);
      assert.equal(await page.getByText('Pending request count unavailable').count(), 1);
      assert.equal(await page.getByRole('button', { name: 'Add User' }).isEnabled(), true,
        'Unrelated verified user directory remains independently available');
    });

  await check('Verified-empty deletion requests display empty state only after successful retry', 320,
    '/?tab=users&real_users=1&deletion_read_fail=1', async page => {
      const error = page.getByRole('alert', { name: 'Account deletion requests unavailable' });
      await error.waitFor();
      assert.equal(await page.getByText('No account deletion requests have been submitted.').count(), 0);
      await page.evaluate(() => { window.__adminDeletionListFailure = false; });
      await error.getByRole('button', { name: 'Retry loading requests' }).click();
      await page.getByText('No account deletion requests have been submitted.').waitFor();
      assert.equal(await error.count(), 0);
      assert.equal(await page.getByText('0 pending review').count(), 1);
      await page.getByRole('group', { name: 'Admin navigation categories' })
        .getByRole('button', { name: 'Integrations' }).click();
      await page.getByTestId('synthetic-SmartsheetSyncSettings').waitFor();
    });

  await check('Failed impact scan displays safe error and manual retry restores read-only report', 375,
    '/?tab=users&real_users=1&deletion_rows=1&impact_fail=1', async page => {
      await page.getByRole('button', { name: 'Review Impact' }).click();
      const dialog = page.getByRole('dialog', { name: /Account Deletion Impact/ });
      await dialog.waitFor();
      const error = dialog.getByRole('alert', { name: 'Account deletion impact unavailable' });
      await error.waitFor();
      assert.match(await error.innerText(), /read-only impact scan could not be verified/);
      assert.equal((await error.innerText()).includes('secret-synthetic-impact-diagnostic'), false);
      assert.equal(await dialog.getByText('Synthetic review verified').count(), 0);
      assert.equal(await dialog.getByRole('button', { name: 'Close' }).first().isEnabled(), true);
      const before = await page.evaluate(() => window.__adminImpactAttempts);
      await error.getByRole('button', { name: 'Retry impact scan' }).click();
      await error.waitFor();
      assert.ok(await page.evaluate(() => window.__adminImpactAttempts) > before);
      await page.evaluate(() => { window.__adminImpactFailure = false; });
      await error.getByRole('button', { name: 'Retry impact scan' }).click();
      await dialog.getByText('Synthetic review verified').waitFor();
      assert.equal(await error.count(), 0);
      assert.equal(await dialog.getByText('Read-only review only.', { exact: false }).count(), 1);
      await dialog.getByRole('button', { name: 'Close' }).first().click();
      await dialog.waitFor({ state: 'detached' });
    });

  await check('Closing a pending impact scan discards its late result', 375,
    '/?tab=users&real_users=1&deletion_rows=1', async page => {
      await page.evaluate(() => { window.__adminImpactDelay = true; });
      await page.getByRole('button', { name: 'Review Impact' }).click();
      const dialog = page.getByRole('dialog', { name: /Account Deletion Impact/ });
      await dialog.waitFor();
      await dialog.getByRole('status').getByText('Reviewing account impact...').waitFor();
      assert.equal(await dialog.getByRole('button', { name: 'Close' }).first().isEnabled(), true);
      await dialog.getByRole('button', { name: 'Close' }).first().click();
      await dialog.waitFor({ state: 'detached' });
      await page.evaluate(() => {
        const pending = window.__adminImpactPending.shift();
        window.__adminImpactDelay = false;
        pending.resolve(pending.report);
      });
      await page.getByRole('button', { name: 'Review Impact' }).click();
      await dialog.getByText('Synthetic review verified').waitFor();
      assert.equal(await dialog.getByRole('alert', { name: 'Account deletion impact unavailable' }).count(), 0);
      await dialog.getByRole('button', { name: 'Close' }).first().click();
    });

  await check('Malformed and cross-account impact results are rejected until a verified retry', 375,
    '/?tab=users&real_users=1&deletion_rows=1&impact_invalid=request', async page => {
      await page.getByRole('button', { name: 'Review Impact' }).click();
      const dialog = page.getByRole('dialog', { name: /Account Deletion Impact/ });
      const error = dialog.getByRole('alert', { name: 'Account deletion impact unavailable' });
      await error.waitFor();
      assert.equal(await dialog.getByText('Synthetic review verified').count(), 0);
      assert.equal(await dialog.getByText('Workflow references').count(), 0);
      const first = await page.evaluate(() => window.__adminImpactAttempts);
      for (const category of ['version', 'target', 'counts', 'partial']) {
        await page.evaluate(value => { window.__adminImpactInvalid = value; }, category);
        await error.getByRole('button', { name: 'Retry impact scan' }).click();
        await error.waitFor();
        assert.equal(await dialog.getByText('Synthetic review verified').count(), 0);
        assert.equal(await dialog.getByText('Workflow references').count(), 0);
      }
      assert.ok(await page.evaluate(() => window.__adminImpactAttempts) >= first + 4);
      await page.evaluate(() => { window.__adminImpactInvalid = false; });
      await error.getByRole('button', { name: 'Retry impact scan' }).click();
      await dialog.getByText('Synthetic review verified').waitFor();
      assert.equal(await error.count(), 0);
      assert.equal(await dialog.getByText('Workflow references').count(), 1);
      await dialog.getByRole('button', { name: 'Close' }).first().click();
      await dialog.waitFor({ state: 'detached' });
    });

  await check('Read-only impact scan shows its scope without fabricated completion percentages', 375,
    '/?tab=users&real_users=1&deletion_rows=1', async page => {
      await page.evaluate(() => { window.__adminImpactDelay = true; });
      await page.getByRole('button', { name: 'Review Impact' }).click();
      const dialog = page.getByRole('dialog', { name: /Account Deletion Impact/ });
      const progress = dialog.getByRole('status', { name: 'Account impact scan in progress' });
      await progress.waitFor();
      const included = progress.getByRole('list', { name: 'Impact checks included' });
      assert.equal(await included.getByRole('listitem').count(), 5);
      for (const label of [
        'User identity and account match',
        'Payroll and timekeeping history',
        'Account state and credentials',
        'Estimator record ownership',
        'Work order, task and calendar references',
      ]) assert.equal(await included.getByText(label).count(), 1);
      assert.match(await progress.innerText(), /Individual completion percentages are unavailable/);
      assert.equal(await dialog.getByText('Synthetic review verified').count(), 0);
      assert.equal(await dialog.getByRole('button', { name: 'Close' }).first().isEnabled(), true);
      await dialog.getByRole('button', { name: 'Close' }).first().click();
      await dialog.waitFor({ state: 'detached' });
      await page.evaluate(() => {
        const pending = window.__adminImpactPending.shift();
        window.__adminImpactDelay = false;
        pending.resolve(pending.report);
      });
      assert.equal(await page.getByRole('dialog', { name: /Account Deletion Impact/ }).count(), 0);
    });

  await check('Stalled impact scan times out, retries safely and rejects the late first response', 375,
    '/?tab=users&real_users=1&deletion_rows=1&impact_timeout=1', async page => {
      await page.evaluate(() => { window.__adminImpactDelay = true; });
      await page.getByRole('button', { name: 'Review Impact' }).click();
      const dialog = page.getByRole('dialog', { name: /Account Deletion Impact/ });
      const error = dialog.getByRole('alert', { name: 'Account deletion impact unavailable' });
      await error.waitFor();
      assert.match(await error.innerText(), /impact scan took too long/i);
      assert.match(await error.innerText(), /Retry is paused/);
      assert.equal(await dialog.getByText('Synthetic review verified').count(), 0);
      const retry = error.getByRole('button', { name: 'Retry impact scan' });
      assert.equal(await retry.isEnabled(), false, 'The original SDK request is still pending');
      assert.equal(await page.evaluate(() => window.__adminImpactAttempts), 1);
      await page.evaluate(() => {
        window.__adminImpactDelay = false;
        const old = window.__adminImpactPending.shift();
        old.report.blockers = ['Stale first scan should not appear'];
        old.resolve(old.report);
      });
      assert.equal(await retry.isEnabled(), false, 'Cooldown remains after the SDK response completes');
      await retry.click({ timeout: 6500 });
      await dialog.getByText('Synthetic review verified').waitFor();
      assert.equal(await error.count(), 0);
      assert.equal(await page.evaluate(() => window.__adminImpactAttempts), 2);
      await page.waitForTimeout(30);
      assert.equal(await dialog.getByText('Stale first scan should not appear').count(), 0);
      assert.equal(await dialog.getByText('Synthetic review verified').count(), 1);
      await dialog.getByRole('button', { name: 'Close' }).first().click();
      await dialog.waitFor({ state: 'detached' });
    });

  await check('Deletion request double-click submits one decision and refreshes verified result', 375,
    '/?tab=users&real_users=1&deletion_rows=1', async page => {
      await page.evaluate(() => { window.__adminDecisionHold = true; });
      await page.getByRole('button', { name: 'Mark Reviewed' }).click();
      const dialog = page.getByRole('alertdialog', { name: /Mark deletion request reviewed/ });
      await dialog.waitFor();
      const confirm = dialog.getByRole('button', { name: 'Mark Reviewed' });
      // Synchronous duplicate activation before React rerender is the risk.
      await confirm.evaluate(button => { button.click(); button.click(); });
      await page.waitForFunction(() => window.__adminDecisionCalls === 1);
      assert.equal(await page.getByRole('button', { name: 'Refresh' }).isEnabled(), false,
        'Refresh remains disabled while resolution is awaiting the response');
      assert.equal(await page.evaluate(() => window.__adminDecisionCalls), 1);
      await page.evaluate(() => {
        window.__adminDecisionHold = false;
        window.__adminDecisionPending();
      });
      await dialog.waitFor({ state: 'detached' });
      await page.getByText('Reviewed — no deletion performed').waitFor();
      assert.equal(await page.getByRole('button', { name: 'Mark Reviewed' }).count(), 0);
      assert.equal(await page.evaluate(() => window.__adminDecisionCalls), 1);
      assert.equal(await page.evaluate(() => window.__adminSyntheticDeletionRow.resolution_source_updated_date),
        '2026-01-01T00:00:00Z');
    });

  await check('Old session resolution cannot refresh or change the newly authenticated request list', 375,
    '/?tab=users&real_users=1&deletion_rows=1', async page => {
      await page.evaluate(() => { window.__adminDecisionHold = true; });
      await page.getByRole('button', { name: 'Mark Reviewed' }).click();
      await page.getByRole('alertdialog', { name: /Mark deletion request reviewed/ })
        .getByRole('button', { name: 'Mark Reviewed' }).click();
      await page.waitForFunction(() => window.__adminDecisionCalls === 1 && !!window.__adminDecisionPending);
      await page.evaluate(() => {
        window.__adminOldDecisionPending = window.__adminDecisionPending;
        window.__adminSyntheticSessionToken = 'synthetic-new';
        window.dispatchEvent(new Event('admin-synthetic-session-change'));
      });
      await page.getByText('New Session Request').waitFor();
      assert.equal(await page.getByText('Synthetic Review Request').count(), 0);
      const readsAfterChange = await page.evaluate(() => window.__adminDeletionListAttempts);
      await page.evaluate(() => { window.__adminOldDecisionPending(); });
      await page.waitForFunction(() => !!window.__adminSyntheticDeletionRow);
      await page.waitForTimeout(30);
      assert.equal(await page.evaluate(() => window.__adminDeletionListAttempts), readsAfterChange,
        'Old mutation completion must not invoke an old-token refresh');
      assert.equal(await page.getByText('New Session Request').count(), 1);
      assert.equal(await page.getByText('1 pending review').count(), 1);
      assert.equal(await page.getByRole('button', { name: 'Refresh' }).isEnabled(), true);
      assert.equal(await page.getByRole('alertdialog').count(), 0);
      assert.equal(await page.evaluate(() => window.__adminSyntheticDeletionRowNew ?? null), null);
    });

  await check('Old session failure cannot overwrite a new decision still saving', 375,
    '/?tab=users&real_users=1&deletion_rows=1', async page => {
      await page.evaluate(() => {
        window.__adminDecisionHold = true;
        window.__adminDecisionReject = true;
      });
      await page.getByRole('button', { name: 'Mark Reviewed' }).click();
      await page.getByRole('alertdialog', { name: /Mark deletion request reviewed/ })
        .getByRole('button', { name: 'Mark Reviewed' }).click();
      await page.waitForFunction(() => window.__adminDecisionCalls === 1 && !!window.__adminDecisionPending);
      await page.evaluate(() => {
        window.__adminOldDecisionPending = window.__adminDecisionPending;
        window.__adminSyntheticSessionToken = 'synthetic-new';
        window.dispatchEvent(new Event('admin-synthetic-session-change'));
      });
      await page.getByText('New Session Request').waitFor();
      await page.getByRole('button', { name: 'Cancel Request' }).click();
      await page.getByRole('alertdialog', { name: /Cancel deletion request/ })
        .getByRole('button', { name: 'Cancel Request' }).click();
      await page.waitForFunction(() => window.__adminDecisionCalls === 2 &&
        window.__adminDecisionPending !== window.__adminOldDecisionPending);
      await page.evaluate(() => { window.__adminOldDecisionPending(); });
      await page.waitForTimeout(40);
      assert.equal(await page.getByRole('button', { name: 'Refresh' }).isEnabled(), false,
        'Old completion cannot clear current session saving state');
      assert.equal(await page.getByText('New Session Request').count(), 1);
      assert.equal(await page.getByText('synthetic-private-old-session-resolution').count(), 0);
      await page.evaluate(() => {
        window.__adminDecisionHold = false;
        window.__adminDecisionPending();
      });
      await page.getByText('Cancelled', { exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Refresh' }).isEnabled(), true);
      assert.equal(await page.evaluate(() => window.__adminDecisionCalls), 2);
      assert.equal(await page.evaluate(() => window.__adminSyntheticDeletionRowNew.status), 'cancelled');
      assert.equal(await page.evaluate(() => window.__adminSyntheticDeletionRowNew.id), 'synthetic-new-request');
    });

  await check('Invite session switch stops old create follow-ups and keeps new success', 375,
    '/?tab=users&real_users=1', async page => {
      await page.evaluate(() => { window.__adminInviteHoldStage = 'create'; });
      const email = page.getByPlaceholder('colleague@company.com');
      await email.fill('old-create@example.invalid');
      await page.getByRole('button', { name: 'Add User' }).evaluate(button => {
        button.click(); button.click();
      });
      await page.waitForFunction(() => window.__adminInviteCreateCalls?.length === 1 &&
        !!window.__adminInvitePendingCreate);
      await page.evaluate(() => {
        window.__adminSyntheticSessionToken = 'synthetic-new';
        window.dispatchEvent(new Event('admin-synthetic-session-change'));
      });
      await page.waitForFunction(() => {
        const form = document.querySelector('input[placeholder="colleague@company.com"]');
        return form?.value === '';
      });
      await page.getByRole('button', { name: 'Add User' }).waitFor();
      await email.fill('new-create@example.invalid');
      await page.getByRole('button', { name: 'Add User' }).click();
      await page.getByText(/User authorized and invitation email sent to new-create@example.invalid/).waitFor();
      assert.equal(await page.evaluate(() => window.__adminInviteCreateCalls.length), 2);
      await page.evaluate(() => { window.__adminInvitePendingCreate(); });
      await page.waitForTimeout(50);
      assert.equal(await page.evaluate(() => window.__adminInviteFunctionCalls.length), 2,
        'Only the new session may issue onboarding and Smartsheet actions');
      assert.deepEqual(await page.evaluate(() => window.__adminInviteFunctionCalls.map(call => call.session)),
        ['synthetic-new', 'synthetic-new']);
      assert.equal(await page.getByText(/old-create@example.invalid/).count(), 0);
      assert.equal(await page.getByText(/new-create@example.invalid/).count(), 1);
      assert.equal(await page.getByRole('button', { name: 'Add User' }).isEnabled(), true);
    });

  await check('Late old onboarding failure cannot change new invitation or call old Smartsheet', 375,
    '/?tab=users&real_users=1', async page => {
      await page.evaluate(() => {
        window.__adminInviteHoldStage = 'onboardingAccountAction';
        window.__adminInviteRejectStage = 'onboardingAccountAction';
      });
      const email = page.getByPlaceholder('colleague@company.com');
      await email.fill('old-mail@example.invalid');
      await page.getByRole('button', { name: 'Add User' }).click();
      await page.waitForFunction(() => !!window.__adminInvitePendingFunction);
      await page.evaluate(() => {
        window.__adminSyntheticSessionToken = 'synthetic-new';
        window.dispatchEvent(new Event('admin-synthetic-session-change'));
      });
      await page.waitForFunction(() =>
        document.querySelector('input[placeholder="colleague@company.com"]')?.value === '');
      await email.fill('new-mail@example.invalid');
      await page.getByRole('button', { name: 'Add User' }).click();
      await page.getByText(/User authorized and invitation email sent to new-mail@example.invalid/).waitFor();
      await page.evaluate(() => { window.__adminInvitePendingFunction(); });
      await page.waitForTimeout(50);
      assert.equal(await page.getByText(/old-mail@example.invalid/).count(), 0);
      assert.equal(await page.getByText(/synthetic-private-old-invite-error/).count(), 0);
      assert.deepEqual(await page.evaluate(() => window.__adminInviteFunctionCalls.map(
        call => [call.name, call.session])),
        [['onboardingAccountAction', 'synthetic'],
         ['onboardingAccountAction', 'synthetic-new'],
         ['smartsheetSyncAction', 'synthetic-new']]);
      assert.equal(await page.getByText(/new-mail@example.invalid/).count(), 1);
    });

  await check('Late old Smartsheet response cannot erase the current invitation form draft', 375,
    '/?tab=users&real_users=1', async page => {
      await page.evaluate(() => {
        window.__adminInviteHoldStage = 'smartsheetSyncAction';
        window.__adminInviteRejectStage = 'smartsheetSyncAction';
      });
      const email = page.getByPlaceholder('colleague@company.com');
      await email.fill('old-sync@example.invalid');
      await page.getByRole('button', { name: 'Add User' }).click();
      await page.waitForFunction(() => !!window.__adminInvitePendingFunction);
      await page.evaluate(() => {
        window.__adminSyntheticSessionToken = 'synthetic-new';
        window.dispatchEvent(new Event('admin-synthetic-session-change'));
      });
      await page.waitForFunction(() =>
        document.querySelector('input[placeholder="colleague@company.com"]')?.value === '');
      await email.fill('new-draft@example.invalid');
      await page.evaluate(() => { window.__adminInvitePendingFunction(); });
      await page.waitForTimeout(50);
      assert.equal(await email.inputValue(), 'new-draft@example.invalid');
      assert.equal(await page.getByText(/old-sync@example.invalid/).count(), 0);
      assert.equal(await page.getByText(/synthetic-private-old-invite-error/).count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Add User' }).isEnabled(), true);
      assert.equal(await page.evaluate(() => window.__adminInviteFunctionCalls.length), 2);
    });

  await check('Old Account update cannot begin password follow-up or overwrite new Admin editor', 375,
    '/?tab=users&real_users=1&user_rows=1', async page => {
      await page.evaluate(() => { window.__adminEditHoldStage = 'update'; });
      await page.getByRole('button', { name: 'Edit Synthetic Directory User' }).click();
      const oldDialog = page.getByRole('dialog', { name: /Edit User: Synthetic Directory User/ });
      await oldDialog.getByPlaceholder('Set password').fill('synthetic-only-123');
      await oldDialog.getByPlaceholder('Enter full name').fill('Old pending Account edit');
      await oldDialog.getByRole('button', { name: 'Save Changes' }).evaluate(button => {
        button.click(); button.click();
      });
      await page.waitForFunction(() => window.__adminEditUpdateCalls?.length === 1 && !!window.__adminEditPendingUpdate);
      await page.evaluate(() => {
        window.__adminSyntheticSessionToken = 'synthetic-new';
        window.dispatchEvent(new Event('admin-synthetic-session-change'));
      });
      await page.getByText('New Admin Directory User').waitFor();
      await oldDialog.waitFor({ state: 'detached' });
      await page.getByRole('button', { name: 'Edit New Admin Directory User' }).click();
      const newDialog = page.getByRole('dialog', { name: /Edit User: New Admin Directory User/ });
      await newDialog.getByPlaceholder('Enter full name').fill('Current Admin Draft');
      const readsBefore = await page.evaluate(() => window.__adminUserDirectoryAttempts);
      await page.evaluate(() => { window.__adminEditPendingUpdate(); });
      await page.waitForTimeout(50);
      assert.equal(await newDialog.getByPlaceholder('Enter full name').inputValue(), 'Current Admin Draft');
      assert.equal(await page.evaluate(() => (window.__adminEditPasswordCalls||[]).length), 0);
      assert.equal(await page.evaluate(() => window.__adminUserDirectoryAttempts), readsBefore);
      assert.equal(await page.evaluate(() => window.__adminEditUpdateCalls.length), 1);
      await newDialog.getByRole('button', { name: 'Save Changes' }).click();
      await newDialog.waitFor({ state: 'detached' });
      assert.deepEqual(await page.evaluate(() => window.__adminEditUpdateCalls.map(call => call.session)),
        ['synthetic', 'synthetic-new']);
    });

  await check('Old password-save failure cannot alert or clear new session draft', 375,
    '/?tab=users&real_users=1&user_rows=1', async page => {
      const dialogs = [];
      page.on('dialog', dialog => { dialogs.push(dialog.message()); void dialog.dismiss(); });
      await page.evaluate(() => {
        window.__adminEditHoldStage = 'password';
        window.__adminEditRejectStage = 'password';
      });
      await page.getByRole('button', { name: 'Edit Synthetic Directory User' }).click();
      const oldDialog = page.getByRole('dialog', { name: /Edit User: Synthetic Directory User/ });
      await oldDialog.getByPlaceholder('Set password').fill('synthetic-only-123');
      await oldDialog.getByRole('button', { name: 'Save Changes' }).click();
      await page.waitForFunction(() => !!window.__adminEditPendingPassword);
      assert.deepEqual(await page.evaluate(() => window.__adminEditPasswordCalls), ['synthetic']);
      await page.evaluate(() => {
        window.__adminSyntheticSessionToken = 'synthetic-new';
        window.dispatchEvent(new Event('admin-synthetic-session-change'));
      });
      await page.getByText('New Admin Directory User').waitFor();
      await oldDialog.waitFor({ state: 'detached' });
      await page.getByRole('button', { name: 'Edit New Admin Directory User' }).click();
      const newDialog = page.getByRole('dialog', { name: /Edit User: New Admin Directory User/ });
      await newDialog.getByPlaceholder('Enter full name').fill('New Session Still Editing');
      await page.evaluate(() => { window.__adminEditPendingPassword(); });
      await page.waitForTimeout(60);
      assert.equal(dialogs.length, 0, 'Old password failure must not show an alert');
      assert.equal(await newDialog.getByPlaceholder('Enter full name').inputValue(), 'New Session Still Editing');
      assert.equal(await page.getByText('synthetic-private-old-password-failure').count(), 0);
      assert.equal(await newDialog.getByRole('button', { name: 'Save Changes' }).isEnabled(), true);
      assert.equal(await page.evaluate(() => (window.__adminEditPasswordCalls||[]).length), 1);
    });

  await check('Ordinary user edit still saves once and invokes its own password step', 375,
    '/?tab=users&real_users=1&user_rows=1', async page => {
      await page.getByRole('button', { name: 'Edit Synthetic Directory User' }).click();
      const dialog = page.getByRole('dialog', { name: /Edit User: Synthetic Directory User/ });
      await dialog.getByPlaceholder('Set password').fill('synthetic-only-123');
      await dialog.getByPlaceholder('Enter full name').fill('Updated synthetic Account name');
      await dialog.getByRole('button', { name: 'Save Changes' }).click();
      await dialog.waitFor({ state: 'detached' });
      assert.deepEqual(await page.evaluate(() => (window.__adminEditUpdateCalls||[]).map(call => call.session)), ['synthetic']);
      assert.deepEqual(await page.evaluate(() => window.__adminEditPasswordCalls), ['synthetic']);
    });


  await check('Ordinary toggle fences synchronous duplicates and preserves parked draft through read-only recovery', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page => {
      await page.getByRole('button',{name:'Edit Synthetic rule',exact:true}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Preserved ordinary-operation draft');
      await editor.getByRole('button',{name:'Close editor',exact:true}).click();
      await page.evaluate(()=>{
        window.__adminAutomationAllowSyntheticWrite=true;
        window.__adminAutomationSimulateLostReceipt=true;
        const control=document.querySelector('[aria-label="Toggle Synthetic rule"]');
        control.click(); control.click();
      });
      const warning=page.getByRole('alert',{name:'Automation operation requires review'}).first();
      await warning.getByText('Automation operation outcome is uncertain',{exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls.length),1);
      assert.equal(await page.getByRole('switch',{name:'Toggle Synthetic rule'}).isDisabled(),true);
      await page.getByRole('button',{name:'Refresh Automation rules (read-only)'}).click();
      assert.equal(await page.getByRole('switch',{name:'Toggle Synthetic rule'}).isDisabled(),true);
      await page.evaluate(()=>{window.__adminOperationRows=[{id:'synthetic-rule-1',name:'Synthetic rule',enabled:false,updated_date:'v2'}];});
      await warning.getByRole('button',{name:'Verify operation status (read-only)'}).click();
      await warning.getByText('The rule currently has the requested enabled state.',{exact:true}).waitFor();
      await warning.getByRole('button',{name:'Acknowledge reviewed operation'}).click();
      await warning.waitFor({state:'detached'});
      assert.equal(await page.getByRole('switch',{name:'Toggle Synthetic rule'}).isChecked(),false);
      await page.getByRole('status',{name:'Unsaved Automation draft'}).getByRole('button',{name:'Resume Automation draft'}).click();
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'Preserved ordinary-operation draft');
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls.length),1);
    });

  await check('Interrupted delete requires fresh read-only acknowledgment; changed and failed reads retain fence', 320,
    '/?tab=automations&automation_rows=1', async page => {
      await page.evaluate(()=>{window.__adminAutomationAllowSyntheticWrite=true;window.__adminAutomationSimulateLostReceipt=true;});
      await page.getByRole('button',{name:'Delete Synthetic rule',exact:true}).click();
      await page.getByRole('alertdialog').getByRole('button',{name:'Delete',exact:true}).click();
      const warning=page.getByRole('alert',{name:'Automation operation requires review'});
      await warning.getByText('Automation operation outcome is uncertain',{exact:true}).waitFor();
      await page.evaluate(()=>{window.__adminOperationFail=true;});
      await warning.getByRole('button',{name:'Verify operation status (read-only)'}).click();
      await warning.getByText(/Verification failed or timed out/).waitFor();
      assert.equal(await warning.getByRole('button',{name:'Acknowledge reviewed operation'}).isDisabled(),true);
      await page.evaluate(()=>{window.__adminOperationFail=false;window.__adminOperationRows=[];});
      await warning.getByRole('button',{name:'Verify operation status (read-only)'}).click();
      await warning.getByText('The rule is absent from the complete current list.',{exact:true}).waitFor();
      await page.evaluate(()=>{window.__adminOperationRows=[{id:'synthetic-rule-1',enabled:true,updated_date:'v3'}];});
      await warning.getByRole('button',{name:'Acknowledge reviewed operation'}).click();
      await warning.getByText('The reviewed rule changed. Verify again before acknowledgment.',{exact:true}).waitFor();
      await warning.getByRole('button',{name:'Verify operation status (read-only)'}).click();
      await warning.getByText('The rule is still present in the current list.',{exact:true}).waitFor();
      await warning.getByRole('button',{name:'Acknowledge reviewed operation'}).click();
      await warning.waitFor({state:'detached'});
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls.length),1);
    });

  await check('Timed-out toggle stays fenced through late receipt and invalidates in-flight recovery evidence', 375,
    '/?tab=automations&automation_rows=1&automation_timeout=1', async page => {
      await page.evaluate(()=>{window.__adminAutomationAllowSyntheticWrite=true;window.__adminAutomationHoldWrite=true;});
      await page.getByRole('switch',{name:'Toggle Synthetic rule'}).click();
      const warning=page.getByRole('alert',{name:'Automation operation requires review'});
      await warning.getByText(/original request is still pending/).waitFor();
      await page.evaluate(()=>{window.__adminOperationRows=[{id:'synthetic-rule-1',name:'Synthetic rule',enabled:false,updated_date:'v2'}];});
      await warning.getByRole('button',{name:'Verify operation status (read-only)'}).click();
      await warning.getByText('The rule currently has the requested enabled state.',{exact:true}).waitFor();
      assert.equal(await warning.getByRole('button',{name:'Acknowledge reviewed operation'}).isDisabled(),true);
      await page.evaluate(()=>window.__adminAutomationPendingWrite());
      await warning.getByText('Verify the current rule before acknowledging this attempt.',{exact:true}).waitFor();
      assert.equal(await page.getByRole('switch',{name:'Toggle Synthetic rule'}).isDisabled(),true);
      await warning.getByRole('button',{name:'Verify operation status (read-only)'}).click();
      await warning.getByText('The rule currently has the requested enabled state.',{exact:true}).waitFor();
      await warning.getByRole('button',{name:'Acknowledge reviewed operation'}).click();
      await warning.waitFor({state:'detached'});
      assert.equal(await page.getByRole('switch',{name:'Toggle Synthetic rule'}).isChecked(),false);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls.length),1);
    });

  await check('Operation read timeout and late completion cannot replace a newer recovery read', 375,
    '/?tab=automations&automation_rows=1&automation_timeout=1', async page => {
      await page.evaluate(()=>{window.__adminAutomationAllowSyntheticWrite=true;window.__adminAutomationSimulateLostReceipt=true;});
      await page.getByRole('switch',{name:'Toggle Synthetic rule'}).click();
      const warning=page.getByRole('alert',{name:'Automation operation requires review'});
      await warning.getByText('Automation operation outcome is uncertain',{exact:true}).waitFor();
      await page.evaluate(()=>{window.__adminOperationHold=true;});
      await warning.getByRole('button',{name:'Verify operation status (read-only)'}).click();
      await warning.getByText(/Verification failed or timed out/).waitFor();
      await page.evaluate(()=>{window.__oldOperationRelease=window.__adminOperationRelease;window.__adminOperationHold=false;window.__adminOperationRows=[];});
      await warning.getByRole('button',{name:'Verify operation status (read-only)'}).click();
      await warning.getByText('The rule is absent from the complete current list.',{exact:true}).waitFor();
      await page.evaluate(()=>{window.__adminOperationRows=[{id:'synthetic-rule-1',enabled:true,updated_date:'late'}];window.__oldOperationRelease();});
      await page.waitForTimeout(220);
      assert.equal(await warning.getByText('The rule is absent from the complete current list.',{exact:true}).count(),1);
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls.length),1);
    });

  for (const kind of ['toggle','delete']) {
    await check('Late ordinary '+kind+' cannot mutate the next Admin session', 375,
      '/?tab=automations&automation_rows=1', async page => {
        await page.evaluate(()=>{window.__adminAutomationAllowSyntheticWrite=true;window.__adminAutomationHoldWrite=true;});
        if(kind==='toggle') await page.getByRole('switch',{name:'Toggle Synthetic rule'}).click();
        else {
          await page.getByRole('button',{name:'Delete Synthetic rule',exact:true}).click();
          await page.getByRole('alertdialog').getByRole('button',{name:'Delete',exact:true}).click();
        }
        await page.waitForFunction(()=>!!window.__adminAutomationPendingWrite);
        await page.evaluate(()=>{window.dispatchEvent(new Event('admin-synthetic-session-change'));});
        await page.getByRole('switch',{name:'Toggle Synthetic rule'}).waitFor();
        await page.evaluate(()=>window.__adminAutomationPendingWrite());
        await page.waitForTimeout(200);
        assert.equal(await page.getByRole('alert',{name:'Automation operation requires review'}).count(),0);
        assert.equal(await page.getByRole('switch',{name:'Toggle Synthetic rule'}).isChecked(),true);
        assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls.length),1);
      });
  }

  await check('Pre-dispatch toggle validation releases the operation lock without uncertain review', 375,
    '/?tab=automations&automation_rows=1', async page => {
      await page.evaluate(()=>{window.__adminAutomationAllowSyntheticWrite=true;window.__adminAutomationPreDispatch='update';});
      await page.getByRole('switch',{name:'Toggle Synthetic rule'}).click();
      await page.getByText('synthetic-pre-dispatch-update',{exact:true}).waitFor();
      assert.equal(await page.getByRole('alert',{name:'Automation operation requires review'}).count(),0);
      assert.equal(await page.evaluate(()=>(window.__adminAutomationWriteCalls||[]).length),0);
      // The lock is released: a valid retry dispatches once, clears the error
      // and never enters the uncertain-operation recovery.
      await page.evaluate(()=>{window.__adminAutomationPreDispatch=null;});
      await page.getByRole('switch',{name:'Toggle Synthetic rule'}).click();
      await page.waitForFunction(()=>(window.__adminAutomationWriteCalls||[]).length===1);
      await page.waitForFunction(()=>!document.querySelector('[aria-label="Toggle Synthetic rule"]').disabled);
      assert.equal(await page.getByRole('alert',{name:'Automation operation requires review'}).count(),0);
      assert.equal(await page.getByText('synthetic-pre-dispatch-update',{exact:true}).count(),0);
    });

  await check('Pre-dispatch save validation keeps the editor draft without uncertain review', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page => {
      await page.getByRole('button',{name:'Edit Synthetic rule',exact:true}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Pre-dispatch draft');
      await page.evaluate(()=>{window.__adminAutomationAllowSyntheticWrite=true;window.__adminAutomationPreDispatch='update';});
      await editor.getByRole('button',{name:'Update Automation'}).click();
      await editor.getByText('synthetic-pre-dispatch-update',{exact:true}).waitFor();
      assert.equal(await page.getByRole('alert',{name:'Automation save outcome requires review'}).count(),0);
      assert.equal(await page.evaluate(()=>(window.__adminAutomationWriteCalls||[]).length),0);
      // The draft stays editable and a valid retry saves exactly once.
      assert.equal(await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').inputValue(),'Pre-dispatch draft');
      await page.evaluate(()=>{window.__adminAutomationPreDispatch=null;});
      await editor.getByRole('button',{name:'Update Automation'}).click();
      await editor.waitFor({state:'detached'});
      assert.equal(await page.evaluate(()=>window.__adminAutomationWriteCalls.length),1);
      assert.equal(await page.getByRole('alert',{name:'Automation save outcome requires review'}).count(),0);
    });

  await check('Expired Admin capability re-locks instead of dispatching a stale credential', 375,
    '/?tab=automations&automation_rows=1', async page => {
      await page.evaluate(()=>{window.__adminAutomationAllowSyntheticWrite=true;window.__adminCapabilityExpired=true;});
      await page.getByRole('switch',{name:'Toggle Synthetic rule'}).click();
      // The write was never dispatched and no uncertain fence was created;
      // the unlock gate returns with an actionable expired-session message.
      await page.getByText('Your Admin Settings authorization expired. Sign in again to continue.',{exact:true}).waitFor();
      await page.getByRole('button',{name:'Unlock Admin Settings'}).waitFor();
      assert.equal(await page.getByRole('alert',{name:'Automation operation requires review'}).count(),0);
      assert.equal(await page.evaluate(()=>(window.__adminAutomationWriteCalls||[]).length),0);
    });

  await check('Expired Admin capability re-locks an editor save without dispatching', 375,
    '/?tab=automations&automation_rows=1&automation_editable=1', async page => {
      await page.getByRole('button',{name:'Edit Synthetic rule',exact:true}).click();
      const editor=page.getByRole('dialog',{name:/Edit Automation/});
      await editor.getByPlaceholder('e.g., Auto-assign fabrication jobs').fill('Expiry draft');
      await page.evaluate(()=>{window.__adminAutomationAllowSyntheticWrite=true;window.__adminCapabilityExpired=true;});
      await editor.getByRole('button',{name:'Update Automation'}).click();
      await page.getByText('Your Admin Settings authorization expired. Sign in again to continue.',{exact:true}).waitFor();
      await page.getByRole('button',{name:'Unlock Admin Settings'}).waitFor();
      assert.equal(await page.getByRole('alert',{name:'Automation save outcome requires review'}).count(),0);
      assert.equal(await page.evaluate(()=>(window.__adminAutomationWriteCalls||[]).length),0);
    });

  await check('Admin re-locks itself at the moment the stored capability expires', 375,
    '/?tab=automations&automation_rows=1&admin_cap_expire_ms=1500', async page => {
      // No interaction: the mounted expiry timer re-locks on its own.
      await page.getByText('Your Admin Settings authorization expired. Sign in again to continue.',{exact:true}).waitFor({timeout:15000});
      await page.getByRole('button',{name:'Unlock Admin Settings'}).waitFor();
      assert.equal(await page.evaluate(()=>(window.__adminAutomationWriteCalls||[]).length),0);
    });

  await check('Admin shows the stored capability expiry time while unlocked', 376,
    '/?tab=automations&automation_rows=1&admin_cap_expire_ms=600000', async page => {
      const expiry = page.locator('[data-admin-capability-expiry]');
      await expiry.waitFor();
      assert.match(await expiry.innerText(),/Admin authorization expires at \d/);
    });

  await check('Email Groups forwards the current stored capability at write time', 377,
    '/?tab=automations', async page => {
      await page.getByRole('button',{name:'New Group'}).click();
      const dialog=page.getByRole('dialog',{name:'Create Email Group'});
      await dialog.getByPlaceholder('e.g., Sales Team').fill('Dispatch Check');
      await dialog.getByPlaceholder('email@example.com').fill('check@example.invalid');
      await dialog.getByPlaceholder('email@example.com').press('Enter');
      await dialog.getByRole('button',{name:'Create Group'}).click();
      await page.getByText('Unexpected email group write').waitFor();
      const calls=await page.evaluate(()=>window.__adminEmailGroupWriteCalls||[]);
      assert.equal(calls.length,1);
      assert.equal(calls[0].kind,'create');
      assert.equal(calls[0].capability,'synthetic');
    });

  await check('Email Groups capability expiring mid-draft fails before dispatch and keeps the draft', 378,
    '/?tab=automations', async page => {
      await page.getByRole('button',{name:'New Group'}).click();
      const dialog=page.getByRole('dialog',{name:'Create Email Group'});
      await dialog.getByPlaceholder('e.g., Sales Team').fill('Expiry Check');
      await dialog.getByPlaceholder('email@example.com').fill('expiry@example.invalid');
      await dialog.getByPlaceholder('email@example.com').press('Enter');
      // Unlock happened before this draft existed: a stale snapshot would still
      // dispatch "synthetic", so the fresh read must see the expired storage.
      await page.evaluate(()=>{window.__adminCapabilityExpired=true;});
      await dialog.getByRole('button',{name:'Create Group'}).click();
      await page.getByText('requires a current Admin Settings authorization. Lock and unlock Admin Settings').waitFor();
      assert.equal(await page.evaluate(()=>(window.__adminEmailGroupWriteCalls||[]).length),0);
      await dialog.getByRole('button',{name:'Create Group'}).waitFor();
    });
  console.log('Admin real-page synthetic Chromium acceptance: '+passed+'/'+passed+' PASS');
} finally {
  if(browser) await browser.close();
  if(server) await server.close();
  await rm(scratch,{recursive:true,force:true});
}
