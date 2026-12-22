// How the Admin navigation looks: an icon per page, and a tooltip per group so
// new admins know where to look before they click.
import {
  Activity,
  AlertTriangle,
  Bot,
  Braces,
  CalendarDays,
  Camera,
  ClipboardCheck,
  Clock,
  FlaskConical,
  GitBranch,
  Scale,
  Settings,
  Truck,
  UserCheck,
  Users,
  Zap,
} from "lucide-react";

export const ADMIN_TAB_ICONS = {
  automations: Zap,
  users: Users,
  timeclock: Clock,
  backend: Settings,
  corebridge: Bot,
  opportunity_bridge: GitBranch,
  sync_conflicts: AlertTriangle,
  integrations: Braces,
  smartsheet: GitBranch,
  resources: Users,
  permitting_completeness: ClipboardCheck,
  permitting_rules: Scale,
  permitting_tests: FlaskConical,
  task_assignments: UserCheck,
  calendar: CalendarDays,
  activity: Activity,
  fleet: Truck,
  photos: Camera,
};

export const GROUP_HELP = {
  workflow: "Workflow: automation rules, task assignments, calendar, and the activity feed",
  people: "People: users and permissions, time clock, and resource capacity",
  integrations: "Integrations: service status, Smartsheet sync, CoreBridge history, and conflict review",
  permitting: "Permitting: completeness dashboards, rule review, and test results",
  system: "System: backend tools (backup, trash, imports, jobs, export), fleet settings, photo storage, and kiosk access",
};