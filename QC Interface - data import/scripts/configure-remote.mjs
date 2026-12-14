import {mkdirSync, writeFileSync} from 'node:fs';

const blockId = process.env.blockID?.replace(/^NONE\//, '');
if (!blockId || !/^blk[A-Za-z0-9]{14}$/.test(blockId)) {
  throw new Error('Set blockID to the development copy’s element ID before configuring the CLI.');
}
const directory = new URL('../.block/', import.meta.url);
mkdirSync(directory, {recursive: true});
writeFileSync(new URL('remote.json', directory), JSON.stringify({baseId: 'NONE', blockId}) + '\n');
