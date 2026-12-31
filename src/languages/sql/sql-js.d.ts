/** The few parts of sql.js that are used here. */
declare module 'sql.js' {
  export type Cell = number | string | Uint8Array | null

  export interface Prepared {
    step(): boolean
    get(): Cell[]
    getColumnNames(): string[]
    free(): boolean
  }

  export interface Database {
    run(sql: string): Database
    prepare(sql: string): Prepared
    getRowsModified(): number
    close(): void
  }

  export interface SqlJs {
    Database: new () => Database
  }

  export default function initSqlJs(config?: { locateFile?: (file: string) => string }): Promise<SqlJs>
}
