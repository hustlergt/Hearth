// Ember icon and splash generator: one geometry, drawn to PNG with CoreGraphics and written out as SVG.
// usage: swift ember.swift <inter.woff2> <outdir>
import Foundation
import CoreGraphics
import CoreText
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
let fontData = try! Data(contentsOf: URL(fileURLWithPath: args[1])) as CFData
let outDir = args[2]
let interDesc = (CTFontManagerCreateFontDescriptorsFromData(fontData) as! [CTFontDescriptor])[0]

func inter(_ size: CGFloat, weight: CGFloat) -> CTFont {
	let base = CTFontCreateWithFontDescriptor(interDesc, size, nil)
	let wght = 0x77676874 as NSNumber
	let d = CTFontDescriptorCreateCopyWithVariation(CTFontCopyFontDescriptor(base), wght, weight)
	return CTFontCreateWithFontDescriptor(d, size, nil)
}

struct RGBA { var r, g, b, a: CGFloat
	init(_ hex: UInt32, _ a: CGFloat = 1) { r = CGFloat((hex >> 16) & 255) / 255; g = CGFloat((hex >> 8) & 255) / 255; b = CGFloat(hex & 255) / 255; self.a = a }
	var cg: CGColor { CGColor(srgbRed: r, green: g, blue: b, alpha: a) }
	var svg: String { String(format: "#%02X%02X%02X", Int(r * 255 + 0.5), Int(g * 255 + 0.5), Int(b * 255 + 0.5)) }
}
typealias Stop = (CGFloat, RGBA)

// ---------- geometry (y down) ----------

/// The coal: a chunky, irregular rock (a polygon with rounded corners), centre c, half-width rx.
func coalPoints(c: CGPoint, rx: CGFloat) -> [CGPoint] {
	// hand-placed corners, as shares of rx: a flat-ish base, a raised shoulder on the left, a sloped top
	let pts: [(CGFloat, CGFloat)] = [(-1.00, 0.18), (-0.80, -0.38), (-0.30, -0.66), (0.38, -0.60), (0.92, -0.16), (1.00, 0.30), (0.62, 0.62), (-0.40, 0.66)]
	return pts.map { CGPoint(x: c.x + $0.0 * rx, y: c.y + $0.1 * rx) }
}

func coalPath(c: CGPoint, rx: CGFloat) -> CGPath {
	let p = coalPoints(c: c, rx: rx)
	let n = p.count, r = rx * 0.16
	let path = CGMutablePath()
	let mid = { (a: CGPoint, b: CGPoint) in CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2) }
	path.move(to: mid(p[n - 1], p[0]))
	for i in 0..<n { path.addArc(tangent1End: p[i], tangent2End: p[(i + 1) % n], radius: r) }
	path.closeSubpath()
	return path
}

/// The ash crust over the top of the coal: everything above an uneven edge (clip it to the coal). Returns the crust
/// region and its lower edge (an open line, for the glow along it) and a short crack running up into the crust.
func crust(c: CGPoint, rx: CGFloat) -> (CGPath, CGPath, CGPath) {
	let edge: [(CGFloat, CGFloat)] = [(-1.10, 0.02), (-0.62, -0.04), (-0.30, 0.10), (0.08, 0.00), (0.42, 0.12), (0.76, -0.02), (1.10, 0.06)]
	let pt = { (q: (CGFloat, CGFloat)) in CGPoint(x: c.x + q.0 * rx, y: c.y + q.1 * rx) }
	let region = CGMutablePath(), line = CGMutablePath()
	region.move(to: pt((-1.2, -1.2)))
	region.addLine(to: pt((1.2, -1.2)))
	for q in edge.reversed() { region.addLine(to: pt(q)) }
	region.closeSubpath()
	line.move(to: pt(edge[0])); for q in edge.dropFirst() { line.addLine(to: pt(q)) }
	let crack = CGMutablePath()
	crack.move(to: pt((0.08, 0.00))); crack.addLine(to: pt((0.16, -0.26))); crack.addLine(to: pt((0.40, -0.40)))
	crack.move(to: pt((-0.62, -0.04))); crack.addLine(to: pt((-0.56, -0.30)))
	return (region, line, crack)
}

