import type { IconType } from 'react-icons';
import {
  LuLayoutDashboard, LuBriefcase, LuTrendingUp, LuWallet, LuMessagesSquare, LuFileText,
  LuUsers, LuSparkles, LuShieldCheck, LuHouse, LuUserCheck, LuBell, LuContact, LuMessageCircle,
  LuRepeat, LuLifeBuoy, LuMail, LuClipboardList, LuPackageSearch, LuTarget, LuFilePen,
  LuReceipt, LuFolderKanban, LuFolderGit2, LuCalendarCheck, LuCreditCard, LuMonitorCog,
  LuArrowLeftRight, LuWalletCards, LuPlug, LuLandmark, LuList, LuSend, LuScale, LuUndo2,
  LuChartColumn, LuSettings, LuInbox, LuAtSign, LuPhone, LuShare2, LuLayoutTemplate,
  LuWorkflow, LuBookUser, LuNewspaper, LuPackage, LuWrench, LuTags, LuLayers, LuMegaphone,
  LuChartBar, LuQuote, LuCircleHelp, LuFactory, LuLightbulb, LuGraduationCap, LuBadgeDollarSign,
  LuBoxes, LuInfo, LuBuilding2, LuGavel, LuUserCog, LuKeyRound, LuImageUp, LuCalendarOff,
  LuClock, LuBanknote, LuStamp, LuShield, LuVault, LuBot, LuCpu, LuUsersRound, LuUpload,
  LuGlobe, LuServer, LuScrollText, LuWebhook, LuBrain,
} from 'react-icons/lu';

/**
 * Navigation is permission-driven (plan Phase 1.5): each link names the
 * permission that grants access, and groups with no visible link disappear
 * entirely. A link with no permission is always shown (dashboards, workspace).
 */
export type NavLinkSpec = {
  to: string;
  label: string;
  icon: IconType;
  permission?: string;
  superAdminOnly?: boolean;
};

export type NavGroupSpec = { id: string; title: string; icon: IconType; links: NavLinkSpec[] };

