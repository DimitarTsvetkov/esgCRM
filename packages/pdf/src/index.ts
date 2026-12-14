// @esg/pdf: the ESG Passport snapshot and verification codes. Safe to import anywhere on the server.
// The HTML template and PDF renderer live in "@esg/pdf/render" (they use react-dom/server and
// Chromium, which Next.js only allows in route handlers).
export {
  SNAPSHOT_SCHEMA,
  formatVerifyCode,
  generateVerifyCode,
  snapshotHash,
  validUntil,
  type FactFormat,
  type PassportSnapshot,
  type ScoreBand,
  type SnapshotCategory,
  type SnapshotEsg,
  type SnapshotPlan,
  type SnapshotFact,
  type SnapshotFactorSet,
  type SnapshotScore,
} from "./snapshot";
export {
  VSME_SNAPSHOT_SCHEMA,
  type VsmeDatapoint,
  type VsmeSectionProgress,
  type VsmeSnapshot,
} from "./vsme-snapshot";
export type { ReportStatus } from "./passport";
export { EXAMPLE_SNAPSHOT, EXAMPLE_VSME_SNAPSHOT } from "./example";