/// Glyph outlines for a word, baseline-centred at (cx, baseline), y down.
func wordPath(_ text: String, font: CTFont, cx: CGFloat, baseline: CGFloat, tracking: CGFloat) -> (CGPath, CGFloat) {
	let attr = NSAttributedString(string: text, attributes: [NSAttributedString.Key(kCTFontAttributeName as String): font, NSAttributedString.Key(kCTKernAttributeName as String): tracking])
	let line = CTLineCreateWithAttributedString(attr)
	let runs = CTLineGetGlyphRuns(line) as! [CTRun]
	let out = CGMutablePath()
	var width = CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil)) - tracking   // no trailing tracking
	for run in runs {
		let count = CTRunGetGlyphCount(run)
		var glyphs = [CGGlyph](repeating: 0, count: count), pos = [CGPoint](repeating: .zero, count: count)
		CTRunGetGlyphs(run, CFRange(location: 0, length: count), &glyphs)
		CTRunGetPositions(run, CFRange(location: 0, length: count), &pos)
		for i in 0..<count {
			guard let g = CTFontCreatePathForGlyph(font, glyphs[i], nil) else { continue }
			let t = CGAffineTransform(translationX: cx - width / 2 + pos[i].x, y: baseline).scaledBy(x: 1, y: -1)
			out.addPath(g, transform: t)
		}
	}
	width = max(width, 0)
	return (out, width)
}

// ---------- scene ----------

struct Radial { var c: CGPoint; var r: CGFloat; var stops: [Stop] }
enum Item {
	case rect(CGRect, RGBA)
	case radialRect(CGRect, Radial)          // a glow over the whole rect
	case fillRadial(CGPath, Radial)          // a path filled with a radial gradient
	case fill(CGPath, RGBA)
	case stroke(CGPath, RGBA, CGFloat)
	case crack(CGPath, CGPath, RGBA, CGFloat)    // open lines stroked with round ends, clipped to a shape
}
struct Scene { var w: Int; var h: Int; var items: [Item] }

// palette
let ink = RGBA(0xF3EEE8)               // warm white for the word
let coalStops: [Stop] = [(0.00, RGBA(0xFFE3A3)), (0.22, RGBA(0xFFAE52)), (0.50, RGBA(0xF0601F)), (0.78, RGBA(0xA82512)), (1.00, RGBA(0x3E0D07))]

func coal(_ c: CGPoint, rx: CGFloat, small: Bool) -> [Item] {
	let body = coalPath(c: c, rx: rx)
	let (crustRegion, edge, crack) = crust(c: c, rx: rx)
	let w = rx * (small ? 0.065 : 0.036)
	let crustBody = body.intersection(crustRegion)
	return [
		// the hot coal: brightest low in the middle, deep red at the rim
		.fillRadial(body, Radial(c: CGPoint(x: c.x + rx * 0.05, y: c.y + rx * 0.42), r: rx * 1.15, stops: [(0, RGBA(0xFFD486)), (0.30, RGBA(0xFF9A45)), (0.62, RGBA(0xE5501D)), (1, RGBA(0x8E1F0D))])),
		// the ash crust on top: dark charcoal, lit a little from the upper left
		.fillRadial(crustBody, Radial(c: CGPoint(x: c.x - rx * 0.45, y: c.y - rx * 0.6), r: rx * 1.5, stops: [(0, RGBA(0x40302A)), (0.6, RGBA(0x221714)), (1, RGBA(0x150D0A))])),
		// glow where the crust breaks: along its lower edge and in two cracks
		.crack(edge, body, RGBA(0xFF6A26, 0.45), w * 3.0),
		.crack(crack, crustBody, RGBA(0xFF6A26, 0.40), w * 2.6),
		.crack(crack, crustBody, RGBA(0xFFB866), w * 0.9),
		.crack(edge, body, RGBA(0xFFC77A, 0.85), w * 0.6),
	]
}

func glow(_ c: CGPoint, r: CGFloat, strength: CGFloat, in rect: CGRect) -> Item {
	.radialRect(rect, Radial(c: c, r: r, stops: [(0, RGBA(0xFF6A26, 0.42 * strength)), (0.35, RGBA(0xF0501C, 0.16 * strength)), (1, RGBA(0xC03A14, 0))]))
}

