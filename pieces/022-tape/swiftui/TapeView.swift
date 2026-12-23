// Lumen 022 · Tape — SwiftUI (iOS 16+). Dual reels that shift pitch as you wind the tape.
// Source only: not compiled, not run on a device.
//
// A port of tape.js drawn with Canvas: cold-graphite deck, frosted acrylic window, two iron-oxide packs whose
// areas trade places (R_L^2 + R_R^2 constant), steel guide rollers, the head with the single amber slit, and the
// recessed position scale between the bottom rollers. Reel angles are a function of position, so a grabbed reel
// follows the pointer angle 1:1 (dp = -dTheta * R_active / L), the other reel follows by the radius ratio, and the
// bar between the rollers moves the tape by its linear travel. On release the reels coast for 0.5 s and settle back
// into 1x play if the tape was playing. A short press on the head toggles play / pause.
// Sound: the 12 s electric-piano loop is rendered once and read by an AVAudioSourceNode at the signed tape rate
// (negative rates play backwards), through the same soft limiter. Audio starts on the first gesture.
// Reduce Motion (accessibilityReduceMotion): no tension wave on the tape and no breathing of the head light.

import SwiftUI
import AVFoundation

private let tapeTotal = 180.0, p0 = 0.38, gauge = 1.9, maxRate = 8.0

private func clamp(_ v: Double, _ a: Double, _ b: Double) -> Double { min(b, max(a, v)) }
private func radii(_ p: Double, _ rMin: Double, _ rMax: Double) -> (Double, Double) {
    let a = rMin * rMin, b = rMax * rMax - a
    return ((a + (1 - p) * b).squareRoot(), (a + p * b).squareRoot())
}

private struct TapeLayout {
    let portrait: Bool
    var bw: Double { portrait ? 360 : 720 }
    var bh: Double { portrait ? 548 : 432 }
    var win: CGRect { portrait ? CGRect(x: 14, y: 112, width: 332, height: 312) : CGRect(x: 52, y: 76, width: 616, height: 250) }
    var cL: CGPoint { portrait ? CGPoint(x: 106, y: 244) : CGPoint(x: 228, y: 196) }
    var cR: CGPoint { portrait ? CGPoint(x: 254, y: 244) : CGPoint(x: 492, y: 196) }
    var hub: Double { portrait ? 21 : 24 }
    var rMax: Double { portrait ? 64 : 76 }
    var rMin: Double { portrait ? 25 : 30 }
    var gL: CGPoint { portrait ? CGPoint(x: 50, y: 372) : CGPoint(x: 164, y: 286) }
    var gR: CGPoint { portrait ? CGPoint(x: 310, y: 372) : CGPoint(x: 556, y: 286) }
    var head: CGPoint { portrait ? CGPoint(x: 180, y: 382) : CGPoint(x: 360, y: 294) }
    var k: Double { portrait ? 0.86 : 1 }
    var tapeLen: Double { .pi * (rMax * rMax - rMin * rMin) / gauge }
    func angles(_ p: Double) -> (Double, Double) {
        let b = rMax * rMax - rMin * rMin, kk = 2 * tapeLen / b
        let (l, r) = radii(p, rMin, rMax), (l0, r0) = radii(p0, rMin, rMax)
        return (kk * (l - l0), -kk * (r - r0))
    }
}

final class TapeEngine: ObservableObject {
    @Published var p = p0
    @Published var v = 1.0
    @Published var playing = true
    @Published var led = 1.0
    var wasPlaying = true
    var coast = false
    private var coastT = 0.0, coastFrom = 0.0
    var reduced = false
    let sound = TapeSound()

    func advance(_ dt: Double, _ rate: Double) { p = clamp(p + rate * dt / tapeTotal, 0, 1) }

