import * as migration_20261204_010618_init from './20261204_010618_init';

export const migrations = [
  {
    up: migration_20261204_010618_init.up,
    down: migration_20261204_010618_init.down,
    name: '20261204_010618_init'
  },
];
