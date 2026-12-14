import * as migration_20261204_010618_init from './20261204_010618_init';
import * as migration_20261204_031034_media_sizes_storage_fields from './20261204_031034_media_sizes_storage_fields';
import * as migration_20261204_035945_media_alt_optional from './20261204_035945_media_alt_optional';
import * as migration_20261204_162754_content_model from './20261204_162754_content_model';
import * as migration_20261204_162828_shelves_kind_check from './20261204_162828_shelves_kind_check';
import * as migration_20261204_165432_users_accounts from './20261204_165432_users_accounts';
import * as migration_20261204_210134_theme_global from './20261204_210134_theme_global';
import * as migration_20261204_221119_media_poster from './20261204_221119_media_poster';
import * as migration_20261209_154608_site_limits from './20261209_154608_site_limits';
import * as migration_20261209_200220_work_show_abstract from './20261209_200220_work_show_abstract';
import * as migration_20261213_134138_museum_graph from './20261213_134138_museum_graph';
import * as migration_20261213_141804_mascot_audio from './20261213_141804_mascot_audio';
import * as migration_20261214_031354_entrance_editor from './20261214_031354_entrance_editor';

export const migrations = [
  {
    up: migration_20261204_010618_init.up,
    down: migration_20261204_010618_init.down,
    name: '20261204_010618_init',
  },
  {
    up: migration_20261204_031034_media_sizes_storage_fields.up,
    down: migration_20261204_031034_media_sizes_storage_fields.down,
    name: '20261204_031034_media_sizes_storage_fields',
  },
  {
    up: migration_20261204_035945_media_alt_optional.up,
    down: migration_20261204_035945_media_alt_optional.down,
    name: '20261204_035945_media_alt_optional',
  },
  {
    up: migration_20261204_162754_content_model.up,
    down: migration_20261204_162754_content_model.down,
    name: '20261204_162754_content_model',
  },
  {
    up: migration_20261204_162828_shelves_kind_check.up,
    down: migration_20261204_162828_shelves_kind_check.down,
    name: '20261204_162828_shelves_kind_check',
  },
  {
    up: migration_20261204_165432_users_accounts.up,
    down: migration_20261204_165432_users_accounts.down,
    name: '20261204_165432_users_accounts',
  },
  {
    up: migration_20261204_210134_theme_global.up,
    down: migration_20261204_210134_theme_global.down,
    name: '20261204_210134_theme_global',
  },
  {
    up: migration_20261204_221119_media_poster.up,
    down: migration_20261204_221119_media_poster.down,
    name: '20261204_221119_media_poster',
  },
  {
    up: migration_20261209_154608_site_limits.up,
    down: migration_20261209_154608_site_limits.down,
    name: '20261209_154608_site_limits',
  },
  {
    up: migration_20261209_200220_work_show_abstract.up,
    down: migration_20261209_200220_work_show_abstract.down,
    name: '20261209_200220_work_show_abstract',
  },
  {
    up: migration_20261213_134138_museum_graph.up,
    down: migration_20261213_134138_museum_graph.down,
    name: '20261213_134138_museum_graph',
  },
  {
    up: migration_20261213_141804_mascot_audio.up,
    down: migration_20261213_141804_mascot_audio.down,
    name: '20261213_141804_mascot_audio',
  },
  {
    up: migration_20261214_031354_entrance_editor.up,
    down: migration_20261214_031354_entrance_editor.down,
    name: '20261214_031354_entrance_editor'
  },
];
