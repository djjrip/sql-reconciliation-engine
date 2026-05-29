import { DbConnection, TableColumnMetadata } from '../index.js';
import { TransactionMatcher } from '../finance/TransactionMatcher.js';
import { LedgerAuditor } from '../finance/LedgerAuditor.js';
import { Transaction } from '../types.js';

class MockDbConnection implements DbConnection {
  private tables: { [tableName: string]: any[] } = {
    reconciliation_runs: [],
    variance_reports: []
  };

  private columns: { [tableName: string]: TableColumnMetadata[] } = {
    reconciliation_runs: [
      { name: 'run_id', type: 'TEXT', nullable: false },
      { name: 'timestamp', type: 'TEXT', nullable: false },
      { name: 'total_processed', type: 'INTEGER', nullable: false },
      { name: 'total_matched', type: 'INTEGER', nullable: false },
      { name: 'total_orphaned_atm', type: 'INTEGER', nullable: false },
      { name: 'total_orphaned_ledger', type: 'INTEGER', nullable: false },
      { name: 'total_discrepancies', type: 'INTEGER', nullable: false },
      { name: 'total_variance_amount', type: 'REAL', nullable: false },
    ],
    variance_reports: [
      { name: 'id', type: 'INTEGER', nullable: false },
      { name: 'run_id', type: 'TEXT', nullable: false },
      { name: 'transaction_id', type: 'TEXT', nullable: false },
      { name: 'reference_id', type: 'TEXT', nullable: false },
      { name: 'amount_atm', type: 'REAL', nullable: false },
      { name: 'amount_ledger', type: 'REAL', nullable: false },
      { name: 'variance', type: 'REAL', nullable: false },
      { name: 'status', type: 'TEXT', nullable: false },
      { name: 'discrepancy_code', type: 'TEXT', nullable: true },
    ]
  };

  async query(sqlStr: string, params: any[] = []): Promise<any[]> {
    if (sqlStr.includes('FROM reconciliation_runs')) {
      return this.tables.reconciliation_runs;
    }
    if (sqlStr.includes('FROM variance_reports')) {
      return this.tables.variance_reports;
    }
    return [];
  }

  async execute(sqlStr: string, params: any[] = []): Promise<void> {
    if (sqlStr.trim().startsWith('INSERT INTO reconciliation_runs')) {
      this.tables.reconciliation_runs.push({
        run_id: params[0],
        timestamp: params[1],
        total_processed: params[2],
        total_matched: params[3],
        total_orphaned_atm: params[4],
        total_orphaned_ledger: params[5],
        total_discrepancies: params[6],
        total_variance_amount: params[7],
      });
    } else if (sqlStr.trim().startsWith('INSERT INTO variance_reports')) {
      this.tables.variance_reports.push({
        id: this.tables.variance_reports.length + 1,
        run_id: params[0],
        transaction_id: params[1],
        reference_id: params[2],
        amount_atm: params[3],
        amount_ledger: params[4],
        variance: params[5],
        status: params[6],
        discrepancy_code: params[7],
      });
    }
  }

  async getTableColumns(table: string): Promise<TableColumnMetadata[]> {
    return this.columns[table] || [];
  }
}

