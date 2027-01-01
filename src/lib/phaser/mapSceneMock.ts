/**
 * A Phaser scene for Node tests of the angled map. It records what is drawn and lets a test send
 * pointer, key and resize events, without a canvas or a renderer.
 */
import type { MapPoint } from './mapProjection';
import type { MeasuredPicture } from './mapView';

type Listener = (...args: unknown[]) => void;

export interface MockObject {
	kind: 'image' | 'graphics' | 'container';
	/** Every method call in order, such as ['fillRect', 1, 2, 1, 1]. */
	calls: [string, ...unknown[]][];
	children: MockObject[];
	/** The number of children, as in a Phaser container. */
	readonly length: number;
	destroyed: boolean;
	visible: boolean;
	displayWidth: number;
	displayHeight: number;
	x: number;
	y: number;
	textureKey?: string;
	frame?: string;
	/** The arguments of the last call to a method. */
	last(method: string): unknown[] | undefined;
	/** The arguments of all calls to a method since the last clear(). */
	drawn(method: string): unknown[][];
}

function createMockObject(kind: MockObject['kind'], fields: Partial<MockObject> = {}): MockObject {
	const target: MockObject = {
		kind,
		calls: [],
		children: [],
		get length() {
			return target.children.length;
		},
		destroyed: false,
		visible: true,
		displayWidth: 0,
		displayHeight: 0,
		x: 0,
		y: 0,
		last: (method) =>
			target.calls
				.filter(([name]) => name === method)
				.at(-1)
				?.slice(1),
		drawn: (method) => {
			const cleared = target.calls.map(([name]) => name).lastIndexOf('clear');
			return target.calls
				.slice(cleared + 1)
				.filter(([name]) => name === method)
				.map(([, ...args]) => args);
		},
		...fields
	};
	const proxy: MockObject = new Proxy(target, {
		get(object, property) {
			if (property in object || typeof property === 'symbol') return Reflect.get(object, property);
			return (...args: unknown[]) => {
				object.calls.push([property, ...args]);
				if (property === 'destroy') object.destroyed = true;
				if (property === 'setVisible') object.visible = args[0] as boolean;
				if (property === 'setDisplaySize') {
					object.displayWidth = args[0] as number;
					object.displayHeight = args[1] as number;
				}
				if (property === 'add') object.children.push(args[0] as MockObject);
				if (property === 'removeAll') {
					for (const child of object.children) child.destroyed = true;
					object.children = [];
				}
				return proxy;
			};
		}
	});
	return proxy;
}

function createListeners() {
	const entries: { event: string; handler: Listener; context: unknown }[] = [];
	return {
		on: (event: string, handler: Listener, context?: unknown) => {
			entries.push({ event, handler, context });
		},
		off: (event: string, handler: Listener) => {
			const index = entries.findIndex(
				(entry) => entry.event === event && entry.handler === handler
			);
			if (index >= 0) entries.splice(index, 1);
		},
		emit: (event: string, ...args: unknown[]) => {
			for (const entry of [...entries]) {
				if (entry.event === event) entry.handler.apply(entry.context, args);
			}
		},
		count: () => entries.length
	};
}

/** A picture whose visible part is a full rectangle, apart from the pixels in `empty`. */
export function createMeasuredPicture(
	width: number,
	bounds: { left: number; top: number; right: number; bottom: number },
	empty: MapPoint[] = []
): MeasuredPicture {
	const visible = new Uint8Array(width * bounds.bottom);
	for (let y = bounds.top; y < bounds.bottom; y += 1) {
		for (let x = bounds.left; x < bounds.right; x += 1) visible[y * width + x] = 1;
	}
	for (const { x, y } of empty) visible[y * width + x] = 0;
	return { width, ...bounds, visible };
}

