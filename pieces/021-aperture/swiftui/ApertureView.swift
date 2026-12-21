// Lumen 021 · Aperture — SwiftUI (iOS 16+). Nine anodized blades that open and close by stop.
// Source only: not compiled, not run on a device.
//
// Canvas port of the web piece in ../aperture.js: same layouts, same 9 curved blade arcs (radius 118 u),
// the cyclic stacking (blade 8 lies under blade 0), the 6 stops, the detent spring and the synthesized ratchet.

import SwiftUI
import AVFoundation

// MARK: - Parameters (synced with aperture.js)

enum ApP {
    struct Layout {
        let bw, bh, br, edge: Double
        let px, py, pw, ph, pr: Double
        let cx, cy, ro, ri, clip: Double
        let readX, readBase, readSize, evX, evBase: Double
        let evRight, horizontal: Bool
        let sx0, sx1, sy0, sdy, ssize: Double
    }
    static let land = Layout(bw: 720, bh: 432, br: 28, edge: 28, px: 52, py: 76, pw: 616, ph: 260, pr: 22,
                             cx: 360, cy: 206, ro: 108, ri: 92, clip: 86,
                             readX: 86, readBase: 214, readSize: 36, evX: 86, evBase: 238, evRight: false, horizontal: false,
                             sx0: 596, sx1: 634, sy0: 128, sdy: 31, ssize: 13)
    static let port = Layout(bw: 360, bh: 480, br: 24, edge: 24, px: 14, py: 58, pw: 332, ph: 356, pr: 20,
                             cx: 180, cy: 228, ro: 124, ri: 106, clip: 99,
                             readX: 32, readBase: 104, readSize: 32, evX: 328, evBase: 104, evRight: true, horizontal: true,
                             sx0: 44, sx1: 316, sy0: 388, sdy: 0, ssize: 13)
    static let stops = ["f/1.4", "f/2", "f/2.8", "f/4", "f/5.6", "f/11"]
    static let radii: [Double] = [56, 46, 36, 27, 19, 11]
    static let evs = ["EV 0.0", "EV \u{2212}1.0", "EV \u{2212}2.0", "EV \u{2212}3.0", "EV \u{2212}4.0", "EV \u{2212}6.0"]
    static let wn = 28.0, zeta = 0.69
    static let perStop = 14.0 * Double.pi / 180
    static let mag = 0.62
    static let rb = 118.0, swing = 0.55
    static let start = 2
    static let dt = 1.0 / 240
}

private func clampD(_ v: Double, _ a: Double, _ b: Double) -> Double { min(b, max(a, v)) }
private func radiusAt(_ p: Double) -> Double {
    let i = Int(clampD(p.rounded(.down), 0, 5)), j = min(5, i + 1), f = clampD(p - Double(i), 0, 1)
    return ApP.radii[i] + (ApP.radii[j] - ApP.radii[i]) * f
}
private func magnet(_ x: Double) -> Double { x - ApP.mag / (2 * .pi) * sin(2 * .pi * x) }

// MARK: - Sound

final class ApSound {
    private let engine = AVAudioEngine()
    private let player = AVAudioPlayerNode()
    private var buffers: [AVAudioPCMBuffer] = []
    private var started = false
    var on = true

    init() {
        let fmt = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 1)!
        engine.attach(player)
        engine.connect(player, to: engine.mainMixerNode, format: fmt)
        for s in 0..<6 { buffers.append(ApSound.ratchet(stop: s, format: fmt)) }
    }
    func start() {
        guard !started else { return }
        started = (try? engine.start()) != nil
        if started { player.play() }
    }
    func play(_ stop: Int) {
        guard on, started else { return }
        player.scheduleBuffer(buffers[min(5, max(0, stop))], completionHandler: nil)
    }
    // metal pulse (noise through a band around 2.6–4.2 kHz, 26 ms) + ratchet seat (sine 360→110 Hz, 22 ms)
    static func ratchet(stop: Int, format: AVAudioFormat) -> AVAudioPCMBuffer {
        let sr = 48000.0, n = Int(sr * 0.08)
        let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(n))!
        buf.frameLength = AVAudioFrameCount(n)
        let d = buf.floatChannelData![0]
        var seed: UInt32 = 0x21
        func rnd() -> Double { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return Double(seed) / 4294967296 * 2 - 1 }
        let up = Double(stop) / 5
        let f0 = 360 * (1 + 0.18 * up), f1 = 110 * (1 + 0.18 * up)
        var lp = 0.0, hp = 0.0, prev = 0.0, phase = 0.0
        let fc = 2600 + Double(stop) * 320
        let alpha = 1 - exp(-2 * Double.pi * fc / sr)
        for i in 0..<n {
            let t = Double(i) / sr
            let x = rnd()
            lp += alpha * (x - lp)
            hp = lp - prev; prev = lp
            let envN = t < 0.0015 ? t / 0.0015 : exp(-(t - 0.0015) / 0.006)
            let f = f0 * pow(f1 / f0, min(1, t / 0.018))
            phase += 2 * Double.pi * f / sr
            let envO = t < 0.001 ? t / 0.001 : exp(-(t - 0.001) / 0.005)
            var v = hp * 0.9 * envN + sin(phase) * 0.048 * envO
            let ceil = pow(10.0, -22.5 / 20)
            v = max(-ceil, min(ceil, v))
            d[i] = Float(v)
        }
        return buf
    }
}