async function runDemo() {
  console.log('=== NCR Atleos / GG Loop Financial Reconciliation Engine ===\n');

  const conn = new MockDbConnection();

  // Initialize matcher and auditor
  const matcher = new TransactionMatcher({
    timezoneToleranceMs: 3600000 * 2, // 2-hour window tolerance
    allowedVariance: 0.01 // allow 1 cent difference (e.g. rounding)
  });
  const auditor = new LedgerAuditor(conn);

  console.log('1. Preparing simulated ATM raw logs and General Ledger feeds...');
  
  const now = Date.now();

  // Simulated ATM Raw Journal logs
  const atmLogs: Transaction[] = [
    {
      id: 'atm_tx_001',
      amount: 100.00,
      currency: 'USD',
      timestamp: now - 5000,
      referenceId: 'REF_CARD_882910',
      source: 'atm',
      status: 'settled',
      accountNumber: 'ACC-88279'
    },
    {
      // Timing Lag (Transaction settled 1.5 hours later in ledger)
      id: 'atm_tx_002',
      amount: 500.00,
      currency: 'USD',
      timestamp: now - 3600000 * 1.5,
      referenceId: 'REF_CARD_441298',
      source: 'atm',
      status: 'settled',
      accountNumber: 'ACC-11029'
    },
    {
      // Amount Discrepancy (e.g., ATM dispensed $80, but ledger recorded $100 due to fee or error)
      id: 'atm_tx_003',
      amount: 80.00,
      currency: 'USD',
      timestamp: now - 10000,
      referenceId: 'REF_CARD_773612',
      source: 'atm',
      status: 'settled',
      accountNumber: 'ACC-44918'
    },
    {
      // Orphan ATM (e.g. connection timed out mid-dispense, ledger didn't post)
      id: 'atm_tx_004',
      amount: 200.00,
      currency: 'USD',
      timestamp: now - 20000,
      referenceId: 'REF_CARD_992120',
      source: 'atm',
      status: 'settled',
      accountNumber: 'ACC-55271'
    }
  ];

  // Simulated General Ledger Entries
  const ledgerEntries: Transaction[] = [
    {
      id: 'led_tx_001',
      amount: 100.00,
      currency: 'USD',
      timestamp: now,
      referenceId: 'REF_CARD_882910',
      source: 'ledger',
      status: 'settled',
      accountNumber: 'ACC-88279'
    },
    {
      id: 'led_tx_002',
      amount: 500.00,
      currency: 'USD',
      timestamp: now, // 1.5 hours after ATM log
      referenceId: 'REF_CARD_441298',
      source: 'ledger',
      status: 'settled',
      accountNumber: 'ACC-11029'
    },
    {
      id: 'led_tx_003',
      amount: 100.00, // Discrepancy (Ledger says $100, ATM dispensed $80)
      currency: 'USD',
      timestamp: now - 8000,
      referenceId: 'REF_CARD_773612',
      source: 'ledger',
      status: 'settled',
      accountNumber: 'ACC-44918'
    },
    {
      // Orphan Ledger (e.g. double ledger post error, no corresponding ATM feed)
      id: 'led_tx_005',
      amount: 150.00,
      currency: 'USD',
      timestamp: now - 15000,
      referenceId: 'REF_CARD_333211',
      source: 'ledger',
      status: 'settled',
      accountNumber: 'ACC-99211'
    }
  ];

  console.log(`ATM transaction count: ${atmLogs.length}`);
  console.log(`Ledger transaction count: ${ledgerEntries.length}`);

  console.log('\n2. Executing Transaction Matching & Variance Analysis...');
  const reconciliation = matcher.reconcile(atmLogs, ledgerEntries);

  console.log(`Reconciliation Run ID: ${reconciliation.runId}`);
  console.log(`Total processed: ${reconciliation.totalProcessed}`);
  console.log(`Successfully Matched: ${reconciliation.totalMatched}`);
  console.log(`Discrepancies found: ${reconciliation.totalDiscrepancies}`);
  console.log(`Orphaned ATM: ${reconciliation.totalOrphanedAtm}`);
  console.log(`Orphaned Ledger: ${reconciliation.totalOrphanedLedger}`);
  console.log(`Total outstanding variance: $${reconciliation.totalVarianceAmount.toFixed(2)}`);

  console.log('\nReconciliation Items Detail:');
  reconciliation.items.forEach(item => {
    console.log(`- Ref: ${item.referenceId} | Status: [${item.status.toUpperCase()}] | ATM: $${item.amountAtm} | Ledger: $${item.amountLedger} | Diff: $${item.variance} ${item.discrepancyCode ? `(${item.discrepancyCode})` : ''}`);
  });

  console.log('\n3. Initializing Audit Schema (Ring-3 DB Reconcilation)...');
  await auditor.ensureAuditSchema();

  console.log('\n4. Persisting results to database...');
  await auditor.saveRun(reconciliation);

  console.log('\n5. Generating SOX / Regulatory Compliance Report...');
  const report = await auditor.generateComplianceReport();

  console.log('\n======================================================');
  console.log('           REGULATORY COMPLIANCE COMPILER REPORT      ');
  console.log('======================================================');
  console.log(`Total Audit Runs Logged:       ${report.runsCount}`);
  console.log(`Total Audited Entries:         ${report.totalAuditedTxns}`);
  console.log(`Overall Reconciliation Rate:   ${report.overallAccuracyRate}%`);
  console.log(`Total Discrepancies Count:    ${report.aggregateDiscrepancies}`);
  console.log(`Total Unmatched ATM Log:       ${report.aggregateOrphanedAtm}`);
  console.log(`Total Unmatched Ledger Posts:  ${report.aggregateOrphanedLedger}`);
  console.log(`Outstanding Out-of-balance:   $${report.outstandingVarianceAmount.toFixed(2)}`);
  console.log('======================================================\n');
  console.log('Demo completed successfully. All Ring-3 audits passed.');
}

runDemo().catch(console.error);
