export type KeyStatus = 'recommended' | 'acceptable' | 'priority-migration' | 'migration-recommended' | 'deprecated' | 'unknown' | 'invalid'
export interface PublicKey { id: number; key: string }
export interface AnalysedKey {
  id: number; algorithm: string; keySizeBits: number | null; fingerprint: string | null;
  hardwareBackedFormat: boolean | null; quantumResistant: boolean | null;
  status: KeyStatus; ruleId: string; findings: string[]; recommendations: string[]
}
interface ReportData {
  analysedAt: string; policyVersion: string;
  completeness: 'complete' | 'partial'; partialReason?: string; keys: AnalysedKey[]
}
export type AuditReport = ReportData & (
  | { source?: 'github'; username: string }
  | { source: 'pasted'; username?: never }
)
