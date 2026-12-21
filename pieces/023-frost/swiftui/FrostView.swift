import SwiftUI

// Lumen 023 · Frost — a hold-to-confirm button under a thin layer of frost.
// Source only: not compiled, not run on a device.
//
// Landscape body 720×432 (radius 28), portrait body 360×450 (radius 24) when the view is narrow and tall.
// The frost is a Canvas drawing of seeded Voronoi crystal cells (large cells ~24 u, fine cells ~10 u). Each cell
// melts when the heat front from the press point passes its crystal threshold, so the frost retreats along the
// crystal boundaries. Hold 1.40 s to unlock; an early release refreezes from the outer edge in 0.55 s.
// Reduce Motion (accessibilityReduceMotion): the frost thins and returns evenly, with no spreading front.
// Sound is not included in this port.

private struct FrostRng {
    var s: UInt32
    init(_ seed: UInt32) { s = seed == 0 ? 1 : seed }
    mutating func next() -> Double {
        s ^= s << 13; s ^= s >> 17; s ^= s << 5
        return Double(s) / 4294967296.0
    }
}

private struct FrostCell {
    var c: CGPoint
    var h: Double      // crystal threshold 0..1
    var poly: [CGPoint]
}

private func frostHash(_ x: Int, _ y: Int, _ seed: UInt32) -> Double {
    var v = UInt32(truncatingIfNeeded: x &* 374761393 &+ y &* 668265263) &+ seed &* 2246822519
    v = (v ^ (v >> 13)) &* 1274126177
    v ^= v >> 16
    return Double(v) / 4294967296.0
}

// Voronoi cells on a jittered grid, clipped to the button rect by the caller.
private func frostCells(size: CGSize, cell: CGFloat, seed: UInt32) -> [FrostCell] {
    let cols = Int(ceil(size.width / cell)) + 2, rows = Int(ceil(size.height / cell)) + 2
    var pts: [CGPoint] = []
    for j in -1..<rows { for i in -1..<cols {
        let jx = frostHash(i, j, seed), jy = frostHash(i, j, seed &+ 77)
        pts.append(CGPoint(x: (CGFloat(i) + 0.15 + 0.7 * CGFloat(jx)) * cell, y: (CGFloat(j) + 0.15 + 0.7 * CGFloat(jy)) * cell))
    } }
    var out: [FrostCell] = []
    for (n, p) in pts.enumerated() {
        // cell polygon = intersection of half-planes with neighbours (bounded start square)
        var poly = [CGPoint(x: p.x - 2 * cell, y: p.y - 2 * cell), CGPoint(x: p.x + 2 * cell, y: p.y - 2 * cell),
                    CGPoint(x: p.x + 2 * cell, y: p.y + 2 * cell), CGPoint(x: p.x - 2 * cell, y: p.y + 2 * cell)]
        for (m, q) in pts.enumerated() where m != n {
            let dx = q.x - p.x, dy = q.y - p.y
            if abs(dx) > 3 * cell || abs(dy) > 3 * cell { continue }
            let mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2
            var clipped: [CGPoint] = []
            let inside: (CGPoint) -> Bool = { ($0.x - mx) * dx + ($0.y - my) * dy <= 0 }
            for k in 0..<poly.count {
                let a = poly[k], b = poly[(k + 1) % poly.count]
                let ia = inside(a), ib = inside(b)
                if ia { clipped.append(a) }
                if ia != ib {
                    let fa = (a.x - mx) * dx + (a.y - my) * dy, fb = (b.x - mx) * dx + (b.y - my) * dy
                    let t = fa / (fa - fb)
                    clipped.append(CGPoint(x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t))
                }
            }
            poly = clipped
            if poly.isEmpty { break }
        }
        let h = 0.18 + 0.62 * frostHash(n, 3, seed &+ 5)
        out.append(FrostCell(c: p, h: h, poly: poly))
    }
    return out
}


