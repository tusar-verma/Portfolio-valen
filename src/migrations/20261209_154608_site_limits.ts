import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site" ADD COLUMN "limits_max_shelves_per_area" numeric DEFAULT 300;
  ALTER TABLE "site" ADD COLUMN "limits_max_items_per_shelf" numeric DEFAULT 500;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site" DROP COLUMN "limits_max_shelves_per_area";
  ALTER TABLE "site" DROP COLUMN "limits_max_items_per_shelf";`)
}
