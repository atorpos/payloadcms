import * as migration_20261101_160000_vigor_product_stones_and_sizes from './20261101_160000_vigor_product_stones_and_sizes'
import * as migration_20261117_120000_company_categories from './20261117_120000_company_categories'
import * as migration_20261222_120000_company_origins from './20261222_120000_company_origins'
import * as migration_20261222_120100_signup_companies from './20261222_120100_signup_companies'
import * as migration_20261223_120000_client_edm_status from './20261223_120000_client_edm_status'

export const migrations = [
  {
    up: migration_20261101_160000_vigor_product_stones_and_sizes.up,
    down: migration_20261101_160000_vigor_product_stones_and_sizes.down,
    name: '20261101_160000_vigor_product_stones_and_sizes',
  },
  {
    up: migration_20261117_120000_company_categories.up,
    down: migration_20261117_120000_company_categories.down,
    name: '20261117_120000_company_categories',
  },
  {
    up: migration_20261222_120000_company_origins.up,
    down: migration_20261222_120000_company_origins.down,
    name: '20261222_120000_company_origins',
  },
  {
    up: migration_20261222_120100_signup_companies.up,
    down: migration_20261222_120100_signup_companies.down,
    name: '20261222_120100_signup_companies',
  },
  {
    up: migration_20261223_120000_client_edm_status.up,
    down: migration_20261223_120000_client_edm_status.down,
    name: '20261223_120000_client_edm_status',
  },
]
