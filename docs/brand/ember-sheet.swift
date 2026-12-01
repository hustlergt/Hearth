// Preview sheet: the icon at every size, on dark and light rows, next to plain stand-in tiles, and the splash.
// usage: swift ember-sheet.swift <inter.woff2> <repo> <out.png>
import Foundation
import CoreGraphics
import CoreText
import ImageIO
import UniformTypeIdentifiers

let a = CommandLine.arguments
let desc = (CTFontManagerCreateFontDescriptorsFromData(try! Data(contentsOf: URL(fileURLWithPath: a[1])) as CFData) as! [CTFontDescriptor])[0]
let repo = a[2]
func load(_ p: String) -> CGImage { let s = CGImageSourceCreateWithURL(URL(fileURLWithPath: p) as CFURL, nil)!; return CGImageSourceCreateImageAtIndex(s, 0, nil)! }
let W = 2400, H = 1720
let ctx = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
// work y-down
func rect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) -> CGRect { CGRect(x: x, y: CGFloat(H) - y - h, width: w, height: h) }
func fill(_ r: CGRect, _ g: CGFloat, _ alpha: CGFloat = 1) { ctx.setFillColor(CGColor(gray: g, alpha: alpha)); ctx.fill(r) }
func draw(_ img: CGImage, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, nearest: Bool = false) {
	ctx.interpolationQuality = nearest ? .none : .high
	ctx.draw(img, in: rect(x, y, w, h))
}
func text(_ s: String, _ x: CGFloat, _ y: CGFloat, size: CGFloat, gray: CGFloat, weight: CGFloat = 450) {
	let base = CTFontCreateWithFontDescriptor(desc, size, nil)
	let f = CTFontCreateWithFontDescriptor(CTFontDescriptorCreateCopyWithVariation(CTFontCopyFontDescriptor(base), 0x77676874 as NSNumber, weight), size, nil)
	let attr = NSAttributedString(string: s, attributes: [NSAttributedString.Key(kCTFontAttributeName as String): f, NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(gray: gray, alpha: 1)])
	ctx.textPosition = CGPoint(x: x, y: CGFloat(H) - y)
	CTLineDraw(CTLineCreateWithAttributedString(attr), ctx)
}

let icon80 = load("\(repo)/public/icon.png"), icon130 = load("\(repo)/public/largeIcon.png")
let master = load("\(repo)/docs/brand/ember-icon-1024.png"), splash = load("\(repo)/public/splash.png")

fill(CGRect(x: 0, y: 0, width: W, height: H), 0.07)
text("Ember: app icon and splash", 80, 110, size: 52, gray: 0.96, weight: 600)
text("Inter (OFL) wordmark, a glowing coal under an ash crust; public/icon.png 80 px, public/largeIcon.png 130 px, public/splash.png 1920x1080", 80, 160, size: 26, gray: 0.6)

// master
draw(master, 80, 220, 560, 560)
text("Master 1024 px, shown at 560", 80, 820, size: 22, gray: 0.55)
text("docs/brand/ember-icon-1024.png + ember-icon.svg", 80, 852, size: 22, gray: 0.55)

// actual sizes on a dark launcher-like row, next to grey placeholder tiles
let rowY: CGFloat = 220
fill(rect(720, rowY, 1600, 260), 0.02)
text("Actual pixels on a dark row (grey squares stand in for other apps' icons)", 750, rowY + 40, size: 22, gray: 0.55)
var x: CGFloat = 760
for _ in 0..<2 { fill(rect(x, rowY + 80, 130, 130), 0.22); x += 160 }
draw(icon130, x, rowY + 80, 130, 130); text("130", x + 45, rowY + 240, size: 20, gray: 0.5); x += 170
draw(icon80, x, rowY + 105, 80, 80); text("80", x + 28, rowY + 240, size: 20, gray: 0.5); x += 120
for _ in 0..<2 { fill(rect(x, rowY + 105, 80, 80), 0.22); x += 110 }
// light row
fill(rect(720, rowY + 280, 1600, 200), 0.86)
text("On a light background", 750, rowY + 320, size: 22, gray: 0.3)
draw(icon130, 760, rowY + 340, 130, 130)
draw(icon80, 930, rowY + 365, 80, 80)

// enlarged pixels
text("80 px enlarged 4x (nearest), to check the word at that size", 750, rowY + 540, size: 22, gray: 0.55)
draw(icon80, 760, rowY + 570, 320, 320, nearest: true)
draw(icon130, 1120, rowY + 570, 390, 390, nearest: true)
text("130 px enlarged 3x", 1120, rowY + 990, size: 22, gray: 0.55)

// splash

// splash full width strip at the bottom
draw(splash, 80, 1130, 960, 540)
text("Splash at 50 %: the same black as LG's start-up cover and the stand-in page", 80, 1700, size: 22, gray: 0.55)

let out = ctx.makeImage()!
let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: a[3]) as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(dest, out, nil); CGImageDestinationFinalize(dest)
