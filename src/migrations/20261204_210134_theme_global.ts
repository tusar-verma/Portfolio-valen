import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_theme_preset" AS ENUM('clasico', 'nocturno', 'bordo', 'personalizado');
  CREATE TYPE "public"."enum_theme_custom_base_preset" AS ENUM('clasico', 'nocturno', 'bordo');
  CREATE TYPE "public"."enum_theme_custom_font_display" AS ENUM('cormorant', 'fraunces', 'playfair');
  CREATE TYPE "public"."enum_theme_custom_font_text" AS ENUM('inter', 'source-sans', 'lora');
  CREATE TABLE "theme" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"preset" "enum_theme_preset" DEFAULT 'clasico' NOT NULL,
  	"custom_base_preset" "enum_theme_custom_base_preset" DEFAULT 'clasico',
  	"custom_colors_wall" varchar,
  	"custom_colors_wall_ink" varchar,
  	"custom_colors_wall_ink_muted" varchar,
  	"custom_colors_wall_accent" varchar,
  	"custom_colors_wall_link" varchar,
  	"custom_colors_floor" varchar,
  	"custom_colors_frame" varchar,
  	"custom_colors_plaque" varchar,
  	"custom_colors_plaque_ink" varchar,
  	"custom_colors_plaque_ink_muted" varchar,
  	"custom_colors_plaque_accent" varchar,
  	"custom_colors_spot" varchar,
  	"custom_font_display" "enum_theme_custom_font_display",
  	"custom_font_text" "enum_theme_custom_font_text",
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  `)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "theme" CASCADE;
  DROP TYPE "public"."enum_theme_preset";
  DROP TYPE "public"."enum_theme_custom_base_preset";
  DROP TYPE "public"."enum_theme_custom_font_display";
  DROP TYPE "public"."enum_theme_custom_font_text";`)
}
