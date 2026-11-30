import {useCallback, useEffect, useRef, useState} from 'preact/hooks';
import {SourceGlyph} from '../components/Glyph';
import {useFieldRecovery, useKeys, clamp, type NavKey} from '../hooks/useKeys';
import {APP_ICON_IDS, appIconLabel, appIconUrl, isAppIcon} from '../config/appicons';
import {iconLabel, iconPath, MAX_SOURCE_NAME, SOURCE_ICON_IDS, suggestedNames, type SourceEdit} from '../lib/sourceicons';
import {cardArtFor} from '../lib/cardart';
import {t as tt} from '../i18n';

interface Props {
	/** the name and icon the TV gives this source */
	base: {label: string; icon: string; /** an app's own artwork, shown while no icon is chosen */ image?: string};
	/** a TV source, or an app of the home row */
	kind?: 'source' | 'app';
	/** what the user has set (empty: the TV's) */
	edit: SourceEdit;
	onChange: (patch: SourceEdit) => void;
	/** open the file browser for a picture (needs the Homebrew Channel) */
	onBrowse: () => void;
	/** the file browser can work on this TV */
	canBrowse: boolean;
	onClose: () => void;
	/** the home rows use the card tile shape: offer a 16:10 card picture (P8b) */
	cardShape?: boolean;
	/** open the file browser for the card picture */
	onBrowseCard?: () => void;
	/** P8d (apps): is the app's own artwork a real picture: still being looked at, usable, or not usable / not readable */
	appArt?: 'checking' | 'yes' | 'no';
	/** tvOS look: what the card picture row's thumbnail needs (the tile's key, its icon and its card colour); unset = no thumbnail */
	cardThumb?: {key: string; imageUrl?: string; tile: string};
}

/** The card picture now in use for a tile, small (own, theme, the app's artwork or the made card: what the home row shows). Hidden
 *  by CSS outside the tvOS look. */
function CardThumb ({thumb}: {thumb: {key: string; imageUrl?: string; tile: string}}) {
	const [, again] = useState(0);
	const art = cardArtFor(thumb.key, thumb.imageUrl, thumb.tile, () => again((n) => n + 1));
	return art ? <img class="picker__thumb" src={art} alt="" /> : <span class="picker__thumb" />;
}

/** Rename a source and pick its icon. The name can be typed (the TV's on-screen keyboard) or stepped through a list of
 *  suggestions with ← →; the icon is stepped with ← → or OK. Changes show on the home row at once. */
