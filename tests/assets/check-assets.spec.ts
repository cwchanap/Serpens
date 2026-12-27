import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findAssetProblems, hashAssetFolder, readPointersOnDisk } from '../../scripts/check-assets';

describe('findAssetProblems', () => {
	let root: string;
	let rail: string;
	const findProblems = () => findAssetProblems(root, readPointersOnDisk(root));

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
		expect(findProblems()).toEqual([]);
	});

	it('reports a folder that was never pulled', () => {
		rmSync(rail, { recursive: true });
		expect(findProblems()).toEqual([{ folder: rail, kind: 'missing' }]);
	});

	it('reports an edited or added file', () => {
		writeFileSync(join(rail, 'new-piece.png'), 'art');
		expect(findProblems()).toEqual([{ folder: rail, kind: 'changed' }]);
	});

	it('reports a new folder that has no pointer', () => {
		mkdirSync(join(root, 'city'));
		expect(findProblems()).toEqual([{ folder: join(root, 'city'), kind: 'untracked' }]);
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

describe('pre-commit check', () => {
	let repo: string;
	let game: string;
	const git = (...args: string[]) => execFileSync('git', args, { cwd: repo });
	const runHookCheck = () =>
		spawnSync('bun', [resolve('scripts/check-assets.ts'), '--staged', '--allow-missing'], {
			cwd: repo,
			encoding: 'utf8'
		});

	beforeEach(() => {
		repo = mkdtempSync(join(tmpdir(), 'serpens-hook-'));
		game = join(repo, 'static/assets/game');
		mkdirSync(game, { recursive: true });
		cpSync('static/assets/game/rail.dvc', join(game, 'rail.dvc'));
		cpSync('static/assets/game/rail', join(game, 'rail'), { recursive: true });
		git('init', '--quiet');
		git('add', 'static/assets/game/rail.dvc');
	});

	afterEach(() => rmSync(repo, { recursive: true, force: true }));

	it('stops until the updated pointer of an edited folder is staged', () => {
		writeFileSync(join(game, 'rail/rail-tee.png'), 'edited');
		// What `dvc add` does to the pointer.
		writeFileSync(join(game, 'rail.dvc'), `outs:\n- md5: ${hashAssetFolder(join(game, 'rail'))}\n`);

		const unstaged = runHookCheck();
		expect(unstaged.status).toBe(1);
		expect(unstaged.stderr).toContain('changed: static/assets/game/rail');

		git('add', 'static/assets/game/rail.dvc');
		expect(runHookCheck().status).toBe(0);
	});

	it('allows a folder that was never pulled', () => {
		rmSync(join(game, 'rail'), { recursive: true });
		expect(runHookCheck().status).toBe(0);
	});
});
