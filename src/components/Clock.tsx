import {useEffect, useLayoutEffect, useRef} from 'preact/hooks';
import {dateFontPx, fullDate, timeParts, weatherFontPx, type TimeFormat} from '../lib/clock';
import type {ClockConfig} from '../lib/storage';
import {colorInfo, inkIsDark, validInk} from '../lib/clockcolor';
import {fontFamily} from '../lib/clockfont';
import type {WeatherView} from '../lib/weather';
import {WeatherGlyph} from './Glyph';
import {varScope} from '../lib/cssvars';

/** The clock: the time (with a small AM/PM beside it in 12-hour mode) and the date.
 *  Size, thickness, colour, position and what is shown all come from the settings. */
export function Clock ({now, format, config, weather}: {now: Date; format: TimeFormat; config: ClockConfig; weather?: WeatherView | null}) {
	const {time, period} = timeParts(now, format);
	const ref = useRef<HTMLDivElement>(null);
	// p9 whole-pixel text: the position is a whole pixel (from the parent's size) and the centring is a whole-pixel margin, not translateX(-50%), which can land the text on a half pixel
	const place = () => {
		const el = ref.current, par = el && el.parentElement;
		if (!el || !par) return;
		const w = el.offsetWidth;
		const set = (k: 'left' | 'top' | 'marginLeft', v: string) => { if (el.style[k] !== v) el.style[k] = v; };
		set('left', `${Math.round(par.clientWidth * config.left / 100)}px`);
		set('top', `${Math.round(par.clientHeight * config.top / 100)}px`);
		// left align sets nothing inline, so the tvOS look's `.clock--left` margin (global.css) applies
		set('marginLeft', config.align === 'left' ? '' : `${-(config.align === 'right' ? w : Math.round(w / 2))}px`);
	};
	useLayoutEffect(place);
	// a web font that arrives later changes the width, and no redraw may follow on the home screen (the clock is memoized there)
	const placeRef = useRef(place);
	placeRef.current = place;
	useEffect(() => {
		const fonts = (document as any).fonts;          // not on Chromium 38
		if (!fonts || !fonts.addEventListener) return undefined;
		const again = () => placeRef.current();
		fonts.addEventListener('loadingdone', again);
		if (fonts.ready) fonts.ready.then(again);
		return () => fonts.removeEventListener('loadingdone', again);
	}, []);
	const size = config.size;
	// the date and weather follow the clock size (with a floor that keeps them readable under a small clock), then their own
	// size rows scale them; at 100 % they are exactly as before those rows existed, and below 100 % they may go under the floor
	const dateSize = config.dateSize || 100;
	const weatherSize = config.weatherSize || 100;
	const datePx = Math.max(12, Math.round(dateFontPx(size) * dateSize / 100));
	const weatherPx = Math.max(12, Math.round(weatherFontPx(size) * weatherSize / 100));
	const info = colorInfo(config.color);
	const ink = validInk(config.ink);          // P100: a theme's own ink wins over the colour choice
	const vars: Record<string, string | undefined> = {};
	const style: Record<string, string> = {fontFamily: fontFamily(config.font)};
	if (ink) style.color = ink;
	else if (info.color) style.color = info.color;          // 'Follow theme': no colour set, the text keeps the theme's own
	if (config.shadow) {
		// strength 50% = the standard slight shadow (40% black, 8 px blur); the blur grows a little with the strength
		const a = (config.shadowStrength * 0.008).toFixed(2);
		const blur = Math.round(4 + config.shadowStrength * 0.08);
		vars['--clock-shadow'] = `0 2px ${blur}px rgba(0, 0, 0, ${a})`;
		vars['--clock-drop'] = `drop-shadow(0 2px ${blur}px rgba(0, 0, 0, ${a}))`;
	}
	const dark = ink ? inkIsDark(ink) : info.dark;
	// R1: a soft gradient behind the widget (black behind light text, white behind dark text); static, no blur
	const scrimTone = dark ? '255, 255, 255' : '0, 0, 0';
	const scrimA = config.scrim / 200;          // F1: 100 % = 0.5 opacity (the earlier maximum was 60 % opacity at the old 60; now 100 = old 50)
	const scrimBg = config.scrim > 0 ? `radial-gradient(ellipse at center, rgba(${scrimTone}, ${scrimA.toFixed(3)}) 0%, rgba(${scrimTone}, ${(scrimA * 0.6).toFixed(3)}) 35%, rgba(${scrimTone}, 0) 70%)` : '';
	const scope = varScope('clock', vars);
	for (const k in scope.obj) style[k] = scope.obj[k];
	if (config.opacity < 100) style.opacity = String(config.opacity / 100);
	const classes = [scope.cls, 'clock', dark && 'clock--dark', !config.shadow && 'clock--noshadow', config.align === 'left' && 'clock--left', config.align === 'right' && 'clock--right'].filter(Boolean).join(' ');
	return (
		<div ref={ref} class={classes} style={style}>
			{scrimBg && <div class="clock__scrim" style={{background: scrimBg}} />}
			<div class="clock__time" style={{fontSize: `${size}px`, fontWeight: config.weight, letterSpacing: `${(size * 0.045).toFixed(1)}px`}}>
				{time}
				{period && config.showPeriod && (
					<span class="clock__period" style={{fontSize: `${Math.round(size * 0.27)}px`, marginLeft: `${Math.round(size * 0.12)}px`}}>{period}</span>
				)}
			</div>
			{config.showDate && (
				<div class="clock__date" style={{fontSize: `${datePx}px`, marginTop: `${Math.round(Math.min(size * 0.16, datePx * 0.8))}px`}}>{fullDate(now)}</div>
			)}
			{weather && (
				<div class="clock__weather" style={{fontSize: `${weatherPx}px`, marginTop: `${Math.round(Math.min(size * 0.1, weatherPx * 0.6))}px`}}>
					<WeatherGlyph icon={weather.icon} />
					<span>{weather.city ? weather.city + '  ·  ' : ''}{weather.main}{weather.range ? '  ·  ' + weather.range : ''}</span>
				</div>
			)}
		</div>
	);
}