export function SourceEditor ({base, kind = 'source', edit, onChange, onBrowse, canBrowse, onClose, cardShape, onBrowseCard, appArt, cardThumb}: Props) {
	// starts on a row that does nothing: the OK that opened this screen may still be held down
	const [index, setIndex] = useState(0);
	const [typing, setTyping] = useState(false);
	// the "Release OK ..." line is only for the first moment: once the highlight has left it, it goes (tvOS look, CSS)
	const [started, setStarted] = useState(false);
	useEffect(() => { if (index > 0) setStarted(true); }, [index]);
	const input = useRef<HTMLInputElement>(null);
	const name = edit.label || base.label;
	const icon = edit.icon || base.icon;
	const own = kind === 'app' ? tt('sourceeditor.theAppS') : tt('sourceeditor.theTvS');

	useEffect(() => { if (typing && input.current) input.current.focus(); }, [typing]);

	const step = (list: readonly string[], current: string, dir: number): string => {
		const at = list.indexOf(current);
		return list[(at === -1 ? (dir > 0 ? 0 : list.length - 1) : (at + dir + list.length) % list.length)];
	};
	// suggestions are source names (PlayStation, Xbox...): only offered for sources; apps are typed
	const stepName = (dir: number) => { if (kind === 'source') onChange({label: step(suggestedNames(), name, dir)}); };
	// apps choose among the app icons shipped with Ember ('' = the app's own); sources among the drawn icons
	const iconList: readonly string[] = kind === 'app' ? [''].concat(APP_ICON_IDS) : SOURCE_ICON_IDS;
	const stepIcon = (dir: number) => onChange({icon: step(iconList, icon, dir), iconData: ''});

	// P8d, apps: the card picture row steps Automatic -> App's artwork -> App's artwork with icon -> Your picture... (the artwork
	// only when it is usable, or already chosen); an own picture, once set, is kept until "Use automatic"
	const [pickSlot, setPickSlot] = useState(false);
	const artOffered = appArt === 'yes' || !!edit.cardMode;
	const cardSlots: string[] = ['auto'].concat(artOffered ? ['app', 'appIcon'] : [], ['pick']);
	const cardSlot = edit.cardData ? 'own' : pickSlot ? 'pick' : edit.cardMode || 'auto';
	const stepCard = (dir: number) => {
		if (edit.cardData) return;
		const at = Math.max(0, cardSlots.indexOf(cardSlot));
		const to = cardSlots[(at + dir + cardSlots.length) % cardSlots.length];
		setPickSlot(to === 'pick');
		if (to !== 'pick') onChange({cardMode: to === 'auto' ? '' : to as 'app' | 'appIcon'});
	};

	// the rows below the info row, by what they do: the card rows only come with the card shape (the second only once a picture is set)
	const acts: string[] = ['info', 'name', 'icon', 'file'];
	if (cardShape && onBrowseCard) { acts.push('card'); if (edit.cardData) acts.push('cardOff'); }
	acts.push('reset', 'done');
	const last = acts.length - 1;
	const act = acts[Math.min(index, last)];

	// OK on the highlighted row, or a pointer press on a row
	const activate = (a: string) => {
		if (a === 'info') return;
		if (a === 'name') setTyping(true);
		else if (a === 'icon') stepIcon(1);
		else if (a === 'file') onBrowse();
		else if (a === 'card') { if (kind === 'app' && cardSlot !== 'own' && cardSlot !== 'pick') stepCard(1); else if (onBrowseCard) onBrowseCard(); }
		else if (a === 'cardOff') { setPickSlot(false); onChange({cardData: ''}); setIndex((i) => Math.min(i, last - 1)); }
		else if (a === 'reset') onChange({label: '', icon: '', iconData: ''});
		else onClose();
	};
	// with the name field open, a press elsewhere only leaves it
	const press = (i: number) => {
		if (typing) { if (i !== 1) setTyping(false); return; }
		if (i === 0) return;
		setIndex(i);
		activate(acts[i]);
	};

	const handleKey = useCallback((key: NavKey, event?: KeyboardEvent): boolean => {
		if (key === 'back') { onClose(); return true; }
		if (key === 'enter' && event && event.repeat) return true;   // OK held: not a press
		if (key === 'up') setIndex((i) => (i === 0 ? 0 : clamp(i - 1, 1, last)));
		else if (key === 'down') setIndex((i) => clamp(i + 1, 0, last));
		else if (key === 'left' || key === 'right') {
			const dir = key === 'left' ? -1 : 1;
			if (act === 'name') stepName(dir); else if (act === 'icon') stepIcon(dir); else if (act === 'card' && kind === 'app') stepCard(dir);
		} else if (key === 'enter') activate(act);
		return true;
	}, [index, act, last, name, icon, onChange, onClose, onBrowse, onBrowseCard, cardSlot, artOffered, kind, edit.cardData]);

	useKeys(handleKey, !typing);
	useFieldRecovery(typing, input, () => setTyping(false));

	const onFieldKey = (e: KeyboardEvent) => {
		if (e.keyCode === 13) { e.preventDefault(); onChange({label: (e.target as HTMLInputElement).value}); setTyping(false); }
		else if (e.keyCode === 461 || e.keyCode === 27) { e.preventDefault(); setTyping(false); }
	};

	const iconDetail = edit.iconData ? tt('sourceeditor.yourPicture') : edit.icon ? (isAppIcon(edit.icon) ? appIconLabel(edit.icon) : iconLabel(edit.icon)) : (kind === 'app' ? tt('sourceeditor.theAppSOwnIcon') : iconLabel(icon) + tt('sourceeditor.ownIcon', {own}));
	const shownImage = edit.iconData || (isAppIcon(icon) ? appIconUrl(icon) : '') || (!icon && base.image) || '';
	const rowFor = (a: string): {label: string; detail: string; hint: string} => {
		if (a === 'info') return {label: tt('sourceeditor.releaseOkThenPress'), detail: tt('sourceeditor.editing', {label: base.label}), hint: ''};
		if (a === 'name') return {label: tt('sourceeditor.name'), detail: name + (edit.label ? '' : tt('sourceeditor.ownName', {own})), hint: kind === 'source' ? tt('sourceeditor.stepThroughSuggestionsOk') : tt('sourceeditor.okTypesAName')};
		if (a === 'icon') return {label: tt('sourceeditor.icon'), detail: iconDetail, hint: tt('sourceeditor.orOkToChange')};
		if (a === 'file') return {label: tt('sourceeditor.useAPictureFrom'), detail: canBrowse ? tt('sourceeditor.aSquarePictureWorks') : tt('sourceeditor.needsTheHomebrewChannel'), hint: ''};
		if (a === 'card' && kind === 'app') {
			const names: {[slot: string]: string} = {auto: tt('sourceeditor.cardAuto'), app: tt('sourceeditor.cardApp'), appIcon: tt('sourceeditor.cardAppIcon'), pick: canBrowse ? tt('sourceeditor.cardPick') : tt('sourceeditor.needsTheHomebrewChannel'), own: tt('sourceeditor.yourCardPicture')};
			const looking = cardSlot === 'auto' && appArt === 'checking' ? tt('sourceeditor.cardLooking') : '';
			return {label: tt('sourceeditor.cardPictureRow'), detail: looking || names[cardSlot], hint: edit.cardData ? '' : tt('sourceeditor.cardStep')};
		}
		if (a === 'card') return {label: tt('sourceeditor.cardPicture'), detail: canBrowse ? (edit.cardData ? tt('sourceeditor.yourCardPicture') : tt('sourceeditor.aWidePictureWorks')) : tt('sourceeditor.needsTheHomebrewChannel'), hint: ''};
		if (a === 'cardOff') return {label: tt('sourceeditor.useAutomatic'), detail: tt('sourceeditor.removesYourCardPicture'), hint: ''};
		if (a === 'reset') return {label: tt('sourceeditor.useNameAndIcon', {own}), detail: '', hint: ''};
		return {label: tt('sourceeditor.done'), detail: '', hint: ''};
	};
	const rows = acts.map(rowFor);

	return (
		<div class="screen screen--picker">
			<div class="settings">
				<h1 class="settings__title">{tt('sourceeditor.editNameAmpIcon')}</h1>
				<p class="settings__hint">{typing ? 'Type a name, then press OK or Enter · Back cancels' : tt('sourceeditor.okOrBackWhenYou')}</p>
				<div class="picker">
					{rows.map((row, i) => (
						<div
							key={row.label}
							class={`picker__row${i === index && i > 0 ? ' picker__row--focused' : ''}${i === 0 ? ' picker__row--info' : ''}${i === 0 && started ? ' picker__row--done' : ''}`}
							onMouseEnter={() => { if (!typing && i > 0) setIndex(i); }}
							onClick={() => press(i)}
						>
							{i === 2 && shownImage ? <img class="picker__icon" src={shownImage} alt="" /> : kind === 'source' && (i === 1 || i === 2) ? <SourceGlyph path={iconPath(icon || 'input')} cls="picker__icon" /> : <span class="picker__icon picker__icon--none" />}
							<div class="picker__text">
								<div class="picker__label">{row.label}</div>
								{i === 1 && typing
									? <input ref={input} class="picker__input" type="text" aria-label={row.label} defaultValue={edit.label || ''} placeholder={name} maxLength={MAX_SOURCE_NAME} onKeyDown={onFieldKey} />
									: row.detail && <div class="picker__detail">{row.detail}{i === index && row.hint ? '   ·   ' + row.hint : ''}</div>}
							</div>
							{cardThumb && acts[i] === 'card' && <CardThumb thumb={cardThumb} />}
						</div>
					))}
				</div>
			</div>
		</div>
	);
}