private func frostOutline(_ poly: [CGPoint], _ w: CGFloat) -> Path {
    var out = Path()
    for i in 0..<poly.count {
        let a = poly[i], b = poly[(i + 1) % poly.count]
        let dx = b.x - a.x, dy = b.y - a.y
        let len = max(0.001, hypot(dx, dy))
        let nx = -dy / len * w / 2, ny = dx / len * w / 2
        out.move(to: CGPoint(x: a.x + nx, y: a.y + ny))
        out.addLine(to: CGPoint(x: b.x + nx, y: b.y + ny))
        out.addLine(to: CGPoint(x: b.x - nx, y: b.y - ny))
        out.addLine(to: CGPoint(x: a.x - nx, y: a.y - ny))
        out.closeSubpath()
    }
    return out
}

private func frostStep(_ a: Double, _ b: Double, _ x: Double) -> Double {
    let c = min(1, max(0, (x - a) / (b - a))); return c * c * (3 - 2 * c)
}

enum FrostPhase { case idle, holding, refrost, unlocked, reset }

struct FrostView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var phase: FrostPhase = .idle
    @State private var holdT: Double = 0
    @State private var releaseT: Double = 0
    @State private var resetT: Double = 0
    @State private var unlockedT: Double = 0
    @State private var heatAtRelease: Double = 0
    @State private var amber: Double = 0
    @State private var src: CGPoint = .zero
    @State private var pressed = false
    @State private var lastTick: Date = Date()

    private let confirm = 1.40, refrost = 0.55, reset = 1.40, unlockedHold = 1.80

    var body: some View {
        GeometryReader { geo in
            let portrait = geo.size.width < 600 && geo.size.height > geo.size.width
            let bw: CGFloat = portrait ? 360 : 720, bh: CGFloat = portrait ? 450 : 432
            let u = portrait ? min(geo.size.height * 0.82 / bh, (geo.size.width - 24) / bw)
                             : min(geo.size.height * 0.80 / bh, geo.size.width * 0.92 / bw)
            ZStack {
                Color(red: 0.043, green: 0.043, blue: 0.047)
                TimelineView(.animation) { tl in
                    FrostBody(portrait: portrait, u: u, phase: phase, heat: heat, ref: refAmount, amber: amber,
                              src: src, reduced: reduceMotion, unlocked: phase == .unlocked || (phase == .reset && false))
                        .onChange(of: tl.date) { _, now in tick(now) }
                        .contentShape(Rectangle())
                        .gesture(DragGesture(minimumDistance: 0)
                            .onChanged { _ in beginHold() }
                            .onEnded { _ in endHold() })
                }
                .frame(width: bw * u, height: bh * u)
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Hold to unlock")
        .accessibilityValue(phase == .unlocked ? "Unlocked" : "Locked")
    }

    private var heat: Double {
        switch phase {
        case .holding: return 1.36 * pow(min(1, holdT / confirm), 0.8)
        case .refrost: return heatAtRelease
        default: return 0
        }
    }
    private var refAmount: Double {
        switch phase {
        case .refrost: let r = min(1, releaseT / refrost); return r * r * (3 - 2 * r)
        case .reset: return min(1, resetT / reset)
        default: return 0
        }
    }

    private func beginHold() {
        if pressed { return }
        if phase == .unlocked { phase = .reset; resetT = 0; return }
        if phase == .reset { return }
        pressed = true
        if phase != .holding { holdT = 0 }
        phase = .holding
    }
    private func endHold() {
        guard pressed else { return }
        pressed = false
        if phase == .holding { phase = .refrost; releaseT = 0; heatAtRelease = heat }
    }

    private func tick(_ now: Date) {
        let dt = min(0.05, max(0, now.timeIntervalSince(lastTick)))
        DispatchQueue.main.async { lastTick = now }
        switch phase {
        case .holding:
            holdT += dt; amber += (1 - amber) * min(1, dt / 0.08)
            if holdT >= confirm { phase = .unlocked; unlockedT = 0; pressed = false }
        case .refrost:
            releaseT += dt; amber *= exp(-dt / 0.06)
            if releaseT >= refrost { phase = .idle; amber = 0 }
        case .unlocked:
            unlockedT += dt; amber *= exp(-dt / 0.12)
            if unlockedT >= unlockedHold { phase = .reset; resetT = 0 }
        case .reset:
            resetT += dt
            if resetT >= reset { phase = .idle }
        case .idle: break
        }
    }
}

private struct FrostBody: View {
    let portrait: Bool
    let u: CGFloat
    let phase: FrostPhase
    let heat: Double
    let ref: Double
    let amber: Double
    let src: CGPoint
    let reduced: Bool
    let unlocked: Bool

    var body: some View {
        let bw: CGFloat = portrait ? 360 : 720, bh: CGFloat = portrait ? 450 : 432
        let panel = portrait ? CGRect(x: 18, y: 84, width: 324, height: 262) : CGRect(x: 52, y: 76, width: 616, height: 260)
        let btn = portrait ? CGRect(x: 180 - 140.5, y: 215 - 59, width: 281, height: 118) : CGRect(x: 360 - 170, y: 206 - 48, width: 340, height: 96)
        ZStack(alignment: .topLeading) {
            RoundedRectangle(cornerRadius: (portrait ? 24 : 28) * u).fill(Color(red: 0.086, green: 0.090, blue: 0.102))
            RoundedRectangle(cornerRadius: (portrait ? 20 : 22) * u)
                .fill(LinearGradient(colors: [Color(red: 0.075, green: 0.086, blue: 0.106), Color(red: 0.055, green: 0.063, blue: 0.078)], startPoint: .top, endPoint: .bottom))
                .frame(width: panel.width * u, height: panel.height * u)
                .offset(x: panel.minX * u, y: panel.minY * u)
            FrostButton(size: CGSize(width: btn.width * u, height: btn.height * u), radius: (portrait ? 26 : 22) * u, k: u,
                        phase: phase, heat: heat, ref: ref, amber: amber, reduced: reduced)
                .offset(x: btn.minX * u, y: btn.minY * u)
            Text("LUMEN").font(.system(size: 13 * u, weight: .semibold)).tracking(1.5 * u)
                .foregroundColor(Color(white: 0.54)).offset(x: (portrait ? 24 : 28) * u, y: (portrait ? 24 : 28) * u)
            Text("Frost").font(.system(size: max(22, 32 * u), weight: .medium))
                .foregroundColor(Color(red: 0.91, green: 0.902, blue: 0.882))
                .offset(x: (portrait ? 24 : 28) * u, y: bh * u - (portrait ? 24 : 28) * u - max(22, 32 * u))
            Text("Nº 023").font(.system(size: 13 * u)).foregroundColor(Color(white: 0.54))
                .frame(width: bw * u - 2 * (portrait ? 24 : 28) * u, alignment: .trailing)
                .offset(y: bh * u - (portrait ? 24 : 28) * u - 13 * u)
        }
        .frame(width: bw * u, height: bh * u)
    }
}

private struct FrostButton: View {
    let size: CGSize
    let radius: CGFloat
    let k: CGFloat
    let phase: FrostPhase
    let heat: Double
    let ref: Double
    let amber: Double
    let reduced: Bool

    var body: some View {
        let unlocked = phase == .unlocked
        ZStack {
            RoundedRectangle(cornerRadius: radius).fill(Color(red: 0.110, green: 0.122, blue: 0.149))
                .shadow(color: .black.opacity(0.55), radius: 7 * k, y: 6 * k)
            Canvas { ctx, sz in
                drawFrost(&ctx, sz)
            }
            .clipShape(RoundedRectangle(cornerRadius: radius))
            HStack(spacing: 12 * k) {
                Image(systemName: unlocked ? "lock.open.fill" : "lock.fill").font(.system(size: 15 * k))
                    .foregroundColor(Color(red: 0.89, green: 0.90, blue: 0.92))
                Text(unlocked ? "UNLOCKED" : "HOLD TO UNLOCK").font(.system(size: 15 * k, weight: .medium)).tracking(1.2 * k)
                    .foregroundColor(Color(red: 0.91, green: 0.902, blue: 0.882))
            }
            .shadow(color: unlocked ? .clear : Color(red: 0.043, green: 0.051, blue: 0.063).opacity(0.9), radius: 3 * k)
        }
        .frame(width: size.width, height: size.height)
        .contentShape(RoundedRectangle(cornerRadius: radius))
    }

    private func drawFrost(_ ctx: inout GraphicsContext, _ sz: CGSize) {
        let big = frostCells(size: sz, cell: 24 * k, seed: 0x023)
        let fine = frostCells(size: sz, cell: 10 * k, seed: 0x230)
        let centre = CGPoint(x: sz.width / 2, y: sz.height / 2)
        let far = Double(hypot(sz.width / 2, sz.height / 2))
        let frostCol = Color(red: 0.847, green: 0.894, blue: 0.949)
        // amber heat core, only while held (alpha <= 0.34)
        if amber > 0.01 {
            let r = 40 * k
            ctx.fill(Path(ellipseIn: CGRect(x: centre.x - r, y: centre.y - r, width: 2 * r, height: 2 * r)),
                     with: .radialGradient(Gradient(colors: [Color(red: 1, green: 0.71, blue: 0.278).opacity(0.34 * amber), .clear]),
                                           center: centre, startRadius: 0, endRadius: r))
        }
        for cell in big {
            let dist = Double(hypot(cell.c.x - centre.x, cell.c.y - centre.y)) / far
            var melt: Double
            switch phase {
            case .unlocked: melt = 1
            case .refrost:
                let m2 = frostStep(cell.h - 0.14, cell.h + 0.04, heat - dist * 1.02)
                let front = (1 - ref) * 1.2 - 0.12
                let again = frostStep(front - 0.07, front + 0.12, (1 - dist) + 0.16 * (cell.h - 0.5))
                let veil = frostStep(0, 0.55, ref) * (0.62 + 0.2 * cell.h)
                melt = reduced ? frostStep(cell.h - 0.14, cell.h + 0.04, heat - dist * 1.02) * (1 - ref) : m2 * again * (1 - veil)
            case .reset:
                let fromCorner = Double(hypot(sz.width / 2 - abs(cell.c.x - centre.x), sz.height / 2 - abs(cell.c.y - centre.y))) / far
                let fr = frostStep(cell.h * 0.3 - 0.16, cell.h * 0.3 + 0.2, ref * 1.35 - fromCorner)
                let veil = frostStep(0, 0.28, ref) * (1 - frostStep(0.62, 1, ref)) * (0.5 + 0.22 * cell.h)
                melt = reduced ? 1 - ref : (1 - fr) * (1 - veil)
            default:
                melt = reduced ? frostStep(0, 1, (heat / 1.36) * 1.25 - 0.12 - 0.18 * cell.h)
                               : frostStep(cell.h - 0.14, cell.h + 0.04, heat - dist * 1.02)
            }
            let frost = 1 - melt
            if frost <= 0.01 || cell.poly.count < 3 { continue }
            var p = Path(); p.move(to: cell.poly[0]); for q in cell.poly.dropFirst() { p.addLine(to: q) }; p.closeSubpath()
            ctx.fill(p, with: .color(frostCol.opacity((0.38 + 0.2 * cell.h) * frost)))
            ctx.fill(frostOutline(cell.poly, 0.8 * k), with: .color(Color.white.opacity(0.22 * frost)))
        }
        // fine crystal grain: faint small cells on top
        for cell in fine where phase != .unlocked {
            guard cell.poly.count >= 3 else { continue }
            var p = Path(); p.move(to: cell.poly[0]); for q in cell.poly.dropFirst() { p.addLine(to: q) }; p.closeSubpath()
            ctx.fill(frostOutline(cell.poly, 0.5 * k), with: .color(Color.white.opacity(0.06)))
        }
    }
}
