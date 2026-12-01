/** Payload of GET /v1/admin/dashboard/executive (summary + analytics). */

export type Range = 'today' | '7d' | '30d' | 'quarter' | 'year';
export type Bucket = 'hour' | 'day' | 'week' | 'month';
export type Severity = 'critical' | 'high' | 'medium' | 'info';

export interface Metric { value: number; previous: number; changePct: number | null }
export interface Label { label: string; value: number }

export interface AttentionGroup {
  kind: string;
  label: string;
  severity: Severity;
  count: number;
  amount?: number;
  action: string;
  to: string;
  permission: string;
  items: { id: string; title: string; meta: string; ageDays: number; owner: string | null; to: string }[];
}

export interface Analytics {
  targets: Record<string, number>;
  targetProgress: { key: string; label: string; actual: number; target: number; money?: boolean; percent?: boolean }[];
  health: { axis: string; value: number; hasData?: boolean }[];
  /** Null until at least one health dimension has data. */
  healthScore: number | null;
  finance: {
    pnl: { t: string; revenue: number; previousRevenue: number; expenses: number; profit: number }[];
    cashflow: { t: string; inflow: number; outflow: number; net: number }[];
    totals: { revenue: number; costs: number; profit: number; margin: number | null; revenueChange: Metric };
    aging: (Label & { count: number })[];
    collectionRate: number | null;
    paymentStatus: (Label & { count: number })[];
    refunds: { amount: number; count: number };
    topClients: (Label & { id: string })[];
    revenueByType: Label[];
  };
  sales: {
    leadsSeries: { t: string; leads: number; previous: number }[];
    leadSources: Label[];
    conversionRate: number | null;
    quoteStatus: (Label & { amount: number })[];
    quoteAcceptance: number | null;
    winLoss: { won: number; lost: number; winRate: number | null };
    avgDealSize: number | null;
    salesCycleDays: number | null;
    oppsByStage: { label: string; count: number; value: number }[];
    lostReasons: Label[];
    flow: { nodes: { name: string }[]; links: { source: number; target: number; value: number }[] };
    forecast: { t: string; actual: number | null; forecast: number | null; pipeline: number | null }[];
    nextQuarterForecast: number;
  };
  operations: {
    activeVsCompleted: { active: number; completed: number };
    onTimeRate: number | null;
    progressBands: Label[];
    milestones: Label[];
    projectTimeline: { id: string; title: string; progress: number; start: string; due: string; overdue: boolean; owner: string | null }[];
    bookingsSeries: { t: string; bookings: number; previous: number }[];
    bookingStatus: Label[];
    heatmap: { rows: string[]; cols: string[]; values: number[][] };
    workload: { id: string; name: string; projects: number; bookings: number; leads: number; tickets: number; total: number }[];
  };
  people: {
    headcount: number;
    headcountByDept: Label[];
    attendanceSeries: { t: string; present: number; remote: number; leave: number; absent: number }[];
    today: { present: number; remote: number; leave: number; absent: number } | undefined;
    absenteeismRate: number | null;
    leavePending: number;
    upcomingLeave: { id: string; name: string; type: string; start: string; end: string; status: string }[];
    payroll: { t: string; gross: number; net: number }[];
  };
  clients: {
    total: number;
    clientsSeries: { t: string; clients: number }[];
    clientMix: { t: string; new: number; returning: number }[];
    retentionRate: number | null;
    churnRate: number | null;
    renewalsDue: { id: string; title: string; client: string | null; due: string }[];
    bubbles: { name: string; x: number; y: number; z: number }[];
    support: {
      series: { t: string; opened: number; resolved: number }[];
      byStatus: Label[];
      avgResolutionHours: number | null;
      slaBreaches: number;
    };
    satisfaction: { avgRating: number | null; ratingDist: Label[]; responses: number };
  };
  anomalies: { date: string; metric: string; value: number; expected: number; z: number; direction: 'spike' | 'drop'; money: boolean }[];
  insights: { tone: 'good' | 'warning' | 'critical' | 'info'; title: string; detail: string; to?: string }[];
}

export interface Executive {
  range: Range;
  window: { start: string; end: string; bucket: Bucket };
  kpis: {
    revenue: Metric;
    newClients: Metric;
    newLeads: Metric;
    bookings: Metric;
    expenses: Metric;
    pipeline: { value: number; weighted: number; openCount: number };
    projects: { active: number; atRisk: number; onTrackPct: number | null };
    winRate: number | null;
  };
  revenueSeries: { t: string; value: number }[];
  revenueBySource: Label[];
  nonKesCurrencies: string[];
  funnel: { stage: string; value: number }[];
  projectsByStatus: { status: string; value: number }[];
  upcomingDeadlines: { id: string; title: string; dueAt: string; progress: number; owner: string | null; to: string }[];
  finance: { receivables: number; overdueCount: number; overdueAmount: number; pendingPaymentsCount: number; pendingPaymentsAmount: number };
  attention: AttentionGroup[];
  activity: { id: string; label: string; actor: string; at: string }[];
  recentBookings: { id: string; reference: string; title: string; client: string | null; status: string; createdAt: string }[];
  generatedAt: string;
  analytics: Analytics;
  /** Data sources that failed to load (rendered as empty, flagged in the UI). */
  degraded?: string[];
}
