import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_areas_mascot_spots_side" AS ENUM('left', 'right', 'bottom');
  CREATE TYPE "public"."enum_areas_status" AS ENUM('active', 'disabled', 'archived');
  CREATE TYPE "public"."enum_works_images_role" AS ENUM('principal', 'detalle', 'proceso', 'ambiente');
  CREATE TYPE "public"."enum_works_status" AS ENUM('draft', 'published', 'archived');
  CREATE TYPE "public"."enum_series_status" AS ENUM('draft', 'published', 'archived');
  CREATE TYPE "public"."enum_shelves_kind" AS ENUM('work', 'series');
  CREATE TYPE "public"."enum_shelves_text_mode" AS ENUM('auto', 'custom');
  CREATE TYPE "public"."enum_shelves_text_anchor" AS ENUM('left', 'right', 'below', 'free');
  CREATE TYPE "public"."enum_visual_objects_category" AS ENUM('door', 'shelf', 'background', 'mascot', 'decoration', 'frame');
  CREATE TYPE "public"."enum_visual_objects_status" AS ENUM('active', 'archived');
  CREATE TYPE "public"."enum_visual_objects_background_mode" AS ENUM('repeat-y', 'cover', 'layers');
  CREATE TYPE "public"."enum_entrance_mascot_spots_side" AS ENUM('left', 'right', 'bottom');
  CREATE TYPE "public"."enum_entrance_scene_aspect" AS ENUM('16/9', '4/3', '3/2', '1/1');
  CREATE TYPE "public"."enum_hall_mascot_spots_side" AS ENUM('left', 'right', 'bottom');
  CREATE TYPE "public"."enum_hall_scene_aspect" AS ENUM('16/9', '4/3', '3/2', '1/1');
  CREATE TABLE "areas_mascot_spots" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"x" numeric NOT NULL,
  	"y" numeric NOT NULL,
  	"side" "enum_areas_mascot_spots_side" DEFAULT 'bottom' NOT NULL
  );
  
  CREATE TABLE "areas" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"slug" varchar,
  	"status" "enum_areas_status" DEFAULT 'disabled' NOT NULL,
  	"intro" jsonb,
  	"door_id" integer,
  	"background_id" integer,
  	"default_shelf_type_id" integer,
  	"hall_placement_x" numeric,
  	"hall_placement_y" numeric,
  	"hall_placement_width" numeric,
  	"hall_placement_z" numeric DEFAULT 0,
  	"hall_placement_layer" numeric DEFAULT 0,
  	"mascot_enabled" boolean DEFAULT true,
  	"layout_version" numeric DEFAULT 0,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "works_images" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"media_id" integer NOT NULL,
  	"role" "enum_works_images_role" DEFAULT 'principal' NOT NULL,
  	"caption" varchar
  );
  
  CREATE TABLE "works" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"slug" varchar,
  	"area_id" integer NOT NULL,
  	"status" "enum_works_status" DEFAULT 'draft' NOT NULL,
  	"show_in_storage" boolean DEFAULT false,
  	"date_year" numeric,
  	"date_month" numeric,
  	"date_circa" boolean DEFAULT false,
  	"technique" varchar,
  	"materials" varchar,
  	"dimensions" varchar,
  	"short_description" varchar,
  	"description" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "works_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"tags_id" integer
  );
  
  CREATE TABLE "series" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"slug" varchar,
  	"status" "enum_series_status" DEFAULT 'draft' NOT NULL,
  	"short_description" varchar,
  	"description" jsonb,
  	"cover_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "series_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"works_id" integer
  );
  
  CREATE TABLE "shelves_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"work_id" integer NOT NULL,
  	"scale" numeric DEFAULT 1,
  	"offset_x" numeric DEFAULT 0,
  	"offset_y" numeric DEFAULT 0
  );
  
  CREATE TABLE "shelves" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"area_id" integer NOT NULL,
  	"kind" "enum_shelves_kind" NOT NULL,
  	"work_id" integer,
  	"series_id" integer,
  	"grid_x" numeric DEFAULT 0 NOT NULL,
  	"grid_y" numeric DEFAULT 0 NOT NULL,
  	"grid_w" numeric DEFAULT 6 NOT NULL,
  	"grid_h" numeric DEFAULT 4 NOT NULL,
  	"max_visible" numeric,
  	"shelf_type_id" integer,
  	"text_mode" "enum_shelves_text_mode" DEFAULT 'auto',
  	"text_custom" jsonb,
  	"text_anchor" "enum_shelves_text_anchor" DEFAULT 'below',
  	"text_span" numeric,
  	"text_free_grid_x" numeric,
  	"text_free_grid_y" numeric,
  	"text_free_grid_w" numeric,
  	"text_free_grid_h" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "visual_objects_states" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"media_id" integer NOT NULL,
  	"loop" boolean DEFAULT false
  );
  
  CREATE TABLE "visual_objects_layers" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"media_id" integer,
  	"depth" numeric DEFAULT 0
  );
  
  CREATE TABLE "visual_objects" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"category" "enum_visual_objects_category" NOT NULL,
  	"status" "enum_visual_objects_status" DEFAULT 'active' NOT NULL,
  	"shelf_parts_left_id" integer,
  	"shelf_parts_middle_id" integer,
  	"shelf_parts_right_id" integer,
  	"shelf_parts_support_line_y" numeric,
  	"background_mode" "enum_visual_objects_background_mode" DEFAULT 'cover',
  	"audio_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "tags" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"slug" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "site_social" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"url" varchar NOT NULL
  );
  
  CREATE TABLE "site" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"about" jsonb,
  	"contact" varchar,
  	"seo_description" varchar,
  	"seo_image_id" integer,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "entrance_scene_layers_objects" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"visual_id" integer NOT NULL,
  	"x" numeric DEFAULT 0,
  	"y" numeric DEFAULT 0,
  	"width" numeric,
  	"z" numeric DEFAULT 0,
  	"link" varchar
  );
  
  CREATE TABLE "entrance_scene_layers" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"depth" numeric DEFAULT 0
  );
  
  CREATE TABLE "entrance_mascot_spots" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"x" numeric NOT NULL,
  	"y" numeric NOT NULL,
  	"side" "enum_entrance_mascot_spots_side" DEFAULT 'bottom' NOT NULL
  );
  
  CREATE TABLE "entrance" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"scene_aspect" "enum_entrance_scene_aspect" DEFAULT '16/9',
  	"mascot_enabled" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "hall_scene_layers_objects" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"visual_id" integer NOT NULL,
  	"x" numeric DEFAULT 0,
  	"y" numeric DEFAULT 0,
  	"width" numeric,
  	"z" numeric DEFAULT 0,
  	"link" varchar
  );
  
  CREATE TABLE "hall_scene_layers" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"depth" numeric DEFAULT 0
  );
  
  CREATE TABLE "hall_mascot_spots" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"x" numeric NOT NULL,
  	"y" numeric NOT NULL,
  	"side" "enum_hall_mascot_spots_side" DEFAULT 'bottom' NOT NULL
  );
  
  CREATE TABLE "hall" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"background_id" integer,
  	"scene_aspect" "enum_hall_scene_aspect" DEFAULT '16/9',
  	"mascot_enabled" boolean DEFAULT true,
  	"layout_version" numeric DEFAULT 0,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "mascot_phrases" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"text" varchar NOT NULL
  );
  
  CREATE TABLE "mascot" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"visual_id" integer,
  	"min_delay" numeric DEFAULT 20,
  	"max_delay" numeric DEFAULT 60,
  	"chance" numeric DEFAULT 0.5,
  	"enabled" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "storage" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"enabled" boolean DEFAULT false,
  	"door_id" integer,
  	"hall_placement_x" numeric,
  	"hall_placement_y" numeric,
  	"hall_placement_width" numeric,
  	"hall_placement_z" numeric DEFAULT 0,
  	"hall_placement_layer" numeric DEFAULT 0,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "media" ADD COLUMN "credit" varchar;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "areas_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "works_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "series_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "shelves_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "visual_objects_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "tags_id" integer;
  ALTER TABLE "areas_mascot_spots" ADD CONSTRAINT "areas_mascot_spots_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."areas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "areas" ADD CONSTRAINT "areas_door_id_visual_objects_id_fk" FOREIGN KEY ("door_id") REFERENCES "public"."visual_objects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "areas" ADD CONSTRAINT "areas_background_id_visual_objects_id_fk" FOREIGN KEY ("background_id") REFERENCES "public"."visual_objects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "areas" ADD CONSTRAINT "areas_default_shelf_type_id_visual_objects_id_fk" FOREIGN KEY ("default_shelf_type_id") REFERENCES "public"."visual_objects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "works_images" ADD CONSTRAINT "works_images_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "works_images" ADD CONSTRAINT "works_images_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "works" ADD CONSTRAINT "works_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "works_rels" ADD CONSTRAINT "works_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "works_rels" ADD CONSTRAINT "works_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "series" ADD CONSTRAINT "series_cover_id_media_id_fk" FOREIGN KEY ("cover_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "series_rels" ADD CONSTRAINT "series_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."series"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "series_rels" ADD CONSTRAINT "series_rels_works_fk" FOREIGN KEY ("works_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "shelves_items" ADD CONSTRAINT "shelves_items_work_id_works_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."works"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "shelves_items" ADD CONSTRAINT "shelves_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."shelves"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "shelves" ADD CONSTRAINT "shelves_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "shelves" ADD CONSTRAINT "shelves_work_id_works_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."works"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "shelves" ADD CONSTRAINT "shelves_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "shelves" ADD CONSTRAINT "shelves_shelf_type_id_visual_objects_id_fk" FOREIGN KEY ("shelf_type_id") REFERENCES "public"."visual_objects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "visual_objects_states" ADD CONSTRAINT "visual_objects_states_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "visual_objects_states" ADD CONSTRAINT "visual_objects_states_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."visual_objects"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "visual_objects_layers" ADD CONSTRAINT "visual_objects_layers_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "visual_objects_layers" ADD CONSTRAINT "visual_objects_layers_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."visual_objects"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "visual_objects" ADD CONSTRAINT "visual_objects_shelf_parts_left_id_media_id_fk" FOREIGN KEY ("shelf_parts_left_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "visual_objects" ADD CONSTRAINT "visual_objects_shelf_parts_middle_id_media_id_fk" FOREIGN KEY ("shelf_parts_middle_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "visual_objects" ADD CONSTRAINT "visual_objects_shelf_parts_right_id_media_id_fk" FOREIGN KEY ("shelf_parts_right_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "visual_objects" ADD CONSTRAINT "visual_objects_audio_id_media_id_fk" FOREIGN KEY ("audio_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "site_social" ADD CONSTRAINT "site_social_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site" ADD CONSTRAINT "site_seo_image_id_media_id_fk" FOREIGN KEY ("seo_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "entrance_scene_layers_objects" ADD CONSTRAINT "entrance_scene_layers_objects_visual_id_visual_objects_id_fk" FOREIGN KEY ("visual_id") REFERENCES "public"."visual_objects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "entrance_scene_layers_objects" ADD CONSTRAINT "entrance_scene_layers_objects_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."entrance_scene_layers"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "entrance_scene_layers" ADD CONSTRAINT "entrance_scene_layers_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."entrance"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "entrance_mascot_spots" ADD CONSTRAINT "entrance_mascot_spots_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."entrance"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "hall_scene_layers_objects" ADD CONSTRAINT "hall_scene_layers_objects_visual_id_visual_objects_id_fk" FOREIGN KEY ("visual_id") REFERENCES "public"."visual_objects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "hall_scene_layers_objects" ADD CONSTRAINT "hall_scene_layers_objects_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."hall_scene_layers"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "hall_scene_layers" ADD CONSTRAINT "hall_scene_layers_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."hall"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "hall_mascot_spots" ADD CONSTRAINT "hall_mascot_spots_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."hall"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "hall" ADD CONSTRAINT "hall_background_id_visual_objects_id_fk" FOREIGN KEY ("background_id") REFERENCES "public"."visual_objects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "mascot_phrases" ADD CONSTRAINT "mascot_phrases_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."mascot"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "mascot" ADD CONSTRAINT "mascot_visual_id_visual_objects_id_fk" FOREIGN KEY ("visual_id") REFERENCES "public"."visual_objects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "storage" ADD CONSTRAINT "storage_door_id_visual_objects_id_fk" FOREIGN KEY ("door_id") REFERENCES "public"."visual_objects"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "areas_mascot_spots_order_idx" ON "areas_mascot_spots" USING btree ("_order");
  CREATE INDEX "areas_mascot_spots_parent_id_idx" ON "areas_mascot_spots" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "areas_slug_idx" ON "areas" USING btree ("slug");
  CREATE INDEX "areas_status_idx" ON "areas" USING btree ("status");
  CREATE INDEX "areas_door_idx" ON "areas" USING btree ("door_id");
  CREATE INDEX "areas_background_idx" ON "areas" USING btree ("background_id");
  CREATE INDEX "areas_default_shelf_type_idx" ON "areas" USING btree ("default_shelf_type_id");
  CREATE INDEX "areas_updated_at_idx" ON "areas" USING btree ("updated_at");
  CREATE INDEX "areas_created_at_idx" ON "areas" USING btree ("created_at");
  CREATE INDEX "works_images_order_idx" ON "works_images" USING btree ("_order");
  CREATE INDEX "works_images_parent_id_idx" ON "works_images" USING btree ("_parent_id");
  CREATE INDEX "works_images_media_idx" ON "works_images" USING btree ("media_id");
  CREATE UNIQUE INDEX "works_slug_idx" ON "works" USING btree ("slug");
  CREATE INDEX "works_area_idx" ON "works" USING btree ("area_id");
  CREATE INDEX "works_status_idx" ON "works" USING btree ("status");
  CREATE INDEX "works_updated_at_idx" ON "works" USING btree ("updated_at");
  CREATE INDEX "works_created_at_idx" ON "works" USING btree ("created_at");
  CREATE INDEX "works_rels_order_idx" ON "works_rels" USING btree ("order");
  CREATE INDEX "works_rels_parent_idx" ON "works_rels" USING btree ("parent_id");
  CREATE INDEX "works_rels_path_idx" ON "works_rels" USING btree ("path");
  CREATE INDEX "works_rels_tags_id_idx" ON "works_rels" USING btree ("tags_id");
  CREATE UNIQUE INDEX "series_slug_idx" ON "series" USING btree ("slug");
  CREATE INDEX "series_status_idx" ON "series" USING btree ("status");
  CREATE INDEX "series_cover_idx" ON "series" USING btree ("cover_id");
  CREATE INDEX "series_updated_at_idx" ON "series" USING btree ("updated_at");
  CREATE INDEX "series_created_at_idx" ON "series" USING btree ("created_at");
  CREATE INDEX "series_rels_order_idx" ON "series_rels" USING btree ("order");
  CREATE INDEX "series_rels_parent_idx" ON "series_rels" USING btree ("parent_id");
  CREATE INDEX "series_rels_path_idx" ON "series_rels" USING btree ("path");
  CREATE INDEX "series_rels_works_id_idx" ON "series_rels" USING btree ("works_id");
  CREATE INDEX "shelves_items_order_idx" ON "shelves_items" USING btree ("_order");
  CREATE INDEX "shelves_items_parent_id_idx" ON "shelves_items" USING btree ("_parent_id");
  CREATE INDEX "shelves_items_work_idx" ON "shelves_items" USING btree ("work_id");
  CREATE INDEX "shelves_area_idx" ON "shelves" USING btree ("area_id");
  CREATE UNIQUE INDEX "shelves_work_idx" ON "shelves" USING btree ("work_id");
  CREATE INDEX "shelves_series_idx" ON "shelves" USING btree ("series_id");
  CREATE INDEX "shelves_shelf_type_idx" ON "shelves" USING btree ("shelf_type_id");
  CREATE INDEX "shelves_updated_at_idx" ON "shelves" USING btree ("updated_at");
  CREATE INDEX "shelves_created_at_idx" ON "shelves" USING btree ("created_at");
  CREATE UNIQUE INDEX "area_series_idx" ON "shelves" USING btree ("area_id","series_id");
  CREATE INDEX "visual_objects_states_order_idx" ON "visual_objects_states" USING btree ("_order");
  CREATE INDEX "visual_objects_states_parent_id_idx" ON "visual_objects_states" USING btree ("_parent_id");
  CREATE INDEX "visual_objects_states_media_idx" ON "visual_objects_states" USING btree ("media_id");
  CREATE INDEX "visual_objects_layers_order_idx" ON "visual_objects_layers" USING btree ("_order");
  CREATE INDEX "visual_objects_layers_parent_id_idx" ON "visual_objects_layers" USING btree ("_parent_id");
  CREATE INDEX "visual_objects_layers_media_idx" ON "visual_objects_layers" USING btree ("media_id");
  CREATE INDEX "visual_objects_category_idx" ON "visual_objects" USING btree ("category");
  CREATE INDEX "visual_objects_shelf_parts_shelf_parts_left_idx" ON "visual_objects" USING btree ("shelf_parts_left_id");
  CREATE INDEX "visual_objects_shelf_parts_shelf_parts_middle_idx" ON "visual_objects" USING btree ("shelf_parts_middle_id");
  CREATE INDEX "visual_objects_shelf_parts_shelf_parts_right_idx" ON "visual_objects" USING btree ("shelf_parts_right_id");
  CREATE INDEX "visual_objects_audio_idx" ON "visual_objects" USING btree ("audio_id");
  CREATE INDEX "visual_objects_updated_at_idx" ON "visual_objects" USING btree ("updated_at");
  CREATE INDEX "visual_objects_created_at_idx" ON "visual_objects" USING btree ("created_at");
  CREATE UNIQUE INDEX "tags_slug_idx" ON "tags" USING btree ("slug");
  CREATE INDEX "tags_updated_at_idx" ON "tags" USING btree ("updated_at");
  CREATE INDEX "tags_created_at_idx" ON "tags" USING btree ("created_at");
  CREATE INDEX "site_social_order_idx" ON "site_social" USING btree ("_order");
  CREATE INDEX "site_social_parent_id_idx" ON "site_social" USING btree ("_parent_id");
  CREATE INDEX "site_seo_seo_image_idx" ON "site" USING btree ("seo_image_id");
  CREATE INDEX "entrance_scene_layers_objects_order_idx" ON "entrance_scene_layers_objects" USING btree ("_order");
  CREATE INDEX "entrance_scene_layers_objects_parent_id_idx" ON "entrance_scene_layers_objects" USING btree ("_parent_id");
  CREATE INDEX "entrance_scene_layers_objects_visual_idx" ON "entrance_scene_layers_objects" USING btree ("visual_id");
  CREATE INDEX "entrance_scene_layers_order_idx" ON "entrance_scene_layers" USING btree ("_order");
  CREATE INDEX "entrance_scene_layers_parent_id_idx" ON "entrance_scene_layers" USING btree ("_parent_id");
  CREATE INDEX "entrance_mascot_spots_order_idx" ON "entrance_mascot_spots" USING btree ("_order");
  CREATE INDEX "entrance_mascot_spots_parent_id_idx" ON "entrance_mascot_spots" USING btree ("_parent_id");
  CREATE INDEX "hall_scene_layers_objects_order_idx" ON "hall_scene_layers_objects" USING btree ("_order");
  CREATE INDEX "hall_scene_layers_objects_parent_id_idx" ON "hall_scene_layers_objects" USING btree ("_parent_id");
  CREATE INDEX "hall_scene_layers_objects_visual_idx" ON "hall_scene_layers_objects" USING btree ("visual_id");
  CREATE INDEX "hall_scene_layers_order_idx" ON "hall_scene_layers" USING btree ("_order");
  CREATE INDEX "hall_scene_layers_parent_id_idx" ON "hall_scene_layers" USING btree ("_parent_id");
  CREATE INDEX "hall_mascot_spots_order_idx" ON "hall_mascot_spots" USING btree ("_order");
  CREATE INDEX "hall_mascot_spots_parent_id_idx" ON "hall_mascot_spots" USING btree ("_parent_id");
  CREATE INDEX "hall_background_idx" ON "hall" USING btree ("background_id");
  CREATE INDEX "mascot_phrases_order_idx" ON "mascot_phrases" USING btree ("_order");
  CREATE INDEX "mascot_phrases_parent_id_idx" ON "mascot_phrases" USING btree ("_parent_id");
  CREATE INDEX "mascot_visual_idx" ON "mascot" USING btree ("visual_id");
  CREATE INDEX "storage_door_idx" ON "storage" USING btree ("door_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_areas_fk" FOREIGN KEY ("areas_id") REFERENCES "public"."areas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_works_fk" FOREIGN KEY ("works_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_series_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_shelves_fk" FOREIGN KEY ("shelves_id") REFERENCES "public"."shelves"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_visual_objects_fk" FOREIGN KEY ("visual_objects_id") REFERENCES "public"."visual_objects"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_areas_id_idx" ON "payload_locked_documents_rels" USING btree ("areas_id");
  CREATE INDEX "payload_locked_documents_rels_works_id_idx" ON "payload_locked_documents_rels" USING btree ("works_id");
  CREATE INDEX "payload_locked_documents_rels_series_id_idx" ON "payload_locked_documents_rels" USING btree ("series_id");
  CREATE INDEX "payload_locked_documents_rels_shelves_id_idx" ON "payload_locked_documents_rels" USING btree ("shelves_id");
  CREATE INDEX "payload_locked_documents_rels_visual_objects_id_idx" ON "payload_locked_documents_rels" USING btree ("visual_objects_id");
  CREATE INDEX "payload_locked_documents_rels_tags_id_idx" ON "payload_locked_documents_rels" USING btree ("tags_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "areas_mascot_spots" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "areas" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "works_images" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "works" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "works_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "series" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "series_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "shelves_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "shelves" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "visual_objects_states" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "visual_objects_layers" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "visual_objects" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "tags" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "site_social" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "site" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "entrance_scene_layers_objects" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "entrance_scene_layers" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "entrance_mascot_spots" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "entrance" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "hall_scene_layers_objects" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "hall_scene_layers" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "hall_mascot_spots" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "hall" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "mascot_phrases" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "mascot" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "storage" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "areas_mascot_spots" CASCADE;
  DROP TABLE "areas" CASCADE;
  DROP TABLE "works_images" CASCADE;
  DROP TABLE "works" CASCADE;
  DROP TABLE "works_rels" CASCADE;
  DROP TABLE "series" CASCADE;
  DROP TABLE "series_rels" CASCADE;
  DROP TABLE "shelves_items" CASCADE;
  DROP TABLE "shelves" CASCADE;
  DROP TABLE "visual_objects_states" CASCADE;
  DROP TABLE "visual_objects_layers" CASCADE;
  DROP TABLE "visual_objects" CASCADE;
  DROP TABLE "tags" CASCADE;
  DROP TABLE "site_social" CASCADE;
  DROP TABLE "site" CASCADE;
  DROP TABLE "entrance_scene_layers_objects" CASCADE;
  DROP TABLE "entrance_scene_layers" CASCADE;
  DROP TABLE "entrance_mascot_spots" CASCADE;
  DROP TABLE "entrance" CASCADE;
  DROP TABLE "hall_scene_layers_objects" CASCADE;
  DROP TABLE "hall_scene_layers" CASCADE;
  DROP TABLE "hall_mascot_spots" CASCADE;
  DROP TABLE "hall" CASCADE;
  DROP TABLE "mascot_phrases" CASCADE;
  DROP TABLE "mascot" CASCADE;
  DROP TABLE "storage" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_areas_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_works_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_series_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_shelves_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_visual_objects_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_tags_fk";
  
  DROP INDEX "payload_locked_documents_rels_areas_id_idx";
  DROP INDEX "payload_locked_documents_rels_works_id_idx";
  DROP INDEX "payload_locked_documents_rels_series_id_idx";
  DROP INDEX "payload_locked_documents_rels_shelves_id_idx";
  DROP INDEX "payload_locked_documents_rels_visual_objects_id_idx";
  DROP INDEX "payload_locked_documents_rels_tags_id_idx";
  ALTER TABLE "media" DROP COLUMN "credit";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "areas_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "works_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "series_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "shelves_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "visual_objects_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "tags_id";
  DROP TYPE "public"."enum_areas_mascot_spots_side";
  DROP TYPE "public"."enum_areas_status";
  DROP TYPE "public"."enum_works_images_role";
  DROP TYPE "public"."enum_works_status";
  DROP TYPE "public"."enum_series_status";
  DROP TYPE "public"."enum_shelves_kind";
  DROP TYPE "public"."enum_shelves_text_mode";
  DROP TYPE "public"."enum_shelves_text_anchor";
  DROP TYPE "public"."enum_visual_objects_category";
  DROP TYPE "public"."enum_visual_objects_status";
  DROP TYPE "public"."enum_visual_objects_background_mode";
  DROP TYPE "public"."enum_entrance_mascot_spots_side";
  DROP TYPE "public"."enum_entrance_scene_aspect";
  DROP TYPE "public"."enum_hall_mascot_spots_side";
  DROP TYPE "public"."enum_hall_scene_aspect";`)
}
