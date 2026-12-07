import PayrollWorkspaceView from '@/components/hr/PayrollWorkspaceView';

export type {
  MasterJob,
  RankedChunk,
  DocumentConfidence,
  DocQueueItem,
  SessionJobSummary,
  WageRateData,
  WorkerData,
} from '@/components/hr/PayrollWorkspaceView';

export default function HrHomePage() {
  return <PayrollWorkspaceView initialTool="dashboard" />;
}
