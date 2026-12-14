import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "audio" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"prefix" varchar DEFAULT 'audio',
  	"_objectkey" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric
  );
  
  CREATE TABLE "mascot_sounds" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"file_id" integer NOT NULL
  );
  
  ALTER TABLE "visual_objects" DROP CONSTRAINT "visual_objects_audio_id_media_id_fk";
  
  DROP INDEX "visual_objects_audio_idx";
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "audio_id" integer;
  ALTER TABLE "mascot" ADD COLUMN "size" numeric DEFAULT 8;
  ALTER TABLE "mascot_sounds" ADD CONSTRAINT "mascot_sounds_file_id_audio_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."audio"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "mascot_sounds" ADD CONSTRAINT "mascot_sounds_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."mascot"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "audio_updated_at_idx" ON "audio" USING btree ("updated_at");
  CREATE INDEX "audio_created_at_idx" ON "audio" USING btree ("created_at");
  CREATE UNIQUE INDEX "audio_filename_idx" ON "audio" USING btree ("filename");
  CREATE INDEX "mascot_sounds_order_idx" ON "mascot_sounds" USING btree ("_order");
  CREATE INDEX "mascot_sounds_parent_id_idx" ON "mascot_sounds" USING btree ("_parent_id");
  CREATE INDEX "mascot_sounds_file_idx" ON "mascot_sounds" USING btree ("file_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_audio_fk" FOREIGN KEY ("audio_id") REFERENCES "public"."audio"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_audio_id_idx" ON "payload_locked_documents_rels" USING btree ("audio_id");
  ALTER TABLE "visual_objects" DROP COLUMN "audio_id";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "audio" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "mascot_sounds" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "audio" CASCADE;
  DROP TABLE "mascot_sounds" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_audio_fk";
  
  DROP INDEX "payload_locked_documents_rels_audio_id_idx";
  ALTER TABLE "visual_objects" ADD COLUMN "audio_id" integer;
  ALTER TABLE "visual_objects" ADD CONSTRAINT "visual_objects_audio_id_media_id_fk" FOREIGN KEY ("audio_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "visual_objects_audio_idx" ON "visual_objects" USING btree ("audio_id");
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "audio_id";
  ALTER TABLE "mascot" DROP COLUMN "size";`)
}
