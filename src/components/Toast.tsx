import {useEffect, useState} from 'preact/hooks';

export interface ToastMessage {
	text: string;
	kind?: 'info' | 'error';
	/** optional bold first line (tvOS look only; the classic pill shows `text` alone) */
	title?: string;
}

/** How long the tvOS banner takes to fade out before it is removed (matches the CSS transition). */
const EXIT_MS = 200;

export function Toast ({message, tvos}: {message: ToastMessage | null; tvos?: boolean}) {
	// tvOS banner: kept mounted for a moment after the message goes so it can fade out; `on` drives the opacity/translateY transition
	const [shown, setShown] = useState<ToastMessage | null>(message);
	const [on, setOn] = useState(false);
	useEffect(() => {
		if (!tvos) return;
		if (message) {
			setShown(message);
			const id = window.setTimeout(() => setOn(true), 20);
			return () => window.clearTimeout(id);
		}
		setOn(false);
		const id = window.setTimeout(() => setShown(null), EXIT_MS);
		return () => window.clearTimeout(id);
	}, [message, tvos]);

	if (!tvos) {
		if (!message) return null;
		return <div class={`toast${message.kind === 'error' ? ' toast--error' : ''}`} role={message.kind === 'error' ? 'alert' : 'status'}>{message.text}</div>;
	}
	const m = message || shown;
	if (!m) return null;
	const error = m.kind === 'error';
	return (
		<div class={`toast toast--tv${error ? ' toast--error' : ''}${on && message ? ' toast--in' : ''}`} role={error ? 'alert' : 'status'}>
			{error && <svg class="toast__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 L23 21 L1 21 Z" /><path class="toast__mark" d="M11 9 H13 V15 H11 Z M11 17 H13 V19 H11 Z" /></svg>}
			<div class="toast__body">{m.title && <div class="toast__title">{m.title}</div>}<div class="toast__text">{m.text}</div></div>
		</div>
	);
}
