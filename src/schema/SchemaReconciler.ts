import { TableColumnMetadata, SchemaReconciliationResult } from '../types.js';

export interface DbConnection {
  query(sqlStr: string, params?: any[]): Promise<any[]>;
  execute(sqlStr: string, params?: any[]): Promise<void>;
  getTableColumns(table: string): Promise<TableColumnMetadata[]>;
}

export class SchemaReconciler {
  private conn: DbConnection;

  constructor(conn: DbConnection) {
    this.conn = conn;
  }

  /**
   * Reconcile a single column in a database table.
   * If it doesn't exist, execute an ALTER TABLE ADD COLUMN.
   */
  async reconcileColumn(
    table: string,
    columnName: string,
    columnType: string,
    nullable: boolean = true
  ): Promise<SchemaReconciliationResult> {
    try {
      const columns = await this.conn.getTableColumns(table);
      const exists = columns.some(c => c.name.toLowerCase() === columnName.toLowerCase());

      if (exists) {
        return {
          table,
          action: 'no_change',
          target: columnName,
          success: true,
          message: `Column '${columnName}' already exists in table '${table}'.`,
        };
      }

      console.log(`[Reconciler] Column '${columnName}' is missing in table '${table}'. Adding it...`);
      const nullConstraint = nullable ? '' : ' NOT NULL';
      const sqlStr = `ALTER TABLE ${table} ADD COLUMN ${columnName} ${columnType}${nullConstraint}`;
      
      await this.conn.execute(sqlStr);

      return {
        table,
        action: 'added_column',
        target: columnName,
        success: true,
        message: `Successfully added column '${columnName}' to table '${table}'.`,
      };
    } catch (error: any) {
      console.error(`[Reconciler] ❌ Failed to reconcile column '${columnName}' in table '${table}':`, error.message);
      return {
        table,
        action: 'error',
        target: columnName,
        success: false,
        message: error.message,
      };
    }
  }

  /**
   * Reconcile a partial/unique index on a table.
   * Ensures idempotency/double-entry protection.
   */
  async reconcileIndex(
    indexName: string,
    table: string,
    column: string,
    unique: boolean = false,
    whereClause?: string
  ): Promise<SchemaReconciliationResult> {
    try {
      console.log(`[Reconciler] Creating index '${indexName}' on ${table}(${column}) if not exists...`);
      
      const uniqueKeyword = unique ? 'UNIQUE' : '';
      const filterClause = whereClause ? ` WHERE ${whereClause}` : '';
      
      // PostgreSQL / SQLite standard "CREATE INDEX IF NOT EXISTS"
      const sqlStr = `CREATE ${uniqueKeyword} INDEX IF NOT EXISTS ${indexName} ON ${table}(${column})${filterClause}`;
      
      await this.conn.execute(sqlStr);

      return {
        table,
        action: 'added_index',
        target: indexName,
        success: true,
        message: `Successfully reconciled index '${indexName}' on table '${table}'.`,
      };
    } catch (error: any) {
      console.error(`[Reconciler] ❌ Failed to reconcile index '${indexName}' on table '${table}':`, error.message);
      return {
        table,
        action: 'error',
        target: indexName,
        success: false,
        message: error.message,
      };
    }
  }
}
