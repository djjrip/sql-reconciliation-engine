import { DbConnection, SchemaReconciler } from '../schema/SchemaReconciler.js';
import { ReconciliationResult, VarianceReport } from '../types.js';

export class LedgerAuditor {
  private conn: DbConnection;
  private reconciler: SchemaReconciler;

  constructor(conn: DbConnection) {
    this.conn = conn;
    this.reconciler = new SchemaReconciler(conn);
  }

  /**
   * Initializes the database audit schema dynamically (Ring-3 safety auto-migration).
   */
  async ensureAuditSchema(): Promise<void> {
    console.log('[Auditor] Dynamically verifying and reconciling audit tables...');

    // Create reconciliation_runs table if not exists
    await this.conn.execute(`
      CREATE TABLE IF NOT EXISTS reconciliation_runs (
        run_id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        total_processed INTEGER NOT NULL,
        total_matched INTEGER NOT NULL,
        total_orphaned_atm INTEGER NOT NULL,
        total_orphaned_ledger INTEGER NOT NULL,
        total_discrepancies INTEGER NOT NULL,
        total_variance_amount REAL NOT NULL
      )
    `);

    // Create variance_reports table if not exists
    await this.conn.execute(`
      CREATE TABLE IF NOT EXISTS variance_reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL,
        transaction_id TEXT NOT NULL,
        reference_id TEXT NOT NULL,
        amount_atm REAL NOT NULL,
        amount_ledger REAL NOT NULL,
        variance REAL NOT NULL,
        status TEXT NOT NULL,
        discrepancy_code TEXT,
        FOREIGN KEY (run_id) REFERENCES reconciliation_runs(run_id)
      )
    `);

    // Check columns and indices to demonstrate SchemaReconciler
    await this.reconciler.reconcileIndex(
      'idx_variance_reports_run_id',
      'variance_reports',
      'run_id',
      false
    );

    await this.reconciler.reconcileIndex(
      'idx_variance_reports_ref_status',
      'variance_reports',
      'reference_id, status',
      false
    );
  }

  /**
   * Persists a reconciliation result into the database.
   */
  async saveRun(result: ReconciliationResult): Promise<void> {
    await this.ensureAuditSchema();

    console.log(`[Auditor] Saving reconciliation run '${result.runId}' with ${result.items.length} items to database...`);

    await this.conn.execute(
      `INSERT INTO reconciliation_runs (run_id, timestamp, total_processed, total_matched, total_orphaned_atm, total_orphaned_ledger, total_discrepancies, total_variance_amount)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        result.runId,
        result.timestamp,
        result.totalProcessed,
        result.totalMatched,
        result.totalOrphanedAtm,
        result.totalOrphanedLedger,
        result.totalDiscrepancies,
        result.totalVarianceAmount
      ]
    );

    for (const item of result.items) {
      await this.conn.execute(
        `INSERT INTO variance_reports (run_id, transaction_id, reference_id, amount_atm, amount_ledger, variance, status, discrepancy_code)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          result.runId,
          item.transactionId,
          item.referenceId,
          item.amountAtm,
          item.amountLedger,
          item.variance,
          item.status,
          item.discrepancyCode || null
        ]
      );
    }

    console.log(`[Auditor] Successfully saved run '${result.runId}'.`);
  }

  /**
   * Generates a SOX/Compliance Report compiling historical reconciliation metrics.
   */
  async generateComplianceReport(): Promise<{
    runsCount: number;
    totalAuditedTxns: number;
    aggregateMatched: number;
    aggregateDiscrepancies: number;
    aggregateOrphanedAtm: number;
    aggregateOrphanedLedger: number;
    overallAccuracyRate: number;
    outstandingVarianceAmount: number;
    recentRuns: any[];
  }> {
    const runs = await this.conn.query('SELECT * FROM reconciliation_runs ORDER BY timestamp DESC');
    
    let totalAuditedTxns = 0;
    let aggregateMatched = 0;
    let aggregateDiscrepancies = 0;
    let aggregateOrphanedAtm = 0;
    let aggregateOrphanedLedger = 0;
    let outstandingVarianceAmount = 0;

    for (const run of runs) {
      totalAuditedTxns += run.total_processed;
      aggregateMatched += run.total_matched;
      aggregateDiscrepancies += run.total_discrepancies;
      aggregateOrphanedAtm += run.total_orphaned_atm;
      aggregateOrphanedLedger += run.total_orphaned_ledger;
      outstandingVarianceAmount += run.total_variance_amount;
    }

    const totalUnresolved = aggregateDiscrepancies + aggregateOrphanedAtm + aggregateOrphanedLedger;
    const overallAccuracyRate = totalAuditedTxns > 0 
      ? parseFloat(((aggregateMatched / (totalAuditedTxns / 2)) * 100).toFixed(2)) 
      : 100;

    return {
      runsCount: runs.length,
      totalAuditedTxns,
      aggregateMatched,
      aggregateDiscrepancies,
      aggregateOrphanedAtm,
      aggregateOrphanedLedger,
      overallAccuracyRate,
      outstandingVarianceAmount,
      recentRuns: runs.slice(0, 5).map(r => ({
        runId: r.run_id,
        timestamp: r.timestamp,
        processed: r.total_processed,
        matched: r.total_matched,
        discrepancies: r.total_discrepancies,
        variance: r.total_variance_amount,
      })),
    };
  }
}
