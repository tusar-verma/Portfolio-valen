import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// A-10': un estante de obra tiene work y no series; uno de serie, al revés.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "shelves" ADD CONSTRAINT "shelves_kind_check" CHECK (
     (kind = 'work' AND work_id IS NOT NULL AND series_id IS NULL)
     OR (kind = 'series' AND series_id IS NOT NULL AND work_id IS NULL)
   );`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "shelves" DROP CONSTRAINT "shelves_kind_check";`)
}