    func step(_ dt: Double, t: Double) {
        if coast {
            coastT += dt
            let q = clamp(coastT / 0.5, 0, 1), target = wasPlaying ? 1.0 : 0.0
            let e = q * q * (3 - 2 * q)
            v = coastFrom + (target - coastFrom) * e
            advance(dt, v)
            if q >= 1 { coast = false; v = target; if wasPlaying { playing = true } }
        } else if playing {
            v += (1 - v) * (1 - exp(-dt / 0.22))
            if abs(1 - v) < 1e-3 { v = 1 }
            advance(dt, v)
            if p >= 1 { playing = false; v = 0 }
        } else { v = 0 }
        let moving = abs(v) > 0.05
        var target = moving ? 1.0 : 0.18
        if moving { target *= reduced ? 1 : 1 + 0.04 * sin(t * 2 * .pi / 2.5) }
        led += (target - led) * (1 - exp(-dt / 0.08))
        sound.setRate(playing || coast ? v : (coast ? v : 0))
    }

    func toggle() {
        if playing { playing = false; v = 0; sound.click() } else { if p >= 1 { p = 0 }; playing = true; sound.click() }
    }

    func beginDrag() { wasPlaying = playing; coast = false }
    func drag(dp: Double, instRate: Double) { p = clamp(p + dp, 0, 1); v = clamp(instRate, -maxRate, maxRate) }
    func endDrag(vEst: Double) { coast = true; coastT = 0; coastFrom = clamp(vEst, -maxRate, maxRate); v = coastFrom }
}

// MARK: - sound

final class TapeSound {
    private let engine = AVAudioEngine()
    private var source: AVAudioSourceNode?
    private var left: [Float] = [], right: [Float] = []
    private var pos = 0.0, rate = 1.0, target = 1.0, gain = 1.0
    private var started = false
    private let lock = NSLock()

    func start() {
        guard !started else { return }
        started = true
        renderMusic()
        let sr = 48000.0
        let node = AVAudioSourceNode { [weak self] _, _, frameCount, abl -> OSStatus in
            guard let self else { return noErr }
            let bufs = UnsafeMutableAudioBufferListPointer(abl)
            let n = self.left.count
            self.lock.lock(); let tgt = self.target; self.lock.unlock()
            for f in 0..<Int(frameCount) {
                self.rate += (tgt - self.rate) * 0.002
                let mag = abs(tgt), audible = mag > 0.001 ? min(1, mag / 0.08) : 0
                self.gain += (audible - self.gain) * 0.0015
                let j = Int(self.pos), fr = Float(self.pos - Double(j)), k = (j + 1) % n
                let a = (self.left[j] * (1 - fr) + self.left[k] * fr) * Float(self.gain)
                let b = (self.right[j] * (1 - fr) + self.right[k] * fr) * Float(self.gain)
                if bufs.count > 0 { bufs[0].mData!.assumingMemoryBound(to: Float.self)[f] = Self.limit(a) }
                if bufs.count > 1 { bufs[1].mData!.assumingMemoryBound(to: Float.self)[f] = Self.limit(b) }
                self.pos += self.rate
                if self.pos >= Double(n) { self.pos -= Double(n) } else if self.pos < 0 { self.pos += Double(n) }
            }
            return noErr
        }
        source = node
        engine.attach(node)
        let fmt = AVAudioFormat(standardFormatWithSampleRate: sr, channels: 2)!
        engine.connect(node, to: engine.mainMixerNode, format: fmt)
        try? AVAudioSession.sharedInstance().setCategory(.ambient)
        try? engine.start()
    }

    // safety limiter: linear below -23.5 dBFS, bending toward -21.2 dBFS
    private static func limit(_ x: Float) -> Float {
        let th = Float(pow(10.0, -23.5 / 20)), c = Float(pow(10.0, -21.2 / 20)), m = abs(x)
        return m <= th ? x : (x < 0 ? -1 : 1) * (th + (c - th) * tanh((m - th) / (c - th)))
    }

    func setRate(_ r: Double) { lock.lock(); target = r; lock.unlock() }
    func click() { /* short mechanical click is mixed by the web build; omitted in this source port */ }

