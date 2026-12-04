import * as migration_20261204_010618_init from './20261204_010618_init';
import * as migration_20261204_031034_media_sizes_storage_fields from './20261204_031034_media_sizes_storage_fields';
import * as migration_20261204_035945_media_alt_optional from './20261204_035945_media_alt_optional';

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
    name: '20261204_035945_media_alt_optional'
  },
];