export const NAV_GROUPS: NavGroupSpec[] = [
  {
    id: 'overview',
    title: 'Overview',
    icon: LuLayoutDashboard,
    links: [
      { to: '/', label: 'Dashboard', icon: LuLayoutDashboard },
      { to: '/workspace', label: 'My Workspace', icon: LuHouse },
      { to: '/workspace/portfolio-studio', label: 'Portfolio Studio', icon: LuImageUp },
      { to: '/staff-dashboard', label: 'Staff Dashboard', icon: LuUserCheck },
      { to: '/notifications', label: 'Notifications', icon: LuBell },
    ],
  },
  {
    id: 'growth',
    title: 'Growth',
    icon: LuTrendingUp,
    links: [
      { to: '/contacts', label: 'Contacts', icon: LuContact, permission: 'enquiries.view_all' },
      { to: '/opportunities', label: 'Opportunities', icon: LuTarget, permission: 'opportunities.view' },
      { to: '/quotes', label: 'Quotes', icon: LuFilePen, permission: 'quotes.view' },
      { to: '/renewals', label: 'Renewals', icon: LuRepeat, permission: 'client_projects.view_all' },
      { to: '/product-inquiries', label: 'Product Inquiries', icon: LuPackageSearch, permission: 'product_inquiries.view' },
      { to: '/chat', label: 'Chat Conversations', icon: LuMessageCircle, permission: 'chatbot.view_all' },
      { to: '/newsletters', label: 'Newsletters', icon: LuMail, permission: 'newsletters.view' },
    ],
  },
  {
    id: 'operations',
    title: 'Operations',
    icon: LuBriefcase,
    links: [
      { to: '/projects', label: 'Projects', icon: LuFolderKanban, permission: 'projects.view' },
      { to: '/client-projects', label: 'Client Projects', icon: LuFolderGit2, permission: 'client_projects.view_all' },
      { to: '/bookings', label: 'Bookings', icon: LuCalendarCheck, permission: 'bookings.view_all' },
      { to: '/support-tickets', label: 'Support Tickets', icon: LuLifeBuoy, permission: 'support_tickets.view' },
      { to: '/surveys', label: 'Surveys', icon: LuClipboardList, permission: 'surveys.view' },
    ],
  },
  {
    id: 'finance',
    title: 'Finance',
    icon: LuWallet,
    links: [
      { to: '/finance', label: 'Finance Overview', icon: LuChartColumn, permission: 'finance.overview.view' },
      { to: '/invoices', label: 'Invoices', icon: LuReceipt, permission: 'invoices.view' },
      { to: '/payments', label: 'Payments', icon: LuCreditCard, permission: 'payments.view_all' },
      { to: '/payments/console', label: 'Payments Console', icon: LuMonitorCog, permission: 'payments.view_all' },
      { to: '/money-movement', label: 'Money Movement', icon: LuArrowLeftRight, permission: 'payments.view_all' },
      { to: '/expenses', label: 'Expenses', icon: LuWalletCards, permission: 'expenses.create' },
      { to: '/finance/transactions', label: 'Transactions', icon: LuList, permission: 'finance.transactions.view' },
      { to: '/finance/payouts', label: 'Payouts', icon: LuSend, permission: 'finance.payouts.view' },
      { to: '/finance/reconciliation', label: 'Reconciliation', icon: LuScale, permission: 'finance.reconciliation.view' },
      { to: '/finance/refunds-disputes', label: 'Refunds & Disputes', icon: LuUndo2, permission: 'finance.disputes.view' },
      { to: '/finance/accounts', label: 'Accounts', icon: LuLandmark, permission: 'finance.accounts.view' },
      { to: '/finance/connections', label: 'Connections', icon: LuPlug, permission: 'finance.connections.view' },
      { to: '/finance/providers', label: 'Provider Workspaces', icon: LuPlug, permission: 'finance.connections.view' },
      { to: '/finance/reports', label: 'Finance Reports', icon: LuChartBar, permission: 'finance.reports.view' },
      { to: '/finance/settings', label: 'Finance Settings', icon: LuSettings, permission: 'finance.audit.view' },
    ],
  },
  {
    id: 'communications',
    title: 'Communications',
    icon: LuMessagesSquare,
    links: [
      { to: '/communications', label: 'Comms Overview', icon: LuChartColumn, permission: 'communications.overview.view' },
      { to: '/communications/inbox', label: 'Unified Inbox', icon: LuInbox, permission: 'communications.inbox.view' },
      { to: '/communications/email', label: 'Email', icon: LuAtSign, permission: 'communications.email.read' },
      { to: '/communications/whatsapp', label: 'WhatsApp', icon: LuPhone, permission: 'communications.whatsapp.read' },
      { to: '/communications/telegram', label: 'Telegram', icon: LuSend, permission: 'communications.telegram.read' },
      { to: '/communications/social', label: 'Social Channels', icon: LuShare2, permission: 'communications.social.read' },
      { to: '/communications/templates', label: 'Templates', icon: LuLayoutTemplate, permission: 'communications.templates.manage' },
      { to: '/communications/rules', label: 'Routing Rules', icon: LuWorkflow, permission: 'communications.rules.manage' },
      { to: '/communications/contacts', label: 'Comms Contacts', icon: LuBookUser, permission: 'communications.accounts.view' },
      { to: '/communications/settings', label: 'Comms Settings', icon: LuSettings, permission: 'communications.accounts.view' },
      { to: '/communications/workspaces', label: 'Provider Workspaces', icon: LuMessagesSquare, permission: 'communications.accounts.view' },
    ],
  },
  {
    id: 'content',
    title: 'Content & Website',
    icon: LuFileText,
    links: [
      { to: '/blogs', label: 'Blogs', icon: LuNewspaper, permission: 'publications.create' },
      { to: '/products', label: 'Products', icon: LuPackage, permission: 'products.view' },
      { to: '/services', label: 'Services', icon: LuWrench, permission: 'services.view' },
      { to: '/service-categories', label: 'Service Categories', icon: LuTags, permission: 'service_categories.view' },
      { to: '/sections', label: 'Home Sections', icon: LuLayers, permission: 'pages.update_home' },
      { to: '/announcements', label: 'Announcements', icon: LuMegaphone, permission: 'pages.update_announcements' },
      { to: '/company-stats', label: 'Company Stats', icon: LuChartBar, permission: 'company_stats.view' },
      { to: '/testimonials', label: 'Testimonials', icon: LuQuote, permission: 'reviews.moderate' },
      { to: '/faqs', label: 'FAQs', icon: LuCircleHelp, permission: 'faqs.view' },
      { to: '/industries', label: 'Industries', icon: LuFactory, permission: 'industries.view' },
      { to: '/solutions', label: 'Solutions', icon: LuLightbulb, permission: 'solutions.view' },
      { to: '/careers', label: 'Careers', icon: LuGraduationCap, permission: 'careers.view' },
      { to: '/pricing', label: 'Pricing', icon: LuBadgeDollarSign, permission: 'services.manage_pricing' },
      { to: '/pricing-packages', label: 'Pricing Packages', icon: LuBoxes, permission: 'services.manage_pricing' },
      { to: '/about', label: 'About Sections', icon: LuInfo, permission: 'pages.update_about' },
      { to: '/offices', label: 'Offices', icon: LuBuilding2, permission: 'pages.update_contact' },
      { to: '/legal-pages', label: 'Legal Pages', icon: LuGavel, permission: 'pages.update_site_chrome' },
    ],
  },
  {
    id: 'people',
    title: 'People',
    icon: LuUsers,
    links: [
      { to: '/staff', label: 'Staff Management', icon: LuUserCog, permission: 'staff.view' },
      { to: '/staff-access', label: 'Staff Access', icon: LuKeyRound, permission: 'staff.assign_permissions' },
      { to: '/portfolio-approvals', label: 'Portfolio Approvals', icon: LuImageUp, permission: 'staff.view' },
      { to: '/attendance', label: 'Attendance', icon: LuClock, permission: 'attendance.record' },
      { to: '/leave-requests', label: 'Leave Requests', icon: LuCalendarOff, permission: 'leave.request' },
      { to: '/payroll', label: 'Payroll', icon: LuBanknote, permission: 'payroll.view' },
    ],
  },
  {
    id: 'intelligence',
    title: 'Intelligence',
    icon: LuSparkles,
    links: [
      { to: '/reports', label: 'Reports', icon: LuChartColumn, permission: 'administration.audit' },
      { to: '/ai-assist', label: 'AI Assist', icon: LuBrain, permission: 'leads.view' },
      { to: '/agents', label: 'AI Workforce', icon: LuBot, permission: 'agents.view' },
      { to: '/boardroom', label: 'AI Boardroom', icon: LuUsersRound, permission: 'agents.manage', superAdminOnly: true },
    ],
  },
  {
    id: 'administration',
    title: 'Administration',
    icon: LuShieldCheck,
    links: [
      { to: '/approvals', label: 'Approvals', icon: LuStamp, permission: 'approvals.view' },
      { to: '/settings/roles', label: 'Roles & Permissions', icon: LuShield, permission: 'administration.roles' },
      { to: '/settings/vault', label: 'Configuration Vault', icon: LuVault, permission: 'administration.settings', superAdminOnly: true },
      { to: '/ai', label: 'AI Config', icon: LuCpu, permission: 'ai_config.view' },
      { to: '/uploads', label: 'File Uploads', icon: LuUpload, permission: 'media.upload' },
      { to: '/settings', label: 'Site Settings', icon: LuGlobe, permission: 'administration.settings' },
      { to: '/system', label: 'System Panel', icon: LuServer, permission: 'administration.audit' },
      { to: '/security', label: 'Security & MFA', icon: LuShieldCheck, permission: 'administration.audit' },
      { to: '/audit-log', label: 'Audit Log', icon: LuScrollText, permission: 'administration.audit' },
      { to: '/webhook-inbox', label: 'Webhook Inbox', icon: LuWebhook, permission: 'administration.audit', superAdminOnly: true },
      { to: '/organization', label: 'Organization', icon: LuBuilding2, permission: 'organization.manage' },
      { to: '/warehouse', label: 'Warehouse', icon: LuBoxes, permission: 'analytics.executive_dashboard' },
      { to: '/documents', label: 'Documents', icon: LuFileText, permission: 'documents.templates.view' },
    ],
  },
];

/** Longest-prefix match so `/finance/payouts` resolves to Payouts, not Finance Overview. */
export function findActiveLink(pathname: string): { group: NavGroupSpec; link: NavLinkSpec } | null {
  let best: { group: NavGroupSpec; link: NavLinkSpec } | null = null;
  for (const group of NAV_GROUPS) {
    for (const link of group.links) {
      const match = link.to === '/' ? pathname === '/' || pathname === '/dashboard' : pathname === link.to || pathname.startsWith(`${link.to}/`);
      if (match && (!best || link.to.length > best.link.to.length)) best = { group, link };
    }
  }
  return best;
}
