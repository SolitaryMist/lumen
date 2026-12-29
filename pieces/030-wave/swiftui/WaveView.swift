import SwiftUI

// Lumen 030 · Wave — SwiftUI port
// Source only: not compiled, not run on a device or simulator.
//
// Waveform seek bar with 88 bars that lift and fan around the playhead, pointer or drag
// position. Per-bar springs use stiffness 260, damping 24, mass 1 (response 0.39,
// dampingFraction 0.74). A hover arch away from the playhead lifts in cool light gray;
// only the crest around the playhead warms to the single #FFB547 amber accent.
// Press and hold for 320 ms, or drag down 26 pt, to enter precision seek: the window
// zooms to 3.4x bar spacing while the drag moves at 0.25x of the overview speed, and a
// floating chapter capsule appears. Releasing springs back to the overview.
// Respects accessibilityReduceMotion (no fan lean, no breathing, zoom switches directly).

private struct WaveChapter {
    let at: Double
    let name: String
}

private struct WaveSpring {
    static func step(_ x: Double, _ v: Double, _ target: Double, _ dt: Double, k: Double = 260, d: Double = 24) -> (Double, Double) {
        let a = (-k * (x - target) - d * v)
        let nv = v + a * dt
        return (x + nv * dt, nv)
    }
}

@MainActor
final class WaveModel: ObservableObject {
    let bars = 88
    let duration: Double = 252
    let chapters = [
        WaveChapter(at: 0.00, name: "01 Prelude"),
        WaveChapter(at: 0.19, name: "02 Drift"),
        WaveChapter(at: 0.41, name: "03 Crest"),
        WaveChapter(at: 0.63, name: "04 Echo"),
        WaveChapter(at: 0.84, name: "05 Coda"),
    ]
    let fineZoom = 3.4
    let fineSpeed = 0.25
    let archSigma = 0.062
    let archLift = 0.34
    let archRise = 7.0
    let lean = 0.16

    @Published var t: Double = 0.27 * 252
    @Published var playing = false
    @Published var fine = false
    var hover = false
    var hoverU = 0.0
    var down = false
    var moved = false
    var fineTarget = 0.0
    var zoom = 1.0, zoomV = 0.0
    var viewC = 0.5, viewCV = 0.0
    var capShow = 0.0, capV = 0.0
    var capAge = 0.0
    var capOpacity: Double { fineTarget == 1 ? min(1, capAge / 0.12) : clamp(capShow, 0, 1) }
    var detent = 0.0, detentV = 0.0
    var time = 0.0
    var lastChapter = -1
    var anchorX = 0.0, anchorY = 0.0, anchorT = 0.0
    var lastX = 0.0
    var fineAnchorX = 0.0, fineAnchorT = 0.0
    var downAt = Date()
    var reduceMotion = false

    var base: [Double] = []
    var lift: [Double]
    var liftV: [Double]
    var fan: [Double]
    var fanV: [Double]
    var breath: [Double]
    var size = CGSize(width: 500, height: 150)

    init() {
        lift = Array(repeating: 0, count: bars)
        liftV = Array(repeating: 0, count: bars)
        fan = Array(repeating: 0, count: bars)
        fanV = Array(repeating: 0, count: bars)
        breath = Array(repeating: 1, count: bars)
        var seed: UInt32 = 28028
        func rnd() -> Double {
            seed = seed &* 1664525 &+ 1013904223
            return Double(seed) / 4294967296.0
        }
        let chapLevel = [0.42, 0.62, 0.95, 0.7, 0.38]
        for i in 0..<bars {
            let u = (Double(i) + 0.5) / Double(bars)
            var c = 0
            for k in 0..<chapters.count where u >= chapters[k].at { c = k }
            let next = c + 1 < chapters.count ? chapters[c + 1].at : 1
            let local = (u - chapters[c].at) / (next - chapters[c].at)
            let lvlNext = chapLevel[min(c + 1, 4)]
            let lvl = chapLevel[c] + (lvlNext - chapLevel[c]) * pow(local, 2.2) * 0.6
            let phrase = 0.78 + 0.22 * sin(u * .pi * 11 + Double(c)) * sin(u * .pi * 3.3)
            let beat = 0.86 + 0.14 * abs(sin(Double(i) * 1.7))
            let noise = 0.82 + 0.3 * rnd()
            let fadeIn = min(1, 0.35 + u * 4)
            let fadeOut = min(1, 0.3 + (1 - u) * 5)
            base.append(max(0.08, min(1, lvl * phrase * beat * noise * fadeIn * fadeOut)))
        }
    }