export function createMapSceneMock(
	options: {
		width?: number;
		height?: number;
		hasTexture?: (key: string) => boolean;
		textureSizes?: Readonly<Record<string, { width: number; height: number }>>;
	} = {}
) {
	const { width = 1000, height = 600, hasTexture = () => true } = options;
	const canvas = { dataset: {} as Record<string, string> };
	const input = createListeners();
	const keyboard = createListeners();
	const scaleEvents = createListeners();
	const sceneEvents = createListeners();
	const objects: MockObject[] = [];
	const frames = new Map<string, Record<string, number[]>>();
	const textureSizes = new Map(Object.entries(options.textureSizes ?? {}));
	const loaded: string[] = [];
	const keys = {
		W: { isDown: false },
		A: { isDown: false },
		S: { isDown: false },
		D: { isDown: false }
	};
	const camera = {
		zoom: 1,
		scrollX: 0,
		scrollY: 0,
		setZoom(zoom: number) {
			camera.zoom = zoom;
			return camera;
		},
		setScroll(x: number, y: number) {
			camera.scrollX = x;
			camera.scrollY = y;
			return camera;
		}
	};
	const scale = { width, height, on: scaleEvents.on, off: scaleEvents.off };

	const add = (object: MockObject) => {
		objects.push(object);
		return object;
	};
	const services = {
		add: {
			graphics: () => add(createMockObject('graphics')),
			container: (x: number, y: number) => add(createMockObject('container', { x, y })),
			image: (x: number, y: number, textureKey: string, frame?: string) =>
				add(createMockObject('image', { x, y, textureKey, frame }))
		},
		input: {
			on: input.on,
			off: input.off,
			setDefaultCursor: () => {},
			keyboard: { on: keyboard.on, off: keyboard.off, addKeys: () => keys }
		},
		scale,
		cameras: { main: camera },
		textures: {
			exists: hasTexture,
			get: (key: string) => {
				const own = frames.get(key) ?? {};
				frames.set(key, own);
				return {
					has: (frame: string) => frame in own,
					add: (frame: string, _source: number, ...rect: number[]) => {
						own[frame] = rect;
					},
					getSourceImage: () => ({
						key,
						...(textureSizes.get(key) ?? { width: 64, height: 64 })
					})
				};
			}
		},
		events: { once: sceneEvents.on },
		load: { image: (key: string) => loaded.push(key) },
		game: { canvas }
	};

	const pointer = (x: number, y: number, overrides: Record<string, unknown> = {}) => ({
		x,
		y,
		button: 0,
		isDown: true,
		leftButtonDown: () => true,
		event: { target: canvas },
		downElement: canvas,
		...overrides
	});

	return {
		services,
		canvas,
		camera,
		scale,
		keys,
		objects,
		frames,
		loaded,
		input,
		keyboard,
		scaleEvents,
		sceneEvents,
		pointer,
		live: (kind: MockObject['kind']) =>
			objects.filter((object) => object.kind === kind && !object.destroyed),
		/** The map point in the middle of the screen. */
		center: (): MapPoint => ({
			x: camera.scrollX + scale.width / 2,
			y: camera.scrollY + scale.height / 2
		}),
		/** Where a map point is on the screen. */
		toScreen({ x, y }: MapPoint): MapPoint {
			const center = this.center();
			return {
				x: (x - center.x) * camera.zoom + scale.width / 2,
				y: (y - center.y) * camera.zoom + scale.height / 2
			};
		},
		move(point: MapPoint, overrides: Record<string, unknown> = {}) {
			input.emit('pointermove', pointer(point.x, point.y, { isDown: false, ...overrides }));
		},
		tap(point: MapPoint, overrides: Record<string, unknown> = {}) {
			input.emit('pointerdown', pointer(point.x, point.y, overrides));
			input.emit('pointerup', pointer(point.x, point.y, { isDown: false, ...overrides }));
		},
		dragBy(dx: number, dy: number) {
			input.emit('pointerdown', pointer(500, 300));
			input.emit('pointermove', pointer(500 + dx, 300 + dy));
			input.emit('pointerup', pointer(500 + dx, 300 + dy, { isDown: false }));
		},
		resize(nextWidth: number, nextHeight: number) {
			scale.width = nextWidth;
			scale.height = nextHeight;
			scaleEvents.emit('resize');
		}
	};
}
