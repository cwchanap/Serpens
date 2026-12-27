/**
 * Checks that every DVC-tracked asset folder on disk matches its committed `.dvc` pointer.
 * It needs only the files themselves, not DVC or Drive access, so dev, build and Git hooks can run it.
 *
 * `--staged` compares with the pointers staged in Git instead of the ones on disk, and
 * `--allow-missing` skips folders that were never pulled. The pre-commit hook uses both to stop
 * edited art from being left out of a commit, because Git ignores the files themselves.
 * `--warn-changed` fails only for missing folders, so `dev` can preview art before `dvc add`.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface AssetProblem {
	folder: string;
	/** `untracked` is anything without a pointer, which Git would otherwise pick up. */
	kind: 'missing' | 'changed' | 'untracked';
}

/** Keep in sync with `.dvcignore`. */
const IGNORED_FILES = new Set(['.DS_Store', 'Thumbs.db']);

/** Python's `json.dumps` escapes everything outside printable ASCII. */
const pythonJson = (text: string): string =>
	JSON.stringify(text).replace(
		/[\u007f-\uffff]/g,
		(char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`
	);

const md5 = (data: string | Buffer): string => createHash('md5').update(data).digest('hex');

/** DVC identifies a folder by the MD5 of its sorted file list, written as Python's `json.dumps` does. */
export function hashAssetFolder(folder: string): string {
	const files = readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && !IGNORED_FILES.has(entry.name))
		.map((entry) => {
			const path = join(entry.parentPath, entry.name);
			return { path, relpath: relative(folder, path).split(sep).join('/') };
		})
		.sort((a, b) => (a.relpath < b.relpath ? -1 : 1))
		.map(
			({ path, relpath }) =>
				`{"md5": "${md5(readFileSync(path))}", "relpath": ${pythonJson(relpath)}}`
		);
	return `${md5(`[${files.join(', ')}]`)}.dir`;
}

/** Pointer file contents by folder name. */
type Pointers = Map<string, string>;

const folderName = (pointerPath: string): string => basename(pointerPath, '.dvc');

export function readPointersOnDisk(root: string): Pointers {
	const files = readdirSync(root).filter((name) => name.endsWith('.dvc'));
	return new Map(files.map((name) => [folderName(name), readFileSync(join(root, name), 'utf8')]));
}

/** Reads what the next commit will contain. Must run from the top of the repository, as Git hooks do. */
function readStagedPointers(root: string): Pointers {
	const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' });
	const files = git('ls-files', '--', `${root}/*.dvc`).split('\n').filter(Boolean);
	return new Map(files.map((path) => [folderName(path), git('show', `:${path}`)]));
}

export function findAssetProblems(root: string, pointers: Pointers): AssetProblem[] {
	const problems = [...pointers].flatMap(([name, pointer]): AssetProblem[] => {
		const folder = join(root, name);
		if (!existsSync(folder)) return [{ folder, kind: 'missing' }];
		const expected = pointer.match(/md5: (\S+)/)?.[1];
		return hashAssetFolder(folder) === expected ? [] : [{ folder, kind: 'changed' }];
	});
	const untracked = readdirSync(root)
		.filter((name) => !name.endsWith('.dvc') && name !== '.gitignore')
		.filter((name) => !IGNORED_FILES.has(name) && !pointers.has(name))
		.map((name): AssetProblem => ({ folder: join(root, name), kind: 'untracked' }));
	return [...problems, ...untracked];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const allowMissing = process.argv.includes('--allow-missing');
	const warnChanged = process.argv.includes('--warn-changed');
	const root = 'static/assets/game';
	const pointers = process.argv.includes('--staged')
		? readStagedPointers(root)
		: readPointersOnDisk(root);
	const problems = findAssetProblems(root, pointers).filter(
		({ kind }) => !(allowMissing && kind === 'missing')
	);
	if (problems.length > 0) {
		console.error('Game assets do not match their DVC pointers:');
		for (const { folder, kind } of problems) console.error(`  ${kind}: ${folder}`);
		console.error(
			'If you edited or added these files: dvc add <folder>, dvc push, and stage <folder>.dvc.'
		);
		console.error('If you did not, your copy is out of date: bun run assets:pull.');
		console.error('See "Game assets (DVC)" in CLAUDE.md.');
		if (!warnChanged || problems.some(({ kind }) => kind === 'missing')) process.exit(1);
	}
}
