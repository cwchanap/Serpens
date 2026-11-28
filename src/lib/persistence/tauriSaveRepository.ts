import { load } from '@tauri-apps/plugin-store';
import {
	createEmptySaveStore,
	decodeSaveStoreSnapshot,
	validateSaveStoreSnapshot
} from './saveCodec';
import type { SaveRepository } from './saveRepository';
import { SaveRepositoryFromDriver, type SaveStoreDriver } from './saveStoreRepository';
import type { DecodeSaveStoreResult, SaveStoreSnapshot } from './saveTypes';

export const SAVE_STORE_FILE = 'serpens-saves.json';
export const SAVE_STORE_KEY = 'saves';

export interface StoreLike {
	get<T>(key: string): Promise<T | null | undefined>;
	set(key: string, value: unknown): Promise<void>;
	save(): Promise<void>;
}

class TauriSaveStoreDriver implements SaveStoreDriver {
	private storePromise: Promise<StoreLike>;

	constructor(private readonly connect: () => Promise<StoreLike>) {
		this.storePromise = connect();
	}

	/**
	 * A rejected load() must not poison the repository forever: the next
	 * operation reconnects instead of re-awaiting the cached rejection, so a
	 * storage failure that heals stays recoverable without a new repository.
	 */
	private async requireStore(): Promise<StoreLike> {
		const connection = this.storePromise;
		try {
			return await connection;
		} catch {
			return await this.reconnect(connection);
		}
	}

	/**
	 * One reconnect per failed connection: concurrent callers of the same
	 * rejected promise share a single replacement load() instead of each
	 * starting a competing one (where the last assignment would win even if
	 * an earlier replacement already succeeded). The identity guard also
	 * means a stale rejected promise can never overwrite a newer connection.
	 */
	private reconnect(failed: Promise<StoreLike>): Promise<StoreLike> {
		if (this.storePromise !== failed) {
			return this.storePromise;
		}
		const replacement = this.connect();
		this.storePromise = replacement;
		return replacement;
	}

	async read(): Promise<DecodeSaveStoreResult> {
		const store = await this.requireStore();
		const snapshot = await store.get<unknown>(SAVE_STORE_KEY);
		return snapshot === undefined
			? { snapshot: createEmptySaveStore(), diagnostics: [] }
			: decodeSaveStoreSnapshot(snapshot);
	}

	async write(snapshot: SaveStoreSnapshot): Promise<void> {
		const store = await this.requireStore();
		await store.set(SAVE_STORE_KEY, validateSaveStoreSnapshot(snapshot));
		await store.save();
	}
}

export function createTauriSaveRepository(now: () => Date = () => new Date()): SaveRepository {
	// The connection is a factory, not a one-shot promise: a failed load() is
	// retried by the next repository operation instead of being cached.
	return new SaveRepositoryFromDriver(
		new TauriSaveStoreDriver(() => load(SAVE_STORE_FILE, { defaults: {}, autoSave: false })),
		now
	);
}

export function createTauriSaveRepositoryFromStore(
	storePromise: Promise<StoreLike>,
	now: () => Date = () => new Date()
): SaveRepository {
	return new SaveRepositoryFromDriver(new TauriSaveStoreDriver(() => storePromise), now);
}