/// Square icon. `small` lays it out for 80-130 px: a bigger word, a smaller coal.
func icon(size s: CGFloat, small: Bool) -> Scene {
	let rect = CGRect(x: 0, y: 0, width: s, height: s)
	let cc = CGPoint(x: s * 0.5, y: s * (small ? 0.355 : 0.37))
	let rx = s * (small ? 0.17 : 0.165)
	let fontSize = s * (small ? 0.255 : 0.215)
	let (word, _) = wordPath("Ember", font: inter(fontSize, weight: small ? 640 : 580), cx: s * 0.5, baseline: s * (small ? 0.80 : 0.785), tracking: fontSize * (small ? 0.01 : -0.005))
	var items: [Item] = [.rect(rect, RGBA(0x110E0C))]
	items.append(glow(cc, r: s * 0.46, strength: 1, in: rect))
	items += coal(cc, rx: rx, small: small)
	items.append(.fill(word, ink))
	return Scene(w: Int(s), h: Int(s), items: items)
}

/// The 1920x1080 splash: black (the TV's cover, the stand-in and bgColor are black too), the coal and the word.
func splash() -> Scene {
	let w: CGFloat = 1920, h: CGFloat = 1080
	let rect = CGRect(x: 0, y: 0, width: w, height: h)
	let cc = CGPoint(x: w / 2, y: 452)
	let fontSize: CGFloat = 104
	let (word, _) = wordPath("Ember", font: inter(fontSize, weight: 520), cx: w / 2, baseline: 688, tracking: fontSize * 0.02)
	var items: [Item] = [.rect(rect, RGBA(0x000000))]
	items.append(glow(cc, r: 330, strength: 0.8, in: rect))
	items += coal(cc, rx: 100, small: false)
	items.append(.fill(word, ink))
	return Scene(w: Int(w), h: Int(h), items: items)
}

// ---------- PNG ----------

func gradient(_ stops: [Stop]) -> CGGradient {
	CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB), colors: stops.map { $0.1.cg } as CFArray, locations: stops.map { $0.0 })!
}

func png(_ scene: Scene, _ path: String) {
	let ctx = CGContext(data: nil, width: scene.w, height: scene.h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
	ctx.translateBy(x: 0, y: CGFloat(scene.h)); ctx.scaleBy(x: 1, y: -1)    // y down, like the SVG
	ctx.setShouldAntialias(true); ctx.interpolationQuality = .high
	for item in scene.items {
		switch item {
		case let .rect(r, c): ctx.setFillColor(c.cg); ctx.fill(r)
		case let .radialRect(r, g):
			ctx.saveGState(); ctx.clip(to: r)
			ctx.drawRadialGradient(gradient(g.stops), startCenter: g.c, startRadius: 0, endCenter: g.c, endRadius: g.r, options: [])
			ctx.restoreGState()
		case let .fillRadial(p, g):
			ctx.saveGState(); ctx.addPath(p); ctx.clip()
			ctx.drawRadialGradient(gradient(g.stops), startCenter: g.c, startRadius: 0, endCenter: g.c, endRadius: g.r, options: [.drawsAfterEndLocation])
			ctx.restoreGState()
		case let .fill(p, c): ctx.addPath(p); ctx.setFillColor(c.cg); ctx.fillPath()
		case let .crack(p, clip, c, wd):
			ctx.saveGState(); ctx.addPath(clip); ctx.clip(); ctx.addPath(p); ctx.setStrokeColor(c.cg); ctx.setLineWidth(wd); ctx.setLineCap(.round); ctx.setLineJoin(.round); ctx.strokePath(); ctx.restoreGState()
		case let .stroke(p, c, wd):
			// inside half of the stroke only (clip to the shape), so the outline never grows the coal
			ctx.saveGState(); ctx.addPath(p); ctx.clip(); ctx.addPath(p); ctx.setStrokeColor(c.cg); ctx.setLineWidth(wd * 2); ctx.strokePath(); ctx.restoreGState()
		}
	}
	let img = ctx.makeImage()!
	let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, UTType.png.identifier as CFString, 1, nil)!
	CGImageDestinationAddImage(dest, img, nil)
	CGImageDestinationFinalize(dest)
}

// ---------- SVG ----------