// MARK: - Model

final class ApModel: ObservableObject {
    @Published var p: Double = Double(ApP.start)
    @Published var settled: Int = ApP.start
    var v = 0.0
    var target = Double(ApP.start)
    var lastDet = ApP.start
    var dragRaw: Double? = nil
    var dragAngle = 0.0
    let sound = ApSound()
    var reduced = false
    private var timer: Timer?
    private var last = Date()

    func run() {
        guard timer == nil else { return }
        last = Date()
        timer = Timer.scheduledTimer(withTimeInterval: ApP.dt, repeats: true) { [weak self] _ in self?.tick() }
    }
    func stopLoop() { timer?.invalidate(); timer = nil }

    private func tick() {
        let dt = ApP.dt
        if let raw = dragRaw {
            let goal = magnet(raw)
            p += (goal - p) * (1 - exp(-dt / 0.028))
        } else if !reduced {
            let z = ApP.zeta
            let a = -ApP.wn * ApP.wn * (p - target) - 2 * z * ApP.wn * v
            v += a * dt; p += v * dt
            if abs(p - target) < 2e-4 && abs(v) < 2e-3 { p = target; v = 0 }
        }
        detent()
        if dragRaw == nil && p == target && v == 0 { stopLoop() }
    }
    private func detent() {
        let d = Int(clampD(p.rounded(), 0, 5))
        if d != lastDet {
            let dir = d > lastDet ? 1 : -1
            var s = lastDet + dir
            while dir > 0 ? s <= d : s >= d { sound.play(s); s += dir }
            lastDet = d
        }
    }
    func set(_ n: Int) {
        let m = min(5, max(0, n))
        target = Double(m); settled = m
        if reduced { if m != Int(p.rounded()) { p = Double(m); v = 0; if m != lastDet { sound.play(m) }; lastDet = m } }
        run()
    }
}

// MARK: - View

