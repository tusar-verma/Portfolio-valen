import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "entrance" ADD COLUMN "scene_bleed" numeric DEFAULT 0;
  ALTER TABLE "entrance" ADD COLUMN "layout_version" numeric DEFAULT 0;
  ALTER TABLE "hall" ADD COLUMN "scene_bleed" numeric DEFAULT 0;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "entrance" DROP COLUMN "scene_bleed";
  ALTER TABLE "entrance" DROP COLUMN "layout_version";
  ALTER TABLE "hall" DROP COLUMN "scene_bleed";`)
}