func svgPath(_ p: CGPath) -> String {
	var s = ""
	let f = { (v: CGFloat) in String(format: "%.2f", v).replacingOccurrences(of: ".00", with: "") }
	p.applyWithBlock { e in
		let pt = e.pointee.points
		switch e.pointee.type {
		case .moveToPoint: s += "M\(f(pt[0].x)) \(f(pt[0].y))"
		case .addLineToPoint: s += "L\(f(pt[0].x)) \(f(pt[0].y))"
		case .addQuadCurveToPoint: s += "Q\(f(pt[0].x)) \(f(pt[0].y)) \(f(pt[1].x)) \(f(pt[1].y))"
		case .addCurveToPoint: s += "C\(f(pt[0].x)) \(f(pt[0].y)) \(f(pt[1].x)) \(f(pt[1].y)) \(f(pt[2].x)) \(f(pt[2].y))"
		case .closeSubpath: s += "Z"
		@unknown default: break
		}
	}
	return s
}

func svg(_ scene: Scene, _ path: String, title: String) {
	var defs = "", body = "", n = 0
	func grad(_ g: Radial) -> String {
		n += 1
		let stops = g.stops.map { String(format: "<stop offset=\"%.2f\" stop-color=\"%@\" stop-opacity=\"%.3f\"/>", $0.0, $0.1.svg, $0.1.a) }.joined()
		defs += String(format: "<radialGradient id=\"g%d\" gradientUnits=\"userSpaceOnUse\" cx=\"%.2f\" cy=\"%.2f\" r=\"%.2f\">%@</radialGradient>", n, g.c.x, g.c.y, g.r, stops)
		return "url(#g\(n))"
	}
	for item in scene.items {
		switch item {
		case let .rect(r, c): body += "<rect x=\"\(r.minX)\" y=\"\(r.minY)\" width=\"\(r.width)\" height=\"\(r.height)\" fill=\"\(c.svg)\"/>"
		case let .radialRect(r, g): body += "<rect x=\"\(r.minX)\" y=\"\(r.minY)\" width=\"\(r.width)\" height=\"\(r.height)\" fill=\"\(grad(g))\"/>"
		case let .fillRadial(p, g): body += "<path d=\"\(svgPath(p))\" fill=\"\(grad(g))\"/>"
		case let .fill(p, c): body += "<path d=\"\(svgPath(p))\" fill=\"\(c.svg)\"/>"
		case let .crack(p, clip, c, wd):
			n += 1
			defs += "<clipPath id=\"c\(n)\"><path d=\"\(svgPath(clip))\"/></clipPath>"
			body += String(format: "<path d=\"%@\" fill=\"none\" stroke=\"%@\" stroke-opacity=\"%.3f\" stroke-width=\"%.2f\" stroke-linecap=\"round\" stroke-linejoin=\"round\" clip-path=\"url(#c%d)\"/>", svgPath(p), c.svg, c.a, wd, n)
		case let .stroke(p, c, wd):
			n += 1
			defs += "<clipPath id=\"c\(n)\"><path d=\"\(svgPath(p))\"/></clipPath>"
			body += String(format: "<path d=\"%@\" fill=\"none\" stroke=\"%@\" stroke-opacity=\"%.3f\" stroke-width=\"%.2f\" clip-path=\"url(#c%d)\"/>", svgPath(p), c.svg, c.a, wd * 2, n)
		}
	}
	let out = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"\(scene.w)\" height=\"\(scene.h)\" viewBox=\"0 0 \(scene.w) \(scene.h)\"><title>\(title)</title><defs>\(defs)</defs>\(body)</svg>\n"
	try! out.write(toFile: path, atomically: true, encoding: .utf8)
}

// ---------- outputs ----------

let which = args.count > 3 ? args[3] : "all"
if which == "all" || which == "icons" {
	png(icon(size: 80, small: true), "\(outDir)/icon.png")
	png(icon(size: 130, small: true), "\(outDir)/largeIcon.png")
	png(icon(size: 1024, small: false), "\(outDir)/ember-icon-1024.png")
	png(icon(size: 1024, small: true), "\(outDir)/ember-icon-small-1024.png")
	svg(icon(size: 1024, small: false), "\(outDir)/ember-icon.svg", title: "Ember")
	svg(icon(size: 1024, small: true), "\(outDir)/ember-icon-small.svg", title: "Ember (80-130 px layout)")
}
if which == "all" || which == "splash" {
	png(splash(), "\(outDir)/splash.png")
	svg(splash(), "\(outDir)/ember-splash.svg", title: "Ember")
}