    private func renderMusic() {
        let sr = 48000.0, n = Int(12 * sr)
        var l = [Float](repeating: 0, count: n), r = [Float](repeating: 0, count: n)
        let chords: [[Int]] = [[48, 52, 55, 59, 62], [45, 48, 52, 55, 59], [41, 45, 48, 52, 55], [43, 47, 50, 52, 57]]
        for (ci, ch) in chords.enumerated() {
            let t0 = Double(ci) * 3
            for (vi, m) in ch.enumerated() {
                let f = 440 * pow(2, Double(m - 69) / 12), pan = Double(vi - 2) / 2 * 0.35
                let gl = min(1, 1 - pan), gr = min(1, 1 + pan)
                let amp = (vi == 0 ? 0.9 : 0.55) / (1 + Double(vi) * 0.15)
                let start = Int((t0 + Double(vi) * 0.012) * sr), dur = Int(3.6 * sr)
                for i in 0..<dur {
                    let t = Double(i) / sr, idx = (start + i) % n
                    let env = min(1, t / 0.012) * exp(-t / 1.9)
                    let trem = 1 + 0.06 * sin(2 * .pi * 4.3 * t + Double(vi))
                    let ph = 2 * .pi * f * t
                    let s = (sin(ph) + 0.32 * sin(2 * ph) * exp(-t / 0.6) + 0.12 * sin(3 * ph) * exp(-t / 0.25)) * env * amp * trem
                    l[idx] += Float(s * gl); r[idx] += Float(s * gr)
                }
            }
        }
        var pk: Float = 0
        for i in 0..<n { l[i] = tanh(1.3 * l[i]) / 1.3; r[i] = tanh(1.3 * r[i]) / 1.3; pk = max(pk, abs(l[i]), abs(r[i])) }
        let kk = Float(pow(10.0, -22.7 / 20)) / max(pk, 1e-6)
        for i in 0..<n { l[i] *= kk; r[i] *= kk }
        left = l; right = r
    }
}

// MARK: - view

public struct TapeView: View {
    @StateObject private var engine = TapeEngine()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var drag: DragState? = nil
    @State private var lastDate: Date? = nil

    private struct DragState { var kind: Int; var lastAngle: Double; var lastX: Double; var vEst: Double; var moved: Bool; var t0: Date; var lastT: Date }

    public init() {}

