import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_visual_objects_surface_kind" AS ENUM('wall', 'floor', 'ceiling', 'runner');
  ALTER TYPE "public"."enum_visual_objects_category" ADD VALUE 'surface';
  ALTER TABLE "visual_objects" ADD COLUMN "surface_kind" "enum_visual_objects_surface_kind";
  ALTER TABLE "visual_objects" ADD COLUMN "surface_repeat" numeric;
  ALTER TABLE "hall" ADD COLUMN "museum" jsonb;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // Manual: sin esto el cambio de tipo falla si hay acabados cargados (la categoría deja de existir).
  await db.execute(sql`
   DELETE FROM "visual_objects" WHERE "category" = 'surface';
   ALTER TABLE "visual_objects" ALTER COLUMN "category" SET DATA TYPE text;
  DROP TYPE "public"."enum_visual_objects_category";
  CREATE TYPE "public"."enum_visual_objects_category" AS ENUM('door', 'shelf', 'background', 'mascot', 'decoration', 'frame');
  ALTER TABLE "visual_objects" ALTER COLUMN "category" SET DATA TYPE "public"."enum_visual_objects_category" USING "category"::"public"."enum_visual_objects_category";
  ALTER TABLE "visual_objects" DROP COLUMN "surface_kind";
  ALTER TABLE "visual_objects" DROP COLUMN "surface_repeat";
  ALTER TABLE "hall" DROP COLUMN "museum";
  DROP TYPE "public"."enum_visual_objects_surface_kind";`)
}
