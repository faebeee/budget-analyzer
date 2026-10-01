import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';

/**
 * Ensures the database has what's needed for the trigram-based category
 * suggestion feature (see TransactionsService#suggestCategory):
 * - the `pg_trgm` extension, which provides the `similarity()` function.
 * - a GIN trigram index on `transaction.description`, so similarity lookups
 *   against potentially large transaction histories stay fast.
 *
 * The project manages its schema via `synchronize`/`schema:sync` rather than
 * versioned migrations, so this runs idempotently on application startup
 * instead of living in a migration file.
 */
@Injectable()
export class CategorySuggestionSchemaInitializer implements OnModuleInit {
  private readonly logger = new Logger(CategorySuggestionSchemaInitializer.name);

  constructor(private readonly dataSource: DataSource) {}

  async onModuleInit() {
    try {
      await this.dataSource.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      await this.dataSource.query(
        `CREATE INDEX IF NOT EXISTS idx_transaction_description_trgm
         ON "transaction" USING gin (description gin_trgm_ops)`,
      );
    } catch (error) {
      this.logger.warn(
        `Could not ensure pg_trgm extension/index for category suggestions: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