    public var body: some View {
        GeometryReader { geo in
            let portrait = geo.size.height > geo.size.width * 1.05
            let ly = TapeLayout(portrait: portrait)
            let u = max(0.1, min((geo.size.width - 32) / ly.bw, (geo.size.height - 96) / ly.bh))
            let ox = (geo.size.width - ly.bw * u) / 2, oy = (geo.size.height - ly.bh * u) / 2 - 12
            TimelineView(.animation) { tl in
                Canvas { ctx, _ in
                    draw(&ctx, ly: ly, u: u, ox: ox, oy: oy)
                }
                .onChange(of: tl.date) { d in
                    if let last = lastDate { engine.step(min(0.05, d.timeIntervalSince(last)), t: d.timeIntervalSinceReferenceDate) }
                    lastDate = d
                }
            }
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0)
                .onChanged { g in onDrag(g, ly: ly, u: u, ox: ox, oy: oy) }
                .onEnded { _ in onEnd() })
            .onAppear { engine.reduced = reduceMotion }
            .onChange(of: reduceMotion) { engine.reduced = $0 }
            .onDisappear { engine.sound.setRate(0) }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Tape")
            .accessibilityValue(engine.playing ? "Playing" : "Paused")
        }
        .background(Color(red: 0.043, green: 0.043, blue: 0.047))
    }

    private func toU(_ pt: CGPoint, _ u: Double, _ ox: Double, _ oy: Double) -> CGPoint {
        CGPoint(x: (pt.x - ox) / u, y: (pt.y - oy) / u)
    }

    private func onDrag(_ g: DragGesture.Value, ly: TapeLayout, u: Double, ox: Double, oy: Double) {
        let pt = toU(g.location, u, ox, oy)
        let now = Date()
        if drag == nil {
            engine.sound.start()
            let start = toU(g.startLocation, u, ox, oy)
            let dL = hypot(start.x - ly.cL.x, start.y - ly.cL.y), dR = hypot(start.x - ly.cR.x, start.y - ly.cR.y)
            let (rL, rR) = radii(engine.p, ly.rMin, ly.rMax)
            var kind = -1
            if dL <= rL + 10 { kind = 0 } else if dR <= rR + 10 { kind = 1 }
            else if abs(start.y - (ly.gL.y + 8)) < 22 && start.x > ly.gL.x - 10 && start.x < ly.gR.x + 10 { kind = 2 }
            else if abs(start.x - ly.head.x) < 30 && abs(start.y - ly.head.y) < 14 { kind = 3 }
            let c = kind == 1 ? ly.cR : ly.cL
            drag = DragState(kind: kind, lastAngle: atan2(start.y - c.y, start.x - c.x), lastX: start.x, vEst: 0, moved: false, t0: now, lastT: now)
            if kind >= 0 && kind < 3 { engine.beginDrag() }
            return
        }
        guard var d = drag, d.kind >= 0, d.kind < 3 else { return }
        if hypot(g.translation.width, g.translation.height) > 4 { d.moved = true }
        let (rL, rR) = radii(engine.p, ly.rMin, ly.rMax)
        var dp = 0.0
        if d.kind == 2 {
            dp = (pt.x - d.lastX) / ly.tapeLen
            d.lastX = pt.x
        } else {
            let c = d.kind == 1 ? ly.cR : ly.cL
            let a = atan2(pt.y - c.y, pt.x - c.x)
            var da = a - d.lastAngle
            while da > .pi { da -= 2 * .pi }
            while da < -.pi { da += 2 * .pi }
            d.lastAngle = a
            dp = d.kind == 0 ? -da * rL / ly.tapeLen : da * rR / ly.tapeLen
        }
        let before = engine.p
        let dtm = max(1.0 / 240, now.timeIntervalSince(d.lastT))
        let np = clamp(before + dp, 0, 1)
        let inst = (np - before) / dtm * tapeTotal
        d.vEst += (inst - d.vEst) * 0.5
        d.lastT = now
        engine.drag(dp: dp, instRate: d.vEst)
        drag = d
    }

    private func onEnd() {
        guard let d = drag else { return }
        drag = nil
        if d.kind == 3 || (d.kind >= 0 && !d.moved && Date().timeIntervalSince(d.t0) < 0.6) { engine.toggle(); return }
        if d.kind < 0 || !d.moved { return }
        engine.endDrag(vEst: d.vEst)
    }

    private func draw(_ ctx: inout GraphicsContext, ly: TapeLayout, u: Double, ox: Double, oy: Double) {
        ctx.translateBy(x: ox, y: oy); ctx.scaleBy(x: u, y: u)
        let body = Path(roundedRect: CGRect(x: 0, y: 0, width: ly.bw, height: ly.bh), cornerRadius: ly.portrait ? 26 : 28)
        ctx.fill(body, with: .color(Color(red: 0.086, green: 0.090, blue: 0.102)))
        let win = Path(roundedRect: ly.win, cornerRadius: 22)
        ctx.fill(win, with: .color(Color(red: 0.071, green: 0.075, blue: 0.086)))
        var w = ctx
        w.clip(to: win)
        let p = engine.p, (rL, rR) = radii(p, ly.rMin, ly.rMax)
        let (thL, thR) = ly.angles(p)
        // tape runs
        let runY = ly.gL.y + 9
        var run = Path()
        run.move(to: CGPoint(x: ly.cL.x - rL - 1, y: ly.cL.y)); run.addLine(to: CGPoint(x: ly.gL.x, y: runY))
        run.addLine(to: CGPoint(x: ly.gR.x, y: runY)); run.addLine(to: CGPoint(x: ly.cR.x + rR + 1, y: ly.cR.y))
        tapeRun(&w, [CGPoint(x: ly.cL.x - rL - 1, y: ly.cL.y), CGPoint(x: ly.gL.x, y: runY), CGPoint(x: ly.gR.x, y: runY), CGPoint(x: ly.cR.x + rR + 1, y: ly.cR.y)])
        reel(&w, ly.cL, rL, thL, ly.hub, ly.k)
        reel(&w, ly.cR, rR, thR, ly.hub, ly.k)
        for c in [ly.gL, ly.gR] {
            w.fill(Path(ellipseIn: CGRect(x: c.x - 8, y: c.y - 8, width: 16, height: 16)), with: .color(Color(red: 0.60, green: 0.63, blue: 0.66)))
        }
        let h = ly.head
        w.fill(Path(roundedRect: CGRect(x: h.x - 26, y: h.y - 8, width: 52, height: 16), cornerRadius: 3), with: .color(Color(red: 0.16, green: 0.17, blue: 0.19)))
        let amber = Color(red: 1, green: 0.71, blue: 0.278)
        w.fill(Path(ellipseIn: CGRect(x: h.x - 16 * ly.k, y: h.y + 1.5 - 16 * ly.k, width: 32 * ly.k, height: 32 * ly.k)), with: .color(amber.opacity(0.16 * engine.led)))
        w.fill(Path(roundedRect: CGRect(x: h.x - 1.25 * ly.k, y: h.y + 1.5 - 5 * ly.k, width: 2.5 * ly.k, height: 10 * ly.k), cornerRadius: 1.25 * ly.k), with: .color(amber.opacity(min(1, 0.25 + 0.75 * engine.led))))
        // recessed position scale
        let k = ly.k, x0 = ly.gL.x, x1 = ly.gR.x, gy = runY + 6 * k
        w.fill(Path(roundedRect: CGRect(x: x0, y: gy, width: x1 - x0, height: 2 * k), cornerRadius: k), with: .color(.white.opacity(0.06)))
        for i in 0..<7 {
            let tx = x0 + (x1 - x0) * Double(i) / 6
            w.fill(Path(CGRect(x: tx - 0.25 * k, y: gy - 0.5 * k, width: 0.5 * k, height: 1 * k)), with: .color(.white.opacity(0.06)))
        }
        let mx = x0 + (x1 - x0) * p, my = gy - 1.2 * k
        var tri = Path(); tri.move(to: CGPoint(x: mx - 1.8 * k, y: my - 2.2 * k)); tri.addLine(to: CGPoint(x: mx + 1.8 * k, y: my - 2.2 * k)); tri.addLine(to: CGPoint(x: mx, y: my)); tri.closeSubpath()
        w.fill(tri, with: .color(Color(red: 0.616, green: 0.635, blue: 0.667).opacity(0.55)))
        // acrylic reflection
        w.fill(win, with: .linearGradient(Gradient(colors: [.white.opacity(0), .white.opacity(0.04), .white.opacity(0)]), startPoint: ly.win.origin, endPoint: CGPoint(x: ly.win.maxX, y: ly.win.maxY)))
        // labels
        let secs = p * tapeTotal
        let tc = String(format: "%02d:%04.1f", Int(secs / 60), secs.truncatingRemainder(dividingBy: 60))
        ctx.draw(Text(tc).font(.system(size: ly.portrait ? 28 : 26, weight: .medium)).foregroundColor(Color(red: 0.91, green: 0.90, blue: 0.88)), at: CGPoint(x: ly.portrait ? 34 : 76, y: ly.portrait ? 140 : 100), anchor: .leading)
        let rateText = (!engine.playing && !engine.coast) ? "PAUSED" : String(format: "%.1f×", engine.v)
        ctx.draw(Text(rateText).font(.system(size: 14)).foregroundColor(Color(red: 0.616, green: 0.635, blue: 0.667)), at: CGPoint(x: ly.portrait ? 326 : 644, y: ly.portrait ? 140 : 100), anchor: .trailing)
        ctx.draw(Text("Tape").font(.system(size: 30)).foregroundColor(Color(red: 0.91, green: 0.90, blue: 0.88)), at: CGPoint(x: ly.portrait ? 28 : 52, y: ly.bh - 44), anchor: .leading)
        ctx.draw(Text("Nº 022").font(.system(size: 12)).foregroundColor(.gray), at: CGPoint(x: ly.bw - (ly.portrait ? 28 : 52), y: ly.bh - 44), anchor: .trailing)
    }

    private func reel(_ w: inout GraphicsContext, _ c: CGPoint, _ r: Double, _ th: Double, _ hub: Double, _ k: Double) {
        w.fill(Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r + 2.5 * k, width: 2 * r, height: 2 * r)), with: .color(.black.opacity(0.45)))
        w.fill(Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r)),
               with: .radialGradient(Gradient(colors: [Color(red: 0.29, green: 0.20, blue: 0.157), Color(red: 0.18, green: 0.122, blue: 0.098)]), center: c, startRadius: hub * 0.5, endRadius: r))
        var rr = hub + 2, i = 0
        while rr < r - 0.6 {
            let a = 1.15 * (0.05 + 0.05 * (0.5 + 0.5 * sin(Double(i) * 2.3)))
            w.fill(ring(c, rr - 0.225, rr + 0.225), with: .color(Color(red: 0.078, green: 0.047, blue: 0.035).opacity(a)), style: FillStyle(eoFill: true))
            rr += 1.35 * k + 0.25; i += 1
        }
        w.fill(ring(c, r - 0.7 * k, r), with: .color(Color(red: 0.42, green: 0.294, blue: 0.235).opacity(0.85)), style: FillStyle(eoFill: true))
        w.fill(Path(ellipseIn: CGRect(x: c.x - hub, y: c.y - hub, width: 2 * hub, height: 2 * hub)), with: .color(Color(red: 0.62, green: 0.65, blue: 0.69)))
        var hc = w
        hc.translateBy(x: c.x, y: c.y); hc.rotate(by: .radians(th))
        hc.fill(Path(ellipseIn: CGRect(x: -hub * 0.5, y: -hub * 0.5, width: hub, height: hub)), with: .color(Color(red: 0.102, green: 0.106, blue: 0.118)))
        for t in 0..<3 {
            var tooth = Path()
            tooth.move(to: CGPoint(x: -hub * 0.1, y: -hub * 0.5)); tooth.addLine(to: CGPoint(x: hub * 0.1, y: -hub * 0.5))
            tooth.addLine(to: CGPoint(x: hub * 0.13, y: -hub * 0.2)); tooth.addLine(to: CGPoint(x: -hub * 0.13, y: -hub * 0.2)); tooth.closeSubpath()
            var tc = hc; tc.rotate(by: .radians(Double(t) * 2 * .pi / 3))
            tc.fill(tooth, with: .color(Color(red: 0.682, green: 0.706, blue: 0.737)))
        }
    }
}

private func ring(_ c: CGPoint, _ r0: Double, _ r1: Double) -> Path {
    var p = Path()
    p.addEllipse(in: CGRect(x: c.x - r1, y: c.y - r1, width: 2 * r1, height: 2 * r1))
    p.addEllipse(in: CGRect(x: c.x - r0, y: c.y - r0, width: 2 * r0, height: 2 * r0))
    return p
}

private func tapeRun(_ w: inout GraphicsContext, _ pts: [CGPoint]) {
    var p = Path()
    for i in 0..<(pts.count - 1) {
        let a = pts[i], b = pts[i + 1]
        let dx = b.x - a.x, dy = b.y - a.y, l = max(0.001, hypot(dx, dy)), nx = -dy / l, ny = dx / l
        p.move(to: CGPoint(x: a.x + nx, y: a.y + ny)); p.addLine(to: CGPoint(x: b.x + nx, y: b.y + ny))
        p.addLine(to: CGPoint(x: b.x - nx, y: b.y - ny)); p.addLine(to: CGPoint(x: a.x - nx, y: a.y - ny)); p.closeSubpath()
    }
    w.fill(p, with: .color(Color(red: 0.239, green: 0.165, blue: 0.133)))
}