    let pad = 6.0
    func trackW() -> Double { Double(size.width) - pad * 2 }
    func uToX(_ u: Double) -> Double {
        let span = 1 / zoom
        return pad + ((u - viewC) / span + 0.5) * trackW()
    }
    func xToU(_ x: Double) -> Double {
        let span = 1 / zoom
        return viewC + ((x - pad) / trackW() - 0.5) * span
    }
    func clamp(_ v: Double, _ a: Double, _ b: Double) -> Double { max(a, min(b, v)) }
    func chapterAt(_ u: Double) -> Int {
        var c = 0
        for k in 0..<chapters.count where u >= chapters[k].at - 1e-6 { c = k }
        return c
    }

    func enterFine() {
        guard !fine else { return }
        fine = true
        fineTarget = 1
        fineAnchorX = lastX
        fineAnchorT = t
    }
    func exitFine() {
        guard fine else { return }
        fine = false
        fineTarget = 0
    }
    func togglePlay() {
        playing.toggle()
        if playing && t >= duration - 0.01 { t = 0 }
    }
    func seekChapter(_ dir: Int) {
        let u = t / duration
        let c = chapterAt(u)
        if dir > 0 {
            t = chapters[min(c + 1, chapters.count - 1)].at * duration
        } else {
            let start = chapters[c].at
            t = ((u - start > 0.03 || c == 0) ? start : chapters[c - 1].at) * duration
        }
    }

    func pointerDown(_ p: CGPoint) {
        let x = Double(p.x)
        down = true; moved = false
        anchorX = x; lastX = x; anchorY = Double(p.y); downAt = Date()
        anchorT = t
        t = clamp(xToU(x), 0, 1) * duration
        hover = true; hoverU = t / duration
    }
    func pointerMoved(_ p: CGPoint, hoverOnly: Bool) {
        let x = Double(p.x)
        if hoverOnly {
            if !down { hover = true; hoverU = clamp(xToU(x), 0, 1) }
            return
        }
        guard down else { return }
        let dx = x - anchorX
        let dy = Double(p.y) - anchorY
        if hypot(dx, dy) > 6 { moved = true }
        if !fine && dy > 26 && dy > abs(dx) * 0.8 { enterFine() }
        if fine {
            // Precision speed is 0.25x of the overview drag speed; the 3.4x zoom is visual only.
            let du = ((x - fineAnchorX) / trackW()) * fineSpeed
            t = clamp(fineAnchorT + du * duration, 0, duration)
        } else if moved {
            t = clamp(xToU(x), 0, 1) * duration
        }
        lastX = x
        hoverU = t / duration
    }
    func pointerUp(touch: Bool) {
        guard down else { return }
        down = false
        exitFine()
        if touch { hover = false }
    }

    func step(_ dt: Double) {
        time += dt
        if down && !fine && !moved && Date().timeIntervalSince(downAt) >= 0.32 { enterFine() }
        if playing && !down {
            t += dt
            if t >= duration { t = duration; playing = false }
        }
        let zT = 1 + (fineZoom - 1) * fineTarget
        if reduceMotion { zoom = zT } else { (zoom, zoomV) = WaveSpring.step(zoom, zoomV, zT, dt, k: 220, d: 26) }
        let u = t / duration
        let half = 0.5 / zoom
        let cT = fineTarget == 1 ? clamp(u, half, 1 - half) : 0.5
        if reduceMotion { viewC = cT } else { (viewC, viewCV) = WaveSpring.step(viewC, viewCV, cT, dt, k: 200, d: 26) }
        (capShow, capV) = WaveSpring.step(capShow, capV, fineTarget, dt, k: 280, d: 26)
        capAge = fineTarget == 1 ? capAge + dt : 0
        (detent, detentV) = WaveSpring.step(detent, detentV, 0, dt, k: 300, d: 18)
        let c = chapterAt(u)
        if lastChapter != -1 && c != lastChapter && fine {
            detentV += (c > lastChapter ? -1 : 1) * 9
        }
        lastChapter = c

        var focusU = u
        if hover && !down { focusU = hoverU }
        let sigma = archSigma * (fine ? 1.25 : 1)
        let span = 1 / zoom
        for i in 0..<bars {
            let bu = (Double(i) + 0.5) / Double(bars)
            let d = (bu - focusU) / span
            let g = exp(-(d * d) / (2 * sigma * sigma))
            breath[i] = playing && !reduceMotion ? 1 + 0.035 * sin(time * 3.1 + Double(i) * 0.55) : 1
            let fanT = clamp(d / sigma, -2, 2) * 0.5 * g
            if reduceMotion { lift[i] = g; fan[i] = 0 } else {
                (lift[i], liftV[i]) = WaveSpring.step(lift[i], liftV[i], g, dt)
                (fan[i], fanV[i]) = WaveSpring.step(fan[i], fanV[i], fanT, dt)
            }
        }
        objectWillChange.send()
    }
}

