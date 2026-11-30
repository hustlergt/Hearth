import {Component, h, type ComponentType} from 'preact';

/** Skips a redraw while every prop is the same as last time (preact/compat's `memo`, without pulling compat into the bundle).
 *  A component wrapped with this does not redraw just because its parent did, so anything it reads from outside its props
 *  (the language, the look) has to be passed in as a prop too. Its own state and effects work as before. */
export function memo<P extends object> (inner: ComponentType<P>) {
	return class Memo extends Component<P> {
		shouldComponentUpdate (next: P): boolean {
			const old = this.props as Record<string, unknown>;
			const now = next as Record<string, unknown>;
			return Object.keys(now).some((k) => now[k] !== old[k]) || Object.keys(old).some((k) => !(k in now));
		}

		render () { return h(inner as ComponentType<any>, this.props as any); }
	};
}
