export interface Transaction {
  id: string;
  amount: number;
  currency: string;
  timestamp: number;
  referenceId: string;
  source: 'atm' | 'ledger';
  status: 'pending' | 'settled' | 'reversed';
  accountNumber: string;
}

export interface VarianceReport {
  transactionId: string;
  referenceId: string;
  amountAtm: number;
  amountLedger: number;
  variance: number;
  status: 'matched' | 'discrepancy' | 'orphaned_atm' | 'orphaned_ledger';
  discrepancyCode?: 'AMOUNT_MISMATCH' | 'MISSING_LEDGER_RECORD' | 'MISSING_ATM_RECORD' | 'TIMING_LAG';
}

export interface ReconciliationResult {
  runId: string;
  timestamp: string;
  totalProcessed: number;
  totalMatched: number;
  totalOrphanedAtm: number;
  totalOrphanedLedger: number;
  totalDiscrepancies: number;
  totalVarianceAmount: number;
  items: VarianceReport[];
}

export interface TableColumnMetadata {
  name: string;
  type: string;
  nullable: boolean;
  defaultValue?: string;
}

export interface SchemaReconciliationResult {
  table: string;
  action: 'added_column' | 'added_index' | 'no_change' | 'error';
  target: string;
  success: boolean;
  message: string;
}
