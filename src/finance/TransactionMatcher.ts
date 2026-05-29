import { Transaction, VarianceReport, ReconciliationResult } from '../types.js';

export interface MatcherConfig {
  timezoneToleranceMs: number; // Maximum allowed timestamp difference (e.g., for batch timing lag)
  allowedVariance: number;      // Maximum allowed variance before reporting a discrepancy (e.g., $0.00)
}

export class TransactionMatcher {
  private config: MatcherConfig;

  constructor(config: MatcherConfig = { timezoneToleranceMs: 3600000 * 24, allowedVariance: 0 }) {
    this.config = config;
  }

  /**
   * Reconciles a list of ATM transactions against a list of General Ledger transactions.
   */
  reconcile(atmTxns: Transaction[], ledgerTxns: Transaction[]): ReconciliationResult {
    const runId = `rec_run_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    const items: VarianceReport[] = [];
    
    // Group txns by referenceId
    const atmMap = new Map<string, Transaction[]>();
    const ledgerMap = new Map<string, Transaction[]>();

    for (const txn of atmTxns) {
      if (!atmMap.has(txn.referenceId)) {
        atmMap.set(txn.referenceId, []);
      }
      atmMap.get(txn.referenceId)!.push(txn);
    }

    for (const txn of ledgerTxns) {
      if (!ledgerMap.has(txn.referenceId)) {
        ledgerMap.set(txn.referenceId, []);
      }
      ledgerMap.get(txn.referenceId)!.push(txn);
    }

    const allReferenceIds = new Set([...atmMap.keys(), ...ledgerMap.keys()]);
    
    let totalMatched = 0;
    let totalOrphanedAtm = 0;
    let totalOrphanedLedger = 0;
    let totalDiscrepancies = 0;
    let totalVarianceAmount = 0;

    for (const refId of allReferenceIds) {
      const atmList = atmMap.get(refId) || [];
      const ledgerList = ledgerMap.get(refId) || [];

      // Case 1: Orphaned ATM transaction (exists in ATM logs but not in Ledger)
      if (ledgerList.length === 0) {
        for (const atm of atmList) {
          totalOrphanedAtm++;
          totalVarianceAmount += atm.amount;
          items.push({
            transactionId: atm.id,
            referenceId: refId,
            amountAtm: atm.amount,
            amountLedger: 0,
            variance: atm.amount,
            status: 'orphaned_atm',
            discrepancyCode: 'MISSING_LEDGER_RECORD',
          });
        }
        continue;
      }

      // Case 2: Orphaned Ledger transaction (exists in Ledger but not in ATM logs)
      if (atmList.length === 0) {
        for (const ledger of ledgerList) {
          totalOrphanedLedger++;
          totalVarianceAmount += ledger.amount;
          items.push({
            transactionId: ledger.id,
            referenceId: refId,
            amountAtm: 0,
            amountLedger: ledger.amount,
            variance: ledger.amount,
            status: 'orphaned_ledger',
            discrepancyCode: 'MISSING_ATM_RECORD',
          });
        }
        continue;
      }

      // Case 3: Both exist - match them up
      // We match based on closest timestamp within timezone tolerance
      const matchedLedgerIndices = new Set<number>();

      for (const atm of atmList) {
        let bestMatchIdx = -1;
        let minDiff = Infinity;

        for (let i = 0; i < ledgerList.length; i++) {
          if (matchedLedgerIndices.has(i)) continue;
          
          const timeDiff = Math.abs(atm.timestamp - ledgerList[i].timestamp);
          if (timeDiff <= this.config.timezoneToleranceMs && timeDiff < minDiff) {
            minDiff = timeDiff;
            bestMatchIdx = i;
          }
        }

        if (bestMatchIdx !== -1) {
          matchedLedgerIndices.add(bestMatchIdx);
          const ledger = ledgerList[bestMatchIdx];
          const variance = Math.abs(atm.amount - ledger.amount);

          if (variance > this.config.allowedVariance) {
            totalDiscrepancies++;
            totalVarianceAmount += variance;
            items.push({
              transactionId: atm.id,
              referenceId: refId,
              amountAtm: atm.amount,
              amountLedger: ledger.amount,
              variance: variance,
              status: 'discrepancy',
              discrepancyCode: 'AMOUNT_MISMATCH',
            });
          } else {
            // Check if there is significant timing difference that is notable (but within limits)
            const isTimingLag = minDiff > 3600000; // > 1 hour timing lag
            totalMatched++;
            items.push({
              transactionId: atm.id,
              referenceId: refId,
              amountAtm: atm.amount,
              amountLedger: ledger.amount,
              variance: 0,
              status: 'matched',
              discrepancyCode: isTimingLag ? 'TIMING_LAG' : undefined,
            });
          }
        } else {
          // No match found within timezone tolerance
          totalOrphanedAtm++;
          totalVarianceAmount += atm.amount;
          items.push({
            transactionId: atm.id,
            referenceId: refId,
            amountAtm: atm.amount,
            amountLedger: 0,
            variance: atm.amount,
            status: 'orphaned_atm',
            discrepancyCode: 'MISSING_LEDGER_RECORD',
          });
        }
      }

      // Check for remaining unmatched ledger records for this referenceId
      for (let i = 0; i < ledgerList.length; i++) {
        if (!matchedLedgerIndices.has(i)) {
          const ledger = ledgerList[i];
          totalOrphanedLedger++;
          totalVarianceAmount += ledger.amount;
          items.push({
            transactionId: ledger.id,
            referenceId: refId,
            amountAtm: 0,
            amountLedger: ledger.amount,
            variance: ledger.amount,
            status: 'orphaned_ledger',
            discrepancyCode: 'MISSING_ATM_RECORD',
          });
        }
      }
    }

    return {
      runId,
      timestamp: new Date().toISOString(),
      totalProcessed: atmTxns.length + ledgerTxns.length,
      totalMatched,
      totalOrphanedAtm,
      totalOrphanedLedger,
      totalDiscrepancies,
      totalVarianceAmount,
      items,
    };
  }
}
