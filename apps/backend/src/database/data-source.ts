import { config } from 'dotenv';
import { DataSource, DataSourceOptions } from 'typeorm';

config();

export const dataSourceOptions: DataSourceOptions = {
  type: 'postgres',
  host: process.env.DB_HOST ?? 'localhost',
  port: parseInt(process.env.DB_PORT ?? '5432', 10),
  username: process.env.DB_USERNAME ?? 'postgres',
  password: process.env.DB_PASSWORD ?? 'postgres',
  database: process.env.DB_NAME ?? 'budget',
  entities: [__dirname + '/../**/*.entity{.ts,.js}'],
  migrations: [__dirname + '/../../migrations/**/*{.ts,.js}'],
  synchronize: false,
};

/**
 * Options used by the running NestJS application. Identical to
 * `dataSourceOptions`, minus the `migrations` glob: the app never runs
 * migrations itself (that's a manual `npm run migration:run` step), and
 * having TypeORM resolve the migration files at boot can crash under
 * `tsx`'s ESM/CJS interop (ERR_REQUIRE_ESM_RACE_CONDITION).
 */
export const appDataSourceOptions: DataSourceOptions = {
  ...dataSourceOptions,
  migrations: [],
};

export default new DataSource(dataSourceOptions);
