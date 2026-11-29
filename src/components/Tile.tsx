import {Component} from 'preact';
import {CheckMark, Glyph, SourceGlyph, type GlyphName} from './Glyph';
import {iconPath} from '../lib/sourceicons';
import {monoFor, monoIconsOn, monoVersion} from '../lib/monoicon';
import {cardArtFor, cardVersion, isMadeCard, madeCardColour} from '../lib/cardart';

/** Everything a tile needs to draw itself; rows and grids build these from app/input data. */
export interface TileModel {
	key: string;
	label: string;
	/** full-bleed artwork (app icons) */
	imageUrl?: string;
	/** LG's grey line-art input icons, drawn smaller and lightened */
	glyphImageUrl?: string;
	/** picture held back on purpose for a moment (P67): draw an empty tile, not the letter */
	pending?: boolean;
	/** a source's icon (an id from lib/sourceicons.ts) */
	sourceIcon?: string;
	/** built-in vector icon */
	glyph?: GlyphName;
	/** monogram background when there is no artwork */
	color?: string;
	/** an input with nothing plugged in: drawn greyed out (P62) */
	disconnected?: boolean;
	/** a small second line under the name ("Not connected", or the connected device's name) */
	note?: string;
}

interface Props {
	model: TileModel;
	focused: boolean;
	/** picked up in re-order mode */
	lifted?: boolean;
	/** tvOS move mode: within 4 places of the picked-up tile, so it wiggles (the others stay still) */
	near?: boolean;
	/** beside the focused tile in the focused row: its lift and shadow layers are made in advance, so the next move does not start
	 *  by building them (a doubled frame at the start of each move on the TV, measured) */
	ready?: boolean;
	/** move mode: the picked-up tile shows left/right arrows; an arrow dims where the tile cannot go on */
	arrows?: {left: boolean; right: boolean};
	/** shown with a tick badge (settings picker) */
	checked?: boolean;
	/** greyed out (settings picker: not on the home screen) */
	dimmed?: boolean;
	/** P8a: home rows with card art on (card shape, Original or Tinted style): the tile colour a dark or transparent icon's card
	 *  is made on ("#rrggbb"); undefined = no card art */
	card?: string;
	/** the app switcher's large cards: a made card is drawn as its flat colour with the icon near its own size (sharp), not as its
	 *  400x250 picture stretched to the card (blurred) */
	sharp?: boolean;
	onHover?: () => void;
	onActivate?: () => void;
}

function sameArrows (a?: {left: boolean; right: boolean}, b?: {left: boolean; right: boolean}): boolean {
	return a === b || !!a && !!b && a.left === b.left && a.right === b.right;
}

/** A class so a tile can skip its redraw: moving the highlight changes two tiles, not all of them. The handlers are
 *  read from the latest props when they run, so skipping a redraw never leaves an old closure behind. */
export class Tile extends Component<Props> {
	private monoSeen = monoVersion();
	private cardSeen = cardVersion();
	private again = () => { this.forceUpdate(); };

	shouldComponentUpdate (next: Props): boolean {
		const a = this.props.model;
		const b = next.model;
		if (this.monoSeen !== monoVersion() || next.card !== undefined && this.cardSeen !== cardVersion()) return true;
		return this.props.card !== next.card || this.props.sharp !== next.sharp || this.props.focused !== next.focused || this.props.lifted !== next.lifted || this.props.near !== next.near || this.props.ready !== next.ready || !sameArrows(this.props.arrows, next.arrows) || this.props.checked !== next.checked || this.props.dimmed !== next.dimmed ||
			a !== b && (a.key !== b.key || a.label !== b.label || a.imageUrl !== b.imageUrl || a.glyphImageUrl !== b.glyphImageUrl || a.sourceIcon !== b.sourceIcon || a.glyph !== b.glyph || a.color !== b.color || a.disconnected !== b.disconnected || a.pending !== b.pending || a.note !== b.note);
	}

	private hover = () => { if (this.props.onHover) this.props.onHover(); };
	private activate = () => { if (this.props.onActivate) this.props.onActivate(); };

	render () {
		const {model, focused, lifted, near, ready, checked, dimmed, arrows, card, sharp} = this.props;
		this.monoSeen = monoVersion();
		this.cardSeen = cardVersion();
		// P8a: a 16:10 picture that fills the card; none yet (being made, or no icon) = the tile as before
		const art = card !== undefined && !model.pending ? cardArtFor(model.key, model.imageUrl, card, this.again) : undefined;
		const flat = art && sharp && model.imageUrl && isMadeCard(model.key) ? madeCardColour(art, this.again) : undefined;
		const mono = !art && monoIconsOn() && model.imageUrl ? monoFor(model.imageUrl, this.again) : null;
		const classes = ['tile', art && 'tile--card', focused && 'tile--focused', lifted && 'tile--lifted', near && 'tile--near', ready && 'tile--ready', arrows && 'tile--moving', (dimmed || model.disconnected) && 'tile--dimmed', model.note && 'tile--noted'].filter(Boolean).join(' ');
		return (
			<div class={classes} onMouseEnter={this.hover} onClick={this.activate}>
				<div class="tile__frame">
				<div class="tile__box" style={flat ? {background: flat} : model.color && !model.imageUrl && !art ? {background: model.color} : undefined}>
					{flat ? <img class="tile__image tile__image--sharp" src={model.imageUrl} alt="" /> : art ? <img class="tile__card" src={art} alt="" /> : model.imageUrl
						? (mono ? <div class="tile__mono" style={`-webkit-mask-image:url("${mono}")`} /> : <img class="tile__image" src={model.imageUrl} alt="" />)
						: model.sourceIcon
							? <SourceGlyph path={iconPath(model.sourceIcon)} />
						: model.glyphImageUrl
							? <img class="tile__image tile__image--glyph" src={model.glyphImageUrl} alt="" />
							: model.glyph
								? <Glyph name={model.glyph} />
								: model.pending ? null : <div class="tile__monogram">{model.label.charAt(0).toUpperCase()}</div>}
					{checked && <div class="tile__badge"><CheckMark /></div>}
					<div class="tile__sheen" />
				</div>
				<div class="tile__ring" />
				{arrows && <svg class={`tile__arrow tile__arrow--left${arrows.left ? '' : ' tile__arrow--off'}`} viewBox="0 0 24 24"><path class="tile__tri" d="M15 4 L7 12 L15 20 Z" /><path class="tile__chev" d="M15 2 L5 12 L15 22" /></svg>}
				{arrows && <svg class={`tile__arrow tile__arrow--right${arrows.right ? '' : ' tile__arrow--off'}`} viewBox="0 0 24 24"><path class="tile__tri" d="M9 4 L17 12 L9 20 Z" /><path class="tile__chev" d="M9 2 L19 12 L9 22" /></svg>}
				</div>
				<div class="tile__label">{model.label}{model.note && <span class="tile__note">{model.note}</span>}</div>
			</div>
		);
	}
}
