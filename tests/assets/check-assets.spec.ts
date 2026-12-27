import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findAssetProblems, hashAssetFolder } from '../../scripts/check-assets';

describe('findAssetProblems', () => {
	let root: string;
	let rail: string;

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'serpens-assets-'));
		rail = join(root, 'rail');
		// A real pointer and its files, so the hash is checked against what DVC itself wrote.
		cpSync('static/assets/game/rail.dvc', join(root, 'rail.dvc'));
		cpSync('static/assets/game/rail', rail, { recursive: true });
	});

	afterEach(() => rmSync(root, { recursive: true, force: true }));

	it('accepts a folder that matches its pointer, ignoring OS junk files', () => {
		writeFileSync(join(rail, '.DS_Store'), 'junk');
		expect(findAssetProblems(root)).toEqual([]);
	});

	it('reports a folder that was never pulled', () => {
		rmSync(rail, { recursive: true });
		expect(findAssetProblems(root)).toEqual([{ folder: rail, kind: 'missing' }]);
	});

	it('reports an edited or added file', () => {
		writeFileSync(join(rail, 'new-piece.png'), 'art');
		expect(findAssetProblems(root)).toEqual([{ folder: rail, kind: 'changed' }]);
	});

	it('reports a new folder that has no pointer', () => {
		mkdirSync(join(root, 'city'));
		expect(findAssetProblems(root)).toEqual([{ folder: join(root, 'city'), kind: 'untracked' }]);
	});

	it('hashes nested and unusual file names the way DVC does', () => {
		const folder = join(root, 'names');
		mkdirSync(join(folder, 'a'), { recursive: true });
		for (const name of ['a/b.png', 'a-b.png', 'Z.png', 'sp ace.png', 'é.png']) {
			writeFileSync(join(folder, name), name);
		}
		// Written by DVC 3.67.1 for these exact files.
		expect(hashAssetFolder(folder)).toBe('f48fad0564f324a7c21da648e4bac2ca.dir');
	});
});