struct ApertureView: View {
    @StateObject private var m = ApModel()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        GeometryReader { geo in
            let L = (geo.size.width < 600 && geo.size.height > geo.size.width) ? ApP.port : ApP.land
            let u = min(geo.size.height * 0.8 / L.bh, geo.size.width * 0.92 / L.bw)
            ZStack {
                Color(red: 0.043, green: 0.043, blue: 0.047)
                Canvas { ctx, _ in draw(&ctx, L: L, u: u, size: geo.size) }
                    .contentShape(Rectangle())
                    .gesture(drag(L: L, u: u, size: geo.size))
            }
            .focusable()
            .onAppear { m.reduced = reduceMotion }
            .onChange(of: reduceMotion) { r in m.reduced = r }
            .accessibilityElement()
            .accessibilityLabel("Aperture stop")
            .accessibilityValue("\(ApP.stops[m.settled]), \(ApP.evs[m.settled])")
            .accessibilityAdjustableAction { dir in
                m.sound.start()
                m.set(dir == .increment ? m.settled - 1 : m.settled + 1)
            }
        }
    }

    private func drag(L: ApP.Layout, u: Double, size: CGSize) -> some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { g in
                m.sound.start()
                let left = (size.width - L.bw * u) / 2, top = (size.height - L.bh * u) / 2
                let x = (g.location.x - left) / u, y = (g.location.y - top) / u
                if m.dragRaw == nil {
                    if let s = scaleHit(x, y, L) { m.set(s); return }
                    if hypot(x - L.cx, y - L.cy) > L.ro + 14 { return }
                    m.dragRaw = m.p
                    m.dragAngle = atan2(y - L.cy, x - L.cx)
                    m.v = 0
                }
                guard var raw = m.dragRaw else { return }
                let ang = atan2(y - L.cy, x - L.cx)
                var da = ang - m.dragAngle
                da = atan2(sin(da), cos(da))
                m.dragAngle = ang
                raw = clampD(raw + da / ApP.perStop, -0.15, 5.15)
                m.dragRaw = raw
                m.run()
            }
            .onEnded { _ in
                guard let raw = m.dragRaw else { return }
                m.dragRaw = nil
                m.set(Int(clampD(raw.rounded(), 0, 5)))
            }
    }

    private func scaleHit(_ x: Double, _ y: Double, _ L: ApP.Layout) -> Int? {
        for i in 0..<6 {
            if L.horizontal {
                let cx = L.sx0 + (L.sx1 - L.sx0) * Double(i) / 5
                if abs(x - cx) < 22 && abs(y - L.sy0) < 18 { return i }
            } else {
                let cy = L.sy0 + Double(i) * L.sdy
                if x > L.sx0 - 26 && x < L.sx1 + 24 && abs(y - cy) < L.sdy / 2 { return i }
            }
        }
        return nil
    }

    // MARK: drawing

    private func draw(_ ctx: inout GraphicsContext, L: ApP.Layout, u: Double, size: CGSize) {
        let S = L.ro / 108
        let left = (size.width - L.bw * u) / 2, top = (size.height - L.bh * u) / 2
        ctx.translateBy(x: left, y: top)
        ctx.scaleBy(x: u, y: u)
        let body = Path(roundedRect: CGRect(x: 0, y: 0, width: L.bw, height: L.bh), cornerRadius: L.br)
        ctx.fill(body, with: .color(Color(red: 0.086, green: 0.090, blue: 0.102)))
        let panel = Path(roundedRect: CGRect(x: L.px, y: L.py, width: L.pw, height: L.ph), cornerRadius: L.pr)
        ctx.fill(panel, with: .linearGradient(Gradient(colors: [Color(red: 0.098, green: 0.106, blue: 0.122), Color(red: 0.071, green: 0.075, blue: 0.086)]),
                                              startPoint: CGPoint(x: 0, y: L.py), endPoint: CGPoint(x: 0, y: L.py + L.ph)))
        let C = CGPoint(x: L.cx, y: L.cy)
        let p = clampD(m.p, 0, 5)
        let a = radiusAt(p) * S
        let ringRot = (m.p - Double(ApP.start)) * ApP.perStop

        // knurled ring
        let ringPath = Path(ellipseIn: CGRect(x: C.x - L.ro, y: C.y - L.ro, width: 2 * L.ro, height: 2 * L.ro))
        ctx.fill(ringPath, with: .linearGradient(Gradient(colors: [Color(red: 0.227, green: 0.243, blue: 0.275), Color(red: 0.106, green: 0.114, blue: 0.129)]),
                                                 startPoint: CGPoint(x: C.x - L.ro, y: C.y - L.ro), endPoint: CGPoint(x: C.x + L.ro, y: C.y + L.ro)))
        for i in 0..<72 {
            let t = ringRot + Double(i) * 2 * .pi / 72
            var g = Path()
            g.move(to: CGPoint(x: C.x + cos(t) * (L.ro - 1.5 * S), y: C.y + sin(t) * (L.ro - 1.5 * S)))
            g.addLine(to: CGPoint(x: C.x + cos(t) * (L.ro - 7 * S), y: C.y + sin(t) * (L.ro - 7 * S)))
            let lit = -(cos(t) + sin(t)) / 2.0.squareRoot()
            ctx.fill(groove(C, t, L.ro - 7 * S, L.ro - 1.5 * S, 0.8 * S), with: .color(lit > 0 ? .white.opacity(0.05 + 0.07 * lit) : .black.opacity(0.22 - 0.1 * lit)))
        }
        var mk = ctx
        mk.translateBy(x: C.x, y: C.y); mk.rotate(Angle(radians: ringRot))
        mk.fill(Path(CGRect(x: -1 * S, y: -L.ro + 2 * S, width: 2 * S, height: 8 * S)), with: .color(Color(red: 0.847, green: 0.863, blue: 0.886)))

        // throat and blades
        var inner = ctx
        inner.clip(to: Path(ellipseIn: CGRect(x: C.x - L.ri, y: C.y - L.ri, width: 2 * L.ri, height: 2 * L.ri)))
        inner.clip(to: Path(ellipseIn: CGRect(x: C.x - L.clip, y: C.y - L.clip, width: 2 * L.clip, height: 2 * L.clip)))
        inner.fill(Path(CGRect(x: C.x - L.clip, y: C.y - L.clip, width: 2 * L.clip, height: 2 * L.clip)), with: .color(Color(red: 0.047, green: 0.043, blue: 0.039)))
        drawLight(&inner, C: C, a: a, S: S)
        let rot = -Double.pi / 2 + ringRot
        paintBlade(&inner, 0, a, rot, C, S)
        for i in 1..<9 { paintBlade(&inner, i, a, rot, C, S) }
        // cyclic stacking: blade 0 back on top except where blade 1 covers it
        inner.drawLayer { layer in
            paintBlade(&layer, 0, a, rot, C, S)
            layer.blendMode = .destinationOut
            layer.fill(bladePath(bladeGeom(1, a, rot, S), C), with: .color(.black))
        }

        // text
        let idx = m.settled
        ctx.draw(Text("LUMEN").font(.system(size: 13, weight: .semibold)).foregroundColor(Color(white: 0.54)), at: CGPoint(x: L.edge, y: L.edge), anchor: .topLeading)
        ctx.draw(Text("Aperture").font(.system(size: 32, weight: .medium)).foregroundColor(Color(red: 0.91, green: 0.90, blue: 0.88)), at: CGPoint(x: L.edge, y: L.bh - L.edge), anchor: .bottomLeading)
        ctx.draw(Text("N\u{00BA} 021").font(.system(size: 13)).foregroundColor(Color(white: 0.54)), at: CGPoint(x: L.bw - L.edge, y: L.bh - L.edge), anchor: .bottomTrailing)
        ctx.fill(Path(ellipseIn: CGRect(x: L.edge + 118, y: L.bh - L.edge - 15, width: 8, height: 8)), with: .color(Color(red: 0.294, green: 0.306, blue: 0.329)))
        ctx.draw(Text(ApP.stops[idx]).font(.system(size: L.readSize, weight: .medium)).foregroundColor(Color(red: 0.91, green: 0.90, blue: 0.88)), at: CGPoint(x: L.readX, y: L.readBase), anchor: .bottomLeading)
        ctx.draw(Text(ApP.evs[idx]).font(.system(size: 13)).foregroundColor(Color(red: 0.486, green: 0.502, blue: 0.533)), at: CGPoint(x: L.evX, y: L.evBase), anchor: L.evRight ? .bottomTrailing : .bottomLeading)
        for i in 0..<6 {
            let on = i == idx
            let col = on ? Color(red: 0.91, green: 0.90, blue: 0.88) : Color(red: 0.416, green: 0.431, blue: 0.463)
            if L.horizontal {
                let x = L.sx0 + (L.sx1 - L.sx0) * Double(i) / 5
                ctx.draw(Text(ApP.stops[i]).font(.system(size: L.ssize, weight: .medium)).foregroundColor(col), at: CGPoint(x: x, y: L.sy0), anchor: .center)
            } else {
                let y = L.sy0 + Double(i) * L.sdy
                ctx.draw(Text(ApP.stops[i]).font(.system(size: L.ssize, weight: .medium)).foregroundColor(col), at: CGPoint(x: L.sx1, y: y), anchor: .trailing)
            }
        }
    }

    private struct BladeG { let phi, rb, qx, qy: Double }
    private func bladeGeom(_ i: Int, _ a: Double, _ rot: Double, _ S: Double) -> BladeG {
        let sw = ApP.swing * (ApP.radii[0] * S - a) / ((ApP.radii[0] - ApP.radii[5]) * S)
        let phi = rot + Double(i) * 2 * .pi / 9 + sw
        let rb = ApP.rb * S, d = rb - a
        return BladeG(phi: phi, rb: rb, qx: -cos(phi) * d, qy: -sin(phi) * d)
    }
    private func bladePath(_ g: BladeG, _ C: CGPoint) -> Path {
        let B = 420.0
        var p = Path(CGRect(x: C.x - B, y: C.y - B, width: 2 * B, height: 2 * B))
        p.addEllipse(in: CGRect(x: C.x + g.qx - g.rb, y: C.y + g.qy - g.rb, width: 2 * g.rb, height: 2 * g.rb))
        return p
    }
    private func paintBlade(_ ctx: inout GraphicsContext, _ i: Int, _ a: Double, _ rot: Double, _ C: CGPoint, _ S: Double) {
        let g = bladeGeom(i, a, rot, S)
        let path = bladePath(g, C)
        ctx.drawLayer { layer in
            layer.addFilter(.shadow(color: .black.opacity(0.58), radius: 3.5 * S, x: 2 * S, y: 3 * S))
            layer.fill(path, with: .linearGradient(Gradient(colors: [Color(red: 0.141, green: 0.153, blue: 0.176), Color(red: 0.075, green: 0.082, blue: 0.098)]),
                                                   startPoint: CGPoint(x: C.x - 70, y: C.y - 86), endPoint: CGPoint(x: C.x + 50, y: C.y + 86)), style: FillStyle(eoFill: true))
        }
        // machined bevel on the arc edge, 1.5 u wide
        var e = Path()
        e.addArc(center: CGPoint(x: C.x + g.qx, y: C.y + g.qy), radius: g.rb + 0.75 * S, startAngle: .radians(g.phi - 1.25), endAngle: .radians(g.phi + 1.25), clockwise: false)
        let facing = -(cos(g.phi) + sin(g.phi)) / 2.0.squareRoot()
        let f = clampD((facing + 1) / 2, 0, 1)
        let col = Color(red: (0.145 + 0.149 * f), green: (0.157 + 0.161 * f), blue: (0.180 + 0.176 * f))
        ctx.fill(bevelBand(CGPoint(x: C.x + g.qx, y: C.y + g.qy), g.rb, 1.5 * S, g.phi - 1.25, g.phi + 1.25), with: .color(col))
    }

    // thin band between two radii, used instead of a line so edges stay filled shapes
    private func groove(_ C: CGPoint, _ t: Double, _ r0: Double, _ r1: Double, _ hw: Double) -> Path {
        let nx = -sin(t) * hw, ny = cos(t) * hw
        var p = Path()
        p.move(to: CGPoint(x: C.x + cos(t) * r0 + nx, y: C.y + sin(t) * r0 + ny))
        p.addLine(to: CGPoint(x: C.x + cos(t) * r1 + nx, y: C.y + sin(t) * r1 + ny))
        p.addLine(to: CGPoint(x: C.x + cos(t) * r1 - nx, y: C.y + sin(t) * r1 - ny))
        p.addLine(to: CGPoint(x: C.x + cos(t) * r0 - nx, y: C.y + sin(t) * r0 - ny))
        p.closeSubpath()
        return p
    }
    private func bevelBand(_ Q: CGPoint, _ r: Double, _ w: Double, _ a0: Double, _ a1: Double) -> Path {
        var p = Path()
        p.addArc(center: Q, radius: r + w, startAngle: .radians(a0), endAngle: .radians(a1), clockwise: false)
        p.addArc(center: Q, radius: r, startAngle: .radians(a1), endAngle: .radians(a0), clockwise: true)
        p.closeSubpath()
        return p
    }

    private func drawLight(_ ctx: inout GraphicsContext, C: CGPoint, a: Double, S: Double) {
        let f = a / (56 * S)
        let glowR = a * (1.2 + 1.6 * f) + 6 * S
        ctx.fill(Path(ellipseIn: CGRect(x: C.x - glowR, y: C.y - glowR, width: 2 * glowR, height: 2 * glowR)),
                 with: .radialGradient(Gradient(colors: [Color(red: 1, green: 0.71, blue: 0.278).opacity(0.55 + 0.35 * f), Color(red: 1, green: 0.67, blue: 0.235).opacity(0.22 + 0.25 * f), .clear]),
                                       center: C, startRadius: 0, endRadius: glowR))
        let rc = max(1.2 * S, a * 0.36)
        ctx.fill(Path(ellipseIn: CGRect(x: C.x - rc, y: C.y - rc, width: 2 * rc, height: 2 * rc)),
                 with: .radialGradient(Gradient(colors: [Color(red: 1, green: 0.886, blue: 0.659), Color(red: 1, green: 0.71, blue: 0.278)]), center: C, startRadius: 0, endRadius: rc))
    }
}