public struct WaveView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @StateObject private var m = WaveModel()
    @State private var lastDate = Date()
    @State private var dragging = false

    private let ivory = Color(red: 0.929, green: 0.906, blue: 0.863)
    private let text2 = Color(red: 0.604, green: 0.588, blue: 0.557)

    public init() {}

    public var body: some View {
        ZStack {
            Color(red: 0.043, green: 0.043, blue: 0.047).ignoresSafeArea()
            VStack(alignment: .leading, spacing: 0) {
                header
                ZStack(alignment: .topLeading) {
                    TimelineView(.animation) { timeline in
                        Canvas { ctx, size in
                            let dt = min(0.033, max(0.001, timeline.date.timeIntervalSince(lastDate)))
                            DispatchQueue.main.async {
                                lastDate = timeline.date
                                m.reduceMotion = reduceMotion
                                m.size = size
                                m.step(dt)
                            }
                            draw(ctx, size)
                        }
                    }
                    .frame(height: 150)
                    .contentShape(Rectangle())
                    .gesture(drag)
                    .onContinuousHover { phase in
                        switch phase {
                        case .active(let p): m.pointerMoved(p, hoverOnly: true)
                        case .ended: if !m.down { m.hover = false }
                        }
                    }
                    capsule
                }
                .padding(.top, 64)
                times.padding(.top, 10)
                controls.padding(.top, 18)
            }
            .padding(EdgeInsets(top: 28, leading: 30, bottom: 26, trailing: 30))
            .frame(maxWidth: 560)
            .background(
                RoundedRectangle(cornerRadius: 28)
                    .fill(LinearGradient(colors: [Color(red: 0.086, green: 0.086, blue: 0.094), Color(red: 0.067, green: 0.067, blue: 0.075)], startPoint: .top, endPoint: .bottom))
                    .overlay(RoundedRectangle(cornerRadius: 28).stroke(Color.white.opacity(0.07), lineWidth: 1))
            )
            .padding(.horizontal, 20)
        }
    }

    private var header: some View {
        HStack(spacing: 16) {
            RoundedRectangle(cornerRadius: 14)
                .fill(LinearGradient(colors: [Color(red: 0.149, green: 0.149, blue: 0.165), Color(red: 0.082, green: 0.082, blue: 0.090)], startPoint: .topLeading, endPoint: .bottomTrailing))
                .frame(width: 56, height: 56)
                .overlay(Circle().stroke(Color(white: 0.23), lineWidth: 1).frame(width: 34, height: 34))
                .overlay(Circle().fill(Color(red: 0.894, green: 0.871, blue: 0.827)).frame(width: 12, height: 12))
            VStack(alignment: .leading, spacing: 4) {
                Text("Low Tide Letters").font(.system(size: 19, weight: .semibold)).foregroundStyle(Color(red: 0.925, green: 0.910, blue: 0.882))
                Text("Maren Sol · Night Tapes").font(.system(size: 13.5)).foregroundStyle(text2)
            }
            Spacer()
            Text(m.chapters[m.chapterAt(m.t / m.duration)].name)
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(Color(red: 0.812, green: 0.796, blue: 0.765))
                .padding(.horizontal, 11).frame(height: 28)
                .background(Capsule().fill(Color.white.opacity(0.045)))
                .opacity(m.capOpacity > 0.02 ? 0.4 : 1)
        }
    }

    private var capsule: some View {
        let u = m.t / m.duration
        let c = m.chapterAt(u)
        return VStack(alignment: .leading, spacing: 7) {
            HStack {
                Text(m.chapters[c].name).font(.system(size: 12, weight: .semibold))
                Spacer()
                Text(fineTime(m.t)).font(.system(size: 12, weight: .medium)).monospacedDigit().foregroundStyle(text2)
            }
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(Color.white.opacity(0.1))
                    let s0 = m.chapters[c].at
                    let s1 = c + 1 < m.chapters.count ? m.chapters[c + 1].at : 1
                    Capsule().fill(Color(red: 0.812, green: 0.796, blue: 0.765))
                        .frame(width: g.size.width * CGFloat(m.clamp((u - s0) / (s1 - s0), 0, 1)))
                }
            }
            .frame(height: 2)
        }
        .padding(EdgeInsets(top: 8, leading: 12, bottom: 9, trailing: 12))
        .frame(minWidth: 132)
        .background(RoundedRectangle(cornerRadius: 14).fill(Color(red: 0.094, green: 0.094, blue: 0.106).opacity(0.92)))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.white.opacity(0.1), lineWidth: 1))
        .opacity(m.capOpacity)
        .offset(x: m.clamp(m.uToX(u) - 66, 2, Double(m.size.width) - 134), y: -54 + (1 - m.clamp(m.capShow, 0, 1.2)) * 14)
        .allowsHitTesting(false)
    }

    private var times: some View {
        HStack {
            Text(fmt(m.t)).monospacedDigit()
            Spacer()
            Text("0.25×").opacity(m.fine ? 1 : 0).foregroundStyle(Color(red: 0.369, green: 0.361, blue: 0.345))
            Spacer()
            Text("-" + fmt(m.duration - m.t)).monospacedDigit()
        }
        .font(.system(size: 12, weight: .medium))
        .foregroundStyle(text2)
    }

    private var controls: some View {
        HStack(spacing: 26) {
            Button { m.seekChapter(-1) } label: { Image(systemName: "backward.end.fill") }
            Button { m.togglePlay() } label: {
                Image(systemName: m.playing ? "pause.fill" : "play.fill")
                    .font(.system(size: 20))
                    .foregroundStyle(Color(red: 0.067, green: 0.067, blue: 0.075))
                    .frame(width: 56, height: 56)
                    .background(Circle().fill(ivory))
            }
            Button { m.seekChapter(1) } label: { Image(systemName: "forward.end.fill") }
        }
        .buttonStyle(.plain)
        .foregroundStyle(Color(red: 0.663, green: 0.647, blue: 0.616))
        .frame(maxWidth: .infinity)
    }

    private var drag: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { v in
                if !dragging { dragging = true; m.pointerDown(v.startLocation) }
                m.pointerMoved(v.location, hoverOnly: false)
            }
            .onEnded { _ in
                dragging = false
                m.pointerUp(touch: true)
            }
    }

    private func fmt(_ s: Double) -> String {
        let s = max(0, s)
        return "\(Int(s / 60)):" + String(format: "%02d", Int(s) % 60)
    }
    private func fineTime(_ s: Double) -> String {
        let mnt = Int(s / 60)
        let r = s - Double(mnt) * 60
        return String(format: "%02d:%04.1f", mnt, r)
    }

    private func mix(_ a: [Double], _ b: [Double], _ k: Double) -> [Double] {
        [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
    }

    private func draw(_ ctx: GraphicsContext, _ size: CGSize) {
        let W = Double(size.width), H = Double(size.height)
        let u = m.t / m.duration
        let midY = H * 0.54
        let maxH = H * 0.78
        let slot = (m.trackW() / Double(m.bars)) * m.zoom
        let bw = m.clamp(slot * 0.42, 1.5, 7)
        var px = m.uToX(u) + m.detent * 1.2
        // Snap the 2pt playhead so its edges land on even device pixels.
        px = ((px - 1) / 2).rounded() * 2 + 1

        // Precision zoom: fade the waveform out over 28pt at each edge instead of a hard cut.
        if m.zoom > 1.001 {
            let fadeK = m.clamp((m.zoom - 1) / 0.4, 0, 1)
            var fade = ctx
            fade.blendMode = .destinationOut
            fade.fill(Path(CGRect(x: 0, y: 0, width: W, height: H)), with: .linearGradient(
                Gradient(stops: [
                    .init(color: .black.opacity(fadeK), location: 0),
                    .init(color: .black.opacity(0), location: 28 / W),
                    .init(color: .black.opacity(0), location: 1 - 28 / W),
                    .init(color: .black.opacity(fadeK), location: 1),
                ]),
                startPoint: CGPoint(x: 0, y: 0), endPoint: CGPoint(x: W, y: 0)))
        }

        ctx.fill(Path(CGRect(x: m.pad, y: (midY + maxH * 0.5 + 10.5).rounded(), width: m.trackW(), height: 1)), with: .color(.white.opacity(0.05)))

        for k in 1..<m.chapters.count {
            let x = m.uToX(m.chapters[k].at)
            if x < -10 || x > W + 10 { continue }
            var y = midY - maxH * 0.56
            while y < midY + maxH * 0.56 {
                ctx.fill(Path(CGRect(x: x.rounded() - 0.5, y: y, width: 1, height: 2.5)), with: .color(.white.opacity(0.16)))
                y += 6
            }
        }

        if m.hover && !m.down && !m.fine {
            let hx = m.uToX(m.hoverU)
            ctx.fill(Path(CGRect(x: hx.rounded() - 0.5, y: midY - maxH * 0.58, width: 1, height: maxH * 1.16)), with: .color(Color(red: 0.929, green: 0.906, blue: 0.863).opacity(0.16)))
        }

        let playedC = [222.0, 215, 202], unplayedC = [62.0, 63, 68]
        for i in 0..<m.bars {
            let bu = (Double(i) + 0.5) / Double(m.bars)
            let x = m.uToX(bu)
            if x < -20 || x > W + 20 { continue }
            let L = m.clamp(m.lift[i], 0, 1.3)
            let played = bu <= u
            var col = played ? playedC : unplayedC
            let crest = pow(m.clamp(L, 0, 1), 2.2)
            let dPlay = (bu - u) / (1 / m.zoom)
            let sigP = m.archSigma * (m.fine ? 1.25 : 1)
            let playW = exp(-(dPlay * dPlay) / (2 * sigP * sigP))
            col = mix(col, played ? [240, 235, 226] : [120, 118, 114], m.clamp(L, 0, 1) * 0.55 * playW)
            col = mix(col, played ? [214, 218, 224] : [150, 154, 162], m.clamp(L, 0, 1) * 0.8 * (1 - playW))
            col = mix(col, [255, 181, 71], crest * 0.92 * playW)

            let h = m.base[i] * maxH * m.breath[i] * (1 + m.archLift * L)
            let rise = m.archRise * L * (H / 150)
            let ang = reduceMotion ? 0 : m.fan[i] * m.lean * 2
            var c = ctx
            c.translateBy(x: x, y: midY - rise)
            c.rotate(by: .radians(ang))
            let rect = CGRect(x: -bw / 2, y: -h / 2, width: bw, height: h)
            c.fill(Path(roundedRect: rect, cornerRadius: bw / 2), with: .color(Color(red: col[0] / 255, green: col[1] / 255, blue: col[2] / 255).opacity(played ? 1 : 0.95)))
        }

        let top = midY - maxH * 0.62, bot = midY + maxH * 0.62
        let amber = Color(red: 1, green: 0.710, blue: 0.278)
        var head = ctx
        // Soft glow behind the line: 12pt wide, 0.18 at the centre.
        let gcy = (top + bot) / 2
        head.fill(Path(CGRect(x: px - 6, y: top, width: 12, height: bot - top)), with: .radialGradient(
            Gradient(colors: [amber.opacity(0.18), amber.opacity(0)]),
            center: CGPoint(x: px, y: gcy), startRadius: 0, endRadius: 6))
        head.fill(Path(roundedRect: CGRect(x: px - 1, y: top, width: 2, height: bot - top), cornerRadius: 1), with: .color(amber))
        head.fill(Path(ellipseIn: CGRect(x: px - 3, y: top - 6, width: 6, height: 6)), with: .color(amber))
    }
}
