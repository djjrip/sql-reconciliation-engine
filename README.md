# SQL Reconciliation & Financial Auditing Engine

An enterprise-grade, high-performance database schema reconciliation and financial transaction auditing engine. Inspired by transaction processing systems at **NCR Atleos** and **GG Loop**, this library provides automated transaction journal matching, Ring-3 double-entry auditing, and SOX-compliant reporting tools.

## Key Features

1. **Idempotent Schema Reconciliation**
   - Dynamic schema migration verification (`SchemaReconciler`) that matches existing database definitions and applies non-breaking changes (`ALTER TABLE ADD COLUMN`, `CREATE INDEX IF NOT EXISTS`) safely on the fly.
   - Built to decouple migration layers from third-party ORMs, making it fully independent.

2. **Dual-Feed Transaction Matching**
   - Reconciles raw ATM log feeds against the General Ledger ledger posts.
   - **Timezone & Lag Tolerance**: Flexible timestamp comparisons (e.g. matching batch transactions recorded at different times due to overnight settlement delays).
   - **Amount Variance Limits**: Captures discrepancies where ledger records do not match physical ATM journal logs (such as surcharge variances or dispense faults).
   - **Orphan Isolation**: Highlights unmatched log rows (e.g. transactions logged in the ATM journal but missing in the ledger, or ledger postings without corresponding ATM verification).

3. **SOX & Regulatory Audit Reports**
   - Automatically builds audit histories in database logs.
   - Generates overall compliance reports compiling transaction processing volume, reconciliation success rate, and unresolved out-of-balance balances.

---

## Installation

Install using npm or yarn:

```bash
npm install
```

---

## Core Architecture

```mermaid
graph TD
    A[ATM Journal Feed] --> C[Transaction Matcher]
    B[General Ledger Entries] --> C[Transaction Matcher]
    C --> D{Variance Check & Time Window}
    D -- Matched --> E[Reconciled Records]
    D -- Discrepancy --> F[Variance Reports]
    D -- Missing Ledger --> G[Orphaned ATM Logs]
    D -- Missing ATM --> H[Orphaned Ledger Posts]
    E & F & G & H --> I[Ledger Auditor]
    I --> J[(Audit Database)]
    J --> K[SOX Compliance Report Compiler]
```

---

## API Usage

### 1. Initialize Reconciler & Verify Schema

```typescript
import { SchemaReconciler, DbConnection } from 'sql-reconciliation-engine';

// Implement the DbConnection interface with your DB driver (e.g., PostgreSQL, SQLite)
const conn: DbConnection = {
  query: async (sql, params) => { /* ... */ },
  execute: async (sql, params) => { /* ... */ },
  getTableColumns: async (tableName) => { /* ... */ }
};

const reconciler = new SchemaReconciler(conn);

// Idempotently ensure a column and index exist
await reconciler.reconcileColumn('ledger_entries', 'reconciled_at', 'TIMESTAMP', true);
await reconciler.reconcileIndex('idx_ledger_reconciled', 'ledger_entries', 'reconciled_at');
```

### 2. Transaction Matching & Audit Report Simulation

Check out the full workflow by running the built-in local simulation:

```bash
npm run demo
```

Here is a simplified code snippet of the reconciliation flow:

```typescript
import { TransactionMatcher, LedgerAuditor } from 'sql-reconciliation-engine';

// 1. Instantiate the matcher with configuration parameters
const matcher = new TransactionMatcher({
  timezoneToleranceMs: 3600000 * 2, // 2-hour window tolerance
  allowedVariance: 0.01             // 1-cent variance threshold
});

// 2. Perform transaction matching
const result = matcher.reconcile(atmLogs, ledgerEntries);

// 3. Persist the reconciliation runs and variance reports
const auditor = new LedgerAuditor(conn);
await auditor.saveRun(result);

// 4. Generate SOX Regulatory Audit Report
const complianceReport = await auditor.generateComplianceReport();
console.log(`Reconciliation Success Rate: ${complianceReport.overallAccuracyRate}%`);
```

---

## Need Help With Reconciliation or Payment Ops?

* **$150 Trial — Payment Ops Review:** Focused review of ledger matching, variance handling, and schema safety — **[Book via Payment Ops](https://djjrip.github.io/payment-ops.html)**
* **$499 Audit — Reliability & Webhook Audit:** End-to-end payment flow audit with remediation guidance — **[View Audit Options](https://djjrip.github.io/audit.html)**
* **Scoped Engineering Sprints:** **[djjrip.github.io/hire-now.html](https://djjrip.github.io/hire-now.html)** | **[jquindao1@icloud.com](mailto:jquindao1@icloud.com?subject=SQL%20Reconciliation%20Audit)**

---

## License

MIT
