// Lumen 017 · Sunlight — SwiftUI (iOS 16+, full shader on iOS 17+). A switch that lets the sun in.
// Source only: not compiled, not run on a device.
//
// The wall is drawn by SunlightShader.metal (.colorEffect), a port of the WebGL fragment shader in sunlight.js:
// window light projected per pixel onto a tilted skylight plane, distance-based penumbra, a 32-step shaft with the
// mullion gaps, plaster mottle and grain, the dial's gnomon shadow, motes that only show inside the beam, and a
// static blue-noise dither. iOS 16 gets a simpler wall: the six panes projected on the CPU as parallelograms with a
// 4 pt blur and the dial's capsule shadow, without the shaft, motes or grain. Motion (fixed 240 Hz step), the sun
// path, the drift, the guide and the sound follow sunlight.js number for number.

import SwiftUI
import AVFoundation
import GameController

// MARK: - Parameters (synced with sunlight.js)

enum SunP {
    struct Layout { let bw, bh, br, edge: Double; let tx, ty, tw, th, tr: Double; let R, cy, cx0, cx1, sc: Double; let motes: Int }
    static let land = Layout(bw: 720, bh: 432, br: 28, edge: 28, tx: 60, ty: 120, tw: 600, th: 176, tr: 88,
                             R: 64, cy: 88, cx0: 88, cx1: 512, sc: 1, motes: 64)
    static let port = Layout(bw: 360, bh: 440, br: 24, edge: 24, tx: 20, ty: 160, tw: 320, th: 96, tr: 48,
                             R: 34, cy: 48, cx0: 48, cx1: 272, sc: 320.0 / 600.0, motes: 40)
    // scene (landscape wall units)
    static let ZB = 150.0, K = 0.5
    // the opening reaches past the capsule's right-end arc (x1 360 → 384, y0 95 → 71, y1 288 → 314); the bars keep their places
    static let wx0 = 40.0, wx1 = 384.0, wy0 = 71.0, wy1 = 314.0, bar = 10.0, bar1 = 146.66667, bar2 = 253.33333, yc = 206.94
    static let rim = 0.03   // inner rim along the track edge, 1 u wide: col = mix(col, 1, rim)
    // sun: p is the dial's travel; h = 1 − (1 − p)², τx = 1.8 − 2.8h, τy = 0.42 + 0.03·sin(πp)
    static let tx0 = 1.8, tx1 = -1.0, ty = 0.42, tyArc = 0.03, gate = 0.08
    // the westward drift after switching on: 6 u at y = 88 (0.7° of azimuth)
    static let driftShift = 6.0, driftStart = 0.6, driftIn = 0.6, driftOut = 0.6, driftHold = 4.0
    static let kWall = 0.05, kVol = 0.6, kDust = 0.6
    // motion
    static let ease = SunBezier(0.45, 0, 0.25, 1), back = SunBezier(0.45, 0, 0.55, 1)
    static let D = 1.1, over = 5.0, backS = 0.22, kRef = 1000.0, offK = 0.4
    static let tapU = 4.0, springK = 420.0, springC = 40.0, vMax = 1500.0, vToggle = 400.0, overpull = 6.0, dragTau = 0.05
    static let cx0 = 88.0, cx1 = 512.0, travel = 424.0
    static let dt = 1.0 / 240, maxSteps = 48
    static let entryFade = 0.16, entryAt = 0.24, reducedFade = 0.2
    // the guide without a mouse (same rhythm as the ?rec loop): on, rest, guided drag to p = 0.5 and back, rest, off, rest
    static let holdA = 0.6, guide = 2.7, guideTo = 0.5, holdB = 0.78, holdOff = 0.78
    // motes
    static let dustSeed: UInt32 = 0x017, dustN = 64, dustSigma = 0.6
    // sound
    static let airSeed: UInt32 = 0x017, airFc = 700.0, airFcSpan = 900.0, airQ = 0.7, airGain = 0.022, airOff = 0.6, airPan = 0.6
    static let stNoiseHz = 2200.0, stNoiseQ = 1.2, stNoiseTau = 0.005, stNoisePeak = 0.05
    static let stFrom = 180.0, stTo = 140.0, stTau = 0.035, stPeak = 0.045, stAttack = 0.002, stEnd = 0.12, stOffPitch = 0.84, stGap = 0.12, stTrim = 0.62
    static let limit = 1.2, offRamp = 0.02
    // colours
    static let page = Color(red: 11 / 255, green: 11 / 255, blue: 12 / 255)
    static let body = Color(red: 21 / 255, green: 21 / 255, blue: 23 / 255)
    static let ink = Color(red: 232 / 255, green: 230 / 255, blue: 225 / 255)
    static let muted = Color(red: 138 / 255, green: 138 / 255, blue: 138 / 255)
    static let dotOff: [Double] = [58, 58, 60], dotOn: [Double] = [255, 181, 71]   // #3A3A3C → #FFB547
}

@inline(__always) fileprivate func clampD(_ v: Double, _ a: Double, _ b: Double) -> Double { min(b, max(a, v)) }
fileprivate func sstep(_ e0: Double, _ e1: Double, _ x: Double) -> Double { let c = clampD((x - e0) / (e1 - e0), 0, 1); return c * c * (3 - 2 * c) }

/// cubic-bezier timing, solved by bisection like sunlight.js
struct SunBezier {
    let x1, y1, x2, y2: Double
    init(_ x1: Double, _ y1: Double, _ x2: Double, _ y2: Double) { self.x1 = x1; self.y1 = y1; self.x2 = x2; self.y2 = y2 }
    func callAsFunction(_ x: Double) -> Double {
        if x <= 0 { return 0 }
        if x >= 1 { return 1 }
        var lo = 0.0, hi = 1.0, t = x
        for _ in 0..<48 {
            t = (lo + hi) / 2
            let bx = 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t
            if bx < x { lo = t } else { hi = t }
        }
        t = (lo + hi) / 2
        return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t
    }
}

// MARK: - Sun and motion (landscape wall units; portrait maps through p)

enum Sun {
    static func pOf(_ cx: Double) -> Double { (cx - SunP.cx0) / SunP.travel }
    static func tau(_ p: Double) -> (Double, Double) {
        let q = clampD(p, -0.05, 1.05), h = 1 - (1 - q) * (1 - q)
        return (SunP.tx0 + (SunP.tx1 - SunP.tx0) * h, SunP.ty + SunP.tyArc * sin(Double.pi * clampD(p, 0, 1)))
    }
    static func gate(_ p: Double) -> Double { sstep(0, SunP.gate, p) }
    static let driftTx = -SunP.driftShift * (1 - SunP.K * SunP.ty) / (SunP.ZB + SunP.K * 88)
    static func kOf(_ v: Double) -> Double { clampD(abs(v) / SunP.kRef, 0, 1) * (v < 0 ? SunP.offK : 1) }
    static func overpull(_ e: Double) -> Double { SunP.overpull * tanh(e / SunP.overpull) }
    static func shown(_ x: Double) -> Double { x > SunP.cx1 ? SunP.cx1 + overpull(x - SunP.cx1) : x < SunP.cx0 ? SunP.cx0 - overpull(SunP.cx0 - x) : x }
    /// the leading edge of the patch at y = 88, for the pan of the air
    static func bladeX(_ p: Double) -> Double { let (tx, ty) = tau(p); return SunP.wx1 - (SunP.ZB + SunP.K * 88) / (1 - SunP.K * ty) * tx }
    static func pan(_ p: Double) -> Double { clampD(SunP.airPan * (bladeX(p) - 300) / 300, -1, 1) }
    /// the loop's first frame (p = 0.6 mid-move, k 0.854) caps the direct term (with 1% margin), the shaft and the motes
    static let k0 = 0.854
    static let peakRef: Double = { let (tx, ty) = tau(0.6); return (1 + SunP.kWall * k0) / (tx * tx + ty * ty + 1).squareRoot() }()
    static func wallLift(_ tx: Double, _ ty: Double, _ k: Double) -> Double {
        let d = (1 + SunP.kWall * k) / (tx * tx + ty * ty + 1).squareRoot()
        // frames with a more frontal sun than the first frame's are held 1% under it, so the first frame is strictly the brightest
        return (1 + SunP.kWall * k) * min(1, peakRef / d) * (1 - 0.01 * sstep(1.0005, 1.02, d / peakRef))
    }
    /// the drift as 0…1 of its travel, u s after it starts: ease in over a, steady for L, ease out over b
    static func driftProfile(_ u: Double, _ a: Double, _ L: Double, _ b: Double) -> Double {
        if u <= 0 { return 0 }
        let tot = a / 2 + L + b / 2
        if u < a { let c = u / a; return a * (c * c * c - c * c * c * c / 2) / tot }
        if u < a + L { return (a / 2 + u - a) / tot }
        if u < a + L + b { let c = (u - a - L) / b; return (a / 2 + L + b * (c - c * c * c + c * c * c * c / 2)) / tot }
        return 1
    }
}

/// One dial move: x(τ) = x0 + (to + σ·5 − x0)·E(τ) + v0·D·τ(1−τ)², then 220 ms back. E′(1) = 0, so it stops at the top.
struct SunMove {
    let t0, x0, v0, target, sg: Double
    let on: Bool
    init(t0: Double, x0: Double, v0: Double, on: Bool) {
        self.t0 = t0; self.x0 = x0; self.v0 = v0; self.on = on
        target = on ? SunP.cx1 : SunP.cx0; sg = on ? 1 : -1
    }
    func pos(_ t: Double) -> Double {
        let r = t - t0, D = SunP.D, top = target + sg * SunP.over
        if r <= 0 { return x0 }
        if r < D { let s = r / D; return x0 + (top - x0) * SunP.ease(s) + v0 * D * s * (1 - s) * (1 - s) }
        if r < D + SunP.backS { return top - sg * SunP.over * SunP.back((r - D) / SunP.backS) }
        return target
    }
    func vel(_ t: Double) -> Double { let h = 1.0 / 4800; return (pos(t + h) - pos(t - h)) / (2 * h) }
}

// MARK: - Motes and blue noise (same seeds as the web build)

struct Mote { let x, y, z, r, b: Double; let ph: (Double, Double, Double) }
enum SunNoise {
    static func mulberry(_ seed: UInt32) -> () -> Double {
        var a = seed
        return {
            a = a &+ 0x6D2B79F5
            var t = a
            t = (t ^ (t >> 15)) &* (t | 1)
            t ^= t &+ ((t ^ (t >> 7)) &* (t | 61))
            return Double(t ^ (t >> 14)) / 4294967296
        }
    }
    static let motes: [Mote] = {
        let r = mulberry(SunP.dustSeed), tw = 2 * Double.pi
        func L(_ a: Double, _ b: Double) -> Double { a + (b - a) * r() }
        return (0..<SunP.dustN).map { _ in
            let x = L(0, 600), y = L(0, 176), z = L(8, 100), rr = L(0.8, 1.3), b = L(0.45, 1.0)
            return Mote(x: x, y: y, z: z, r: rr, b: b, ph: (L(0, tw), L(0, tw), L(0, tw)))
        }
    }()
    /// period exactly 7.5 s
    static func pos(_ m: Mote, _ t: Double) -> (Double, Double, Double) {
        let w = 2 * Double.pi / 7.5
        return (m.x + 7 * sin(w * t + m.ph.0) + 2.5 * sin(2 * w * t + m.ph.1), m.y + 4 * sin(w * t + m.ph.1) + 2 * sin(3 * w * t + m.ph.2), m.z)
    }
    /// 64×64 void and cluster (toroidal Gaussian energy, σ 1.5), ranks 0…1
    static let blue: [Float] = {
        let n = 64, N = n * n
        var ker = [Float](repeating: 0, count: N)
        for y in 0..<n { for x in 0..<n { let dx = Float(min(x, n - x)), dy = Float(min(y, n - y)); ker[y * n + x] = exp(-(dx * dx + dy * dy) / 4.5) } }
        var on = [Bool](repeating: false, count: N), E = [Float](repeating: 0, count: N), rank = [Int](repeating: 0, count: N)
        func put(_ p: Int, _ sg: Float) {
            let px = p % n, py = p / n; on[p] = sg > 0
            for y in 0..<n { let ry = ((y - py + n) % n) * n; for x in 0..<n { E[y * n + x] += sg * ker[ry + (x - px + n) % n] } }
        }
        func pick(_ want: Bool, _ best: Bool) -> Int {
            var b = -1, bv: Float = best ? -.infinity : .infinity
            for p in 0..<N where on[p] == want { if best ? E[p] > bv : E[p] < bv { bv = E[p]; b = p } }
            return b
        }
        let rnd = mulberry(0x017b1e)
        var ones = 0
        while ones < N / 10 { let p = Int(rnd() * Double(N)); if !on[p] { put(p, 1); ones += 1 } }
        while true { let c = pick(true, true); put(c, -1); let v = pick(false, false); if v == c { put(c, 1); break }; put(v, 1) }
        let start = on, E0 = E
        for r in stride(from: ones - 1, through: 0, by: -1) { let c = pick(true, true); put(c, -1); rank[c] = r }
        on = start; E = E0
        for r in ones..<N { let v = pick(false, false); put(v, 1); rank[v] = r }
        return rank.map { Float(($0 * 256) / N) / 255 }
    }()
}

/// the window mask seen from (x, y, z) along (tx, ty, 1), for the motes on the CPU
fileprivate func winMask(_ x: Double, _ y: Double, _ z: Double, _ tx: Double, _ ty: Double) -> Double {
    let lam = (SunP.ZB + SunP.K * y - z) / (1 - SunP.K * ty)
    if lam <= 0 { return 0 }
    let Qx = x + lam * tx, Qy = y + lam * ty, t = lam * (1 + tx * tx + ty * ty).squareRoot()
    let w = clampD(0.045 * (t - 215), 1.5, 14)
    func box(_ v: Double, _ lo: Double, _ hi: Double) -> Double { sstep(lo - w / 2, lo + w / 2, v) * (1 - sstep(hi - w / 2, hi + w / 2, v)) }
    var m = box(Qx, SunP.wx0, SunP.wx1) * box(Qy, SunP.wy0, SunP.wy1)
    for c in [SunP.bar1, SunP.bar2] { m *= 1 - box(Qx, c - SunP.bar / 2, c + SunP.bar / 2) }
    let yc = SunP.yc
    return m * (1 - box(Qy, yc - SunP.bar / 2, yc + SunP.bar / 2))
}

// MARK: - Sound: air and the settle knock, one source node through tanh(1.2x)/tanh(1.2)

final class SunAudio {
    private let engine = AVAudioEngine()
    private var node: AVAudioSourceNode!
    private var sr = 48000.0
    private var noise: [Float] = []
    private var ni = 0
    // biquad state for the air
    private var b0 = 0.0, b2 = 0.0, a1 = 0.0, a2 = 0.0, x1 = 0.0, x2 = 0.0, y1 = 0.0, y2 = 0.0
    // targets written from the main thread, followed per sample (τ 12 ms, as setTargetAtTime in the web build)
    private var gT = 0.0, fT = SunP.airFc, panT = 0.0, g = 0.0, f = SunP.airFc, pan = 0.0
    private var master = 1.0, masterT = 1.0
    private var voices: [(buf: [Float], i: Int, pan: Double)] = []
    private let lock = NSLock()
    private var started = false

    func start() {
        guard !started else { return }
        started = true
        try? AVAudioSession.sharedInstance().setCategory(.ambient)
        try? AVAudioSession.sharedInstance().setActive(true)
        sr = engine.outputNode.outputFormat(forBus: 0).sampleRate
        if sr <= 0 { sr = 48000 }
        noise = SunAudio.xorshift(Int(2 * sr), seed: SunP.airSeed)
        let fmt = AVAudioFormat(standardFormatWithSampleRate: sr, channels: 2)!
        node = AVAudioSourceNode(format: fmt) { [unowned self] _, _, count, abl in
            let bufs = UnsafeMutableAudioBufferListPointer(abl)
            let L = bufs[0].mData!.assumingMemoryBound(to: Float.self), R = bufs[1].mData!.assumingMemoryBound(to: Float.self)
            self.lock.lock(); defer { self.lock.unlock() }
            let a = 1 - exp(-1 / (0.012 * self.sr)), am = 1 - exp(-1 / (SunP.offRamp / 3 * self.sr)), nrm = tanh(SunP.limit)
            for i in 0..<Int(count) {
                self.g += (self.gT - self.g) * a; self.f += (self.fT - self.f) * a; self.pan += (self.panT - self.pan) * a
                self.master += (self.masterT - self.master) * am
                if i % 32 == 0 { self.setBand(self.f) }
                let x = Double(self.noise[self.ni]); self.ni = (self.ni + 1) % self.noise.count
                let y = self.b0 * x + self.b2 * self.x2 - self.a1 * self.y1 - self.a2 * self.y2
                self.x2 = self.x1; self.x1 = x; self.y2 = self.y1; self.y1 = y
                let air = y * self.g
                var l = air * cos((self.pan + 1) * Double.pi / 4), r = air * sin((self.pan + 1) * Double.pi / 4)
                for k in self.voices.indices where self.voices[k].i < self.voices[k].buf.count {
                    let v = Double(self.voices[k].buf[self.voices[k].i]); self.voices[k].i += 1
                    let pp = self.voices[k].pan
                    l += v * (pp <= 0 ? 1 : 1 - pp); r += v * (pp >= 0 ? 1 : 1 + pp)
                }
                L[i] = Float(tanh(SunP.limit * l * self.master) / nrm); R[i] = Float(tanh(SunP.limit * r * self.master) / nrm)
            }
            self.voices.removeAll { $0.i >= $0.buf.count }
            return noErr
        }
        engine.attach(node)
        engine.connect(node, to: engine.mainMixerNode, format: fmt)
        try? engine.start()
    }
    private func setBand(_ fc: Double) {
        let w = 2 * Double.pi * fc / sr, al = sin(w) / (2 * SunP.airQ), a0 = 1 + al
        b0 = al / a0; b2 = -al / a0; a1 = -2 * cos(w) / a0; a2 = (1 - al) / a0
    }
    func air(k: Double, off: Bool, pan p: Double) {
        lock.lock(); gT = SunP.airGain * k * k * (off ? SunP.airOff : 1); fT = SunP.airFc + SunP.airFcSpan * k; panT = p; lock.unlock()
    }
    func setOn(_ on: Bool) { lock.lock(); masterT = on ? 1 : 0; lock.unlock() }
    /// a knuckle on plaster: 2.2 kHz band of noise (τ 5 ms) over a sine 180 → 140 Hz (τ 35 ms); ×0.84 pitch when off
    func settle(on: Bool, pan p: Double) {
        guard started else { return }
        let fm = on ? 1 : SunP.stOffPitch, n = Int(SunP.stEnd * sr)
        var out = [Float](repeating: 0, count: n)
        let nz = SunAudio.xorshift(Int(0.06 * sr), seed: 0x17ab)
        let w = 2 * Double.pi * SunP.stNoiseHz * fm / sr, al = sin(w) / (2 * SunP.stNoiseQ), a0 = 1 + al
        let nb0 = al / a0, nb2 = -al / a0, na1 = -2 * cos(w) / a0, na2 = (1 - al) / a0
        var nx1 = 0.0, nx2 = 0.0, ny1 = 0.0, ny2 = 0.0, ph = 0.0
        for i in 0..<n {
            let t = Double(i) / sr
            let fr = (SunP.stTo + (SunP.stFrom - SunP.stTo) * exp(-t / SunP.stTau)) * fm
            ph += 2 * Double.pi * fr / sr
            let env = t < SunP.stAttack ? t / SunP.stAttack : exp(-(t - SunP.stAttack) / SunP.stTau)
            let tailFade = t > SunP.stEnd - 0.02 ? (SunP.stEnd - t) / 0.02 : 1
            var s = SunP.stPeak * env * tailFade * sin(ph)
            if i < nz.count {
                let x = Double(nz[i]), y = nb0 * x + nb2 * nx2 - na1 * ny1 - na2 * ny2
                nx2 = nx1; nx1 = x; ny2 = ny1; ny1 = y
                let ne = t < SunP.stAttack ? t / SunP.stAttack : exp(-(t - SunP.stAttack) / SunP.stNoiseTau)
                s += SunP.stNoisePeak * ne * y
            }
            out[i] = Float(s * SunP.stTrim)
        }
        lock.lock(); voices.append((out, 0, clampD(p, -1, 1))); lock.unlock()
    }
    func stop() { engine.stop(); started = false }
    static func xorshift(_ n: Int, seed: UInt32) -> [Float] {
        var x = seed == 0 ? 1 : seed
        var out = [Float](repeating: 0, count: n)
        for i in 0..<n { x ^= x << 13; x ^= x >> 17; x ^= x << 5; out[i] = Float(Double(x) / 4294967296 * 2 - 1) }
        return out
    }
}

// MARK: - Model: a fixed 240 Hz step, read by the TimelineView each frame

final class SunModel: ObservableObject {
    enum Mode { case rest, move, spring, drag, guide }
    @Published var checked = false
    @Published var soundOn = true
    @Published var fine = false
    var t = 0.0, acc = 0.0, lastNow: Double? = nil
    var mode = Mode.rest, x = SunP.cx0, v = 0.0, move: SunMove? = nil, lpV = 0.0, dragRaw = SunP.cx0, target = SunP.cx0
    var dustT = 0.0, settled = true, quiet = false, dir = true, g0 = 0.0
    var driftR0 = 0.0, driftT0 = Double.infinity, driftFrozen = 0.0
    var reduced = false
    var entryAt: Double? = SunP.entryAt, demo: (phase: Int, next: Double)? = nil, demoPlan = false
    var fade: (t0: Double, from: Double)? = nil
    var lastSettle = -1e9
    let audio = SunAudio()

    func setup(reduced r: Bool, fine f: Bool) {
        reduced = r; fine = f
        if r { checked = true; x = SunP.cx1; entryAt = nil } else { demoPlan = !f }
    }
    func pointerSeen() { if !fine { fine = true; demo = nil; demoPlan = false } }
    var curX: Double {
        switch mode {
        case .move: return move!.pos(t)
        case .spring: return Sun.shown(x)
        case .guide: return guideX(t)
        default: return x
        }
    }
    var curV: Double {
        switch mode {
        case .move: return move!.vel(t)
        case .drag: return lpV
        case .guide: return (guideX(t + 1e-3) - guideX(t - 1e-3)) / 2e-3
        default: return v
        }
    }
    /// the guided drag: p = 1 − (1 − 0.5)·(1 − cos 2πu)/2, eased in and out on each leg
    func guideX(_ tt: Double) -> Double {
        let u = clampD((tt - g0) / SunP.guide, 0, 1)
        return SunP.cx1 - SunP.travel * (1 - SunP.guideTo) * (1 - cos(2 * Double.pi * u)) / 2
    }
    func driftNow(_ tt: Double) -> Double {
        if reduced { return 0 }
        if driftT0 == .infinity { return driftFrozen }
        return driftR0 + (1 - driftR0) * Sun.driftProfile(tt - driftT0, SunP.driftIn, SunP.driftHold, SunP.driftOut)
    }
    func driftOn(_ t0: Double) { let r = driftNow(t); driftR0 = r; driftT0 = t0; driftFrozen = r }
    func driftOff() { let r = driftNow(t); driftR0 = r; driftT0 = .infinity; driftFrozen = r }

    func toggle(to on: Bool, source: String) {
        if on == checked && mode != .spring && mode != .drag { return }
        checked = on
        if reduced {
            fade = (t, x); x = on ? SunP.cx1 : SunP.cx0; v = 0; mode = .rest
            if source != "demo" && source != "entry" { settleSound(on) }
            return
        }
        move = SunMove(t0: t, x0: curX, v0: curV, on: on); mode = .move
        if on { driftOn(t + SunP.driftStart * SunP.D) } else { driftOff() }
        settled = false; quiet = source == "demo" || source == "entry"; dir = on
    }
    func userToggle(to on: Bool) { stopAuto(); if soundOn { audio.start() }; toggle(to: on, source: "user") }
    func stopAuto() { demo = nil; entryAt = nil }
    func settleSound(_ on: Bool) {
        let now = CACurrentMediaTime(); if now - lastSettle < SunP.stGap { return }; lastSettle = now
        audio.settle(on: on, pan: Sun.pan(Sun.pOf(curX)))
        #if os(iOS)
        UIImpactFeedbackGenerator(style: .soft).impactOccurred()
        #endif
    }
    func setSound(_ on: Bool) { soundOn = on; if on { audio.start() }; audio.setOn(on) }

    // drag (scene units)
    func dragBegan() { stopAuto(); if soundOn { audio.start() }; driftOff(); x = curX; mode = .drag; lpV = 0; dragRaw = x }
    func dragTo(_ raw: Double) { dragRaw = raw }
    func dragEnded() {
        let vv = lpV, on = abs(vv) > SunP.vToggle ? vv > 0 : Sun.pOf(dragRaw) >= 0.5
        checked = on; if on { driftOn(t + 0.2) } else { driftOff() }
        mode = .spring; v = clampD(vv, -SunP.vMax, SunP.vMax); x = Sun.shown(dragRaw); target = on ? SunP.cx1 : SunP.cx0
        settled = false; quiet = false; dir = on
    }

    private func step(_ dt: Double) {
        t += dt
        if !reduced { dustT += dt }
        switch mode {
        case .drag:
            let nx = Sun.shown(dragRaw), vv = (nx - x) / dt; x = nx
            lpV += dt / (SunP.dragTau + dt) * (vv - lpV)
        case .spring:
            let a = -SunP.springK * (x - target) - SunP.springC * v
            v += a * dt; x += v * dt
            if !settled && abs(x - target) < 0.5 { settled = true; settleSound(dir) }
            if abs(x - target) < 0.01 && abs(v) < 0.5 { x = target; v = 0; mode = .rest }
        case .guide:
            if t - g0 >= SunP.guide { x = SunP.cx1; v = 0; mode = .rest }
        case .move:
            let m = move!, r = t - m.t0
            if !settled && r >= SunP.D { settled = true; if !quiet { settleSound(m.on) } }
            if r >= SunP.D + SunP.backS { x = m.target; v = 0; mode = .rest }
        case .rest: break
        }
        if mode == .rest && !checked && x == SunP.cx0 { driftR0 = 0; driftT0 = .infinity; driftFrozen = 0 }
    }
    private func demoStep() {
        guard var d = demo else { return }
        switch d.phase {
        case 0: toggle(to: true, source: "demo"); d.phase = 1; d.next = t + SunP.D + SunP.backS + SunP.holdA
        case 1: g0 = t; x = SunP.cx1; v = 0; mode = .guide; d.phase = 2; d.next = t + SunP.guide + SunP.holdB
        default: toggle(to: false, source: "demo"); d.phase = 0; d.next = t + SunP.D + SunP.backS + SunP.holdOff
        }
        demo = d
    }
    struct Frame { var x, k, drift, dotP: Double; var fadeFrom: Double?; var fadeMix: Double; var dustT: Double }
    /// advance to the wall clock in fixed 1/240 s steps and return what to draw
    func advance(_ now: Double) -> Frame {
        let el = min(0.1, now - (lastNow ?? now)); lastNow = now
        acc += el
        var n = 0
        while acc >= SunP.dt && n < SunP.maxSteps { step(SunP.dt); acc -= SunP.dt; n += 1 }
        if n == SunP.maxSteps { acc = 0 }
        if let at = entryAt, t >= at { entryAt = nil; toggle(to: true, source: "entry"); if demoPlan { demo = (1, t + SunP.D + SunP.backS + SunP.holdA) } }
        if let d = demo, t >= d.next, mode == .rest { demoStep() }
        let cx = curX, vv = curV, k = reduced ? 0 : Sun.kOf(vv)
        var f = Frame(x: cx, k: k, drift: driftNow(t), dotP: Sun.pOf(cx), fadeFrom: nil, fadeMix: 1, dustT: dustT)
        if let fd = fade {
            let m = clampD((t - fd.t0) / SunP.reducedFade, 0, 1)
            f.fadeFrom = fd.from; f.fadeMix = m; f.dotP = Sun.pOf(fd.from) + (Sun.pOf(cx) - Sun.pOf(fd.from)) * m
            if m >= 1 { fade = nil }
        }
        let kk = quiet && mode == .move ? 0 : k
        audio.air(k: reduced ? 0 : kk, off: vv < 0, pan: Sun.pan(Sun.pOf(cx)))
        return f
    }
}

// MARK: - View

public struct SunlightView: View {
    @StateObject private var model = SunModel()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var shown = false
    public init() {}

    public var body: some View {
        GeometryReader { geo in
            let portrait = geo.size.width < 600 && geo.size.height > geo.size.width
            let L = portrait ? SunP.port : SunP.land
            let u = min(min(720, geo.size.width * 0.92) / L.bw, geo.size.height * (portrait ? 0.80 : 0.86) / L.bh)
            ZStack {
                SunP.page.ignoresSafeArea()
                VStack(spacing: 24) {
                    Toggle(isOn: Binding(get: { model.checked }, set: { model.userToggle(to: $0) })) {
                        Text("Sunlight")
                    }
                    .toggleStyle(SunlightToggleStyle(model: model, L: L, u: u))
                    .opacity(shown ? 1 : 0)
                    Text(model.fine ? "Click, drag, or press Space" : "Tap to let the sun in")
                        .font(.custom("Inter", size: 13)).foregroundColor(SunP.muted)
                        .opacity(shown ? 1 : 0)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                VStack {
                    HStack {
                        Spacer()
                        Button { model.setSound(!model.soundOn) } label: {
                            (Text("Sound ").foregroundColor(SunP.muted) + Text(model.soundOn ? "On" : "Off").fontWeight(.medium).foregroundColor(SunP.ink))
                                .font(.custom("Inter", size: 13))
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(model.soundOn ? .isSelected : [])
                    }
                    Spacer()
                }
                .padding(.top, 20).padding(.trailing, 24)
            }
        }
        .onAppear {
            let fine = SunlightView.hasFinePointer()
            model.setup(reduced: reduceMotion, fine: fine)
            withAnimation(reduceMotion ? nil : .linear(duration: SunP.entryFade)) { shown = true }
        }
        .onDisappear { model.audio.stop() }
    }

    /// a Mac, an iOS app running on a Mac, or a mouse / trackpad connected to an iPad; hover events also switch it on
    static func hasFinePointer() -> Bool {
        if ProcessInfo.processInfo.isiOSAppOnMac || ProcessInfo.processInfo.isMacCatalystApp { return true }
        return GCMouse.current != nil
    }
}

struct SunlightToggleStyle: ToggleStyle {
    @ObservedObject var model: SunModel
    let L: SunP.Layout
    let u: Double
    @State private var grab: Double? = nil
    @State private var pressX: Double = 0
    @State private var moving = false
    @State private var nameW: Double = 110

    func makeBody(configuration: Configuration) -> some View {
        let W = L.bw * u, H = L.bh * u, nfs = min(32, max(22, 32 * u))
        return ZStack(alignment: .topLeading) {
            // body: #151517, an oblique light, bottom-right vignette, 1 pt edge and a contact shadow
            RoundedRectangle(cornerRadius: L.br * u, style: .continuous)
                .fill(SunP.body)
                .overlay(RoundedRectangle(cornerRadius: L.br * u, style: .continuous)
                    .fill(LinearGradient(stops: [.init(color: .white.opacity(0.055), location: 0), .init(color: .clear, location: 0.42)], startPoint: .topLeading, endPoint: .bottomTrailing)))
                .overlay(RoundedRectangle(cornerRadius: L.br * u, style: .continuous)
                    .fill(RadialGradient(colors: [.black.opacity(0.25), .clear], center: .bottomTrailing, startRadius: 0, endRadius: max(W, H) * 0.7)))
                .overlay(EdgeRing(r: L.br * u, w: 1)
                    .fill(LinearGradient(colors: [.white.opacity(0.14), .white.opacity(0.02)], startPoint: .topLeading, endPoint: .bottomTrailing), style: FillStyle(eoFill: true)))
                .shadow(color: .black.opacity(0.7), radius: 3, y: 2)
                .frame(width: W, height: H)
            Text("LUMEN").font(.custom("Inter", size: 13).weight(.semibold)).tracking(13 * 0.12).foregroundColor(SunP.muted)
                .offset(x: L.edge * u, y: L.edge * u - 13 * 0.136).accessibilityHidden(true)
            track(W: W, H: H)
            configuration.label
                .font(.custom("Inter", size: nfs).weight(.medium))
                .tracking(-0.03 * nfs)
                .foregroundColor(SunP.ink)
                .fixedSize()
                .background(GeometryReader { g in Color.clear.preference(key: NameWidth.self, value: g.size.width) })
                .onPreferenceChange(NameWidth.self) { nameW = Double($0) }
                .frame(width: W - 2 * L.edge * u, height: H - L.edge * u, alignment: .bottomLeading)
                .offset(x: L.edge * u)
                .onTapGesture { model.userToggle(to: !model.checked) }
            Text("Nº 017").font(.custom("Inter", size: 13).monospacedDigit()).foregroundColor(SunP.muted)
                .frame(width: W - L.edge * u, height: H - L.edge * u, alignment: .bottomTrailing)
                .accessibilityHidden(true)
        }
        .frame(width: W, height: H)
        // read as "Sunlight, switch, on"
        .accessibilityRepresentation { Toggle("Sunlight", isOn: configuration.$isOn) }
        .focusable()
        .onKeyPressCompat(model: model)
    }

    @ViewBuilder private func track(W: Double, H: Double) -> some View {
        let tw = L.tw * u, th = L.th * u, ptPerU = tw / (L.tw / L.sc)
        TimelineView(.animation) { tl in
            let f = model.advance(tl.date.timeIntervalSinceReferenceDate)
            ZStack(alignment: .topLeading) {
                RoundedRectangle(cornerRadius: (L.tr + 2) * u, style: .continuous)
                    .fill(LinearGradient(colors: [.white.opacity(0.10), .clear], startPoint: .topLeading, endPoint: .bottomTrailing))
                    .frame(width: tw + 4 * u, height: th + 4 * u)
                    .offset(x: -2 * u, y: -2 * u)
                wall(f: f, tw: tw, th: th, ptPerU: ptPerU)
                    .frame(width: tw, height: th)
                    .clipShape(RoundedRectangle(cornerRadius: L.tr * u, style: .continuous))
                dot(f: f)
            }
        }
        .frame(width: tw, height: th)
        .offset(x: L.tx * u, y: L.ty * u)
        .contentShape(RoundedRectangle(cornerRadius: L.tr * u))
        .gesture(DragGesture(minimumDistance: 0)
            .onChanged { g in
                let sx = Double(g.location.x) / u
                if grab == nil {
                    // press on the dial to carry the sun; elsewhere on the track it is a tap
                    let p = Sun.pOf(model.curX), dx = sx - (L.cx0 + p * (L.cx1 - L.cx0)), dy = Double(g.location.y) / u - (L.th - L.cy)
                    pressX = sx
                    grab = (dx * dx + dy * dy).squareRoot() <= L.R ? toLand(sx) - model.curX : .nan
                    moving = false
                }
                guard let gr = grab, !gr.isNaN, !model.reduced else { return }
                if !moving && abs(sx - pressX) >= SunP.tapU { moving = true; model.dragBegan() }
                if moving { model.dragTo(toLand(sx) - gr) }
            }
            .onEnded { _ in
                if moving { model.dragEnded() } else { model.userToggle(to: !model.checked) }
                grab = nil; moving = false
            })
        .onContinuousHover { phase in if case .active = phase { model.pointerSeen() } }
    }
    private func toLand(_ xu: Double) -> Double { SunP.cx0 + (xu - L.cx0) * SunP.travel / (L.cx1 - L.cx0) }

    @ViewBuilder private func wall(f: SunModel.Frame, tw: Double, th: Double, ptPerU: Double) -> some View {
        let b = sample(f.x, k: f.k, drift: f.drift)
        let A = f.fadeFrom.map { sample($0, k: 0, drift: f.drift) } ?? b
        if #available(iOS 17.0, *) {
            let scale = Double(UIScreen.main.scale)
            Rectangle().fill(Color(red: 0.04, green: 0.04, blue: 0.045))
                .colorEffect(ShaderLibrary.sunlight(
                    .float2(CGSize(width: tw, height: th)), .float(ptPerU), .float(scale), .float(u * scale),
                    .float4(A.tx, A.ty, A.dialX, A.g), .float4(b.tx, b.ty, b.dialX, b.g),
                    .float4(A.kw, A.kv, b.kw, b.kv), .float(f.fadeFrom != nil ? f.fadeMix : 0),
                    .float3(L.R / L.sc, L.cy / L.sc, L.tr / L.sc), .float(L.sc == 1 ? 2.0 : 2.0 / (u * L.sc)),
                    .floatArray(SunNoise.blue), .floatArray(motes(f: f, s: b, ptPerU: ptPerU, scale: scale))))
        } else {
            SunFallbackWall(s: b, L: L, u: u)
        }
    }

    struct Sample { let tx, ty, dialX, g, kw, kv, kd: Double }
    private func sample(_ x: Double, k: Double, drift: Double) -> Sample {
        let p = Sun.pOf(x), (tx0, ty) = Sun.tau(p), tx = tx0 + drift * Sun.driftTx
        return Sample(tx: tx, ty: ty, dialX: (L.cx0 + p * (L.cx1 - L.cx0)) / L.sc, g: Sun.gate(p),
                      kw: Sun.wallLift(tx, ty, k), kv: 1 + SunP.kVol * min(k, Sun.k0), kd: 1 + SunP.kDust * min(k, Sun.k0))
    }
    /// motes: x, y in device px from the top-left, σ in device px, brightness; only those inside the beam
    private func motes(f: SunModel.Frame, s: Sample, ptPerU: Double, scale: Double) -> [Float] {
        var out: [Float] = []
        guard s.g > 0 else { return [0, 0, 1, 0] }
        let H = L.th / L.sc, sig = SunP.dustSigma * (L.sc == 1 ? u : 1) * scale
        for i in 0..<L.motes {
            let m = SunNoise.motes[i], (x, y, z) = SunNoise.pos(m, f.dustT)
            let b = m.b * s.g * s.kd * winMask(x, y, z, s.tx, s.ty)
            if b < 0.002 { continue }
            out += [Float(x * ptPerU * scale), Float((H - y) * ptPerU * scale), Float(sig * m.r), Float(b)]
        }
        return out.isEmpty ? [0, 0, 1, 0] : out
    }

    /// the status dot: #3A3A3C → #FFB547 over p 0.35…0.65, with a solid radial glow under it (the only amber)
    @ViewBuilder private func dot(f: SunModel.Frame) -> some View {
        let mix = clampD((f.dotP - 0.35) / 0.3, 0, 1)
        let c = (0..<3).map { SunP.dotOff[$0] + (SunP.dotOn[$0] - SunP.dotOff[$0]) * mix }
        let amber = Color(red: 1, green: 181 / 255, blue: 71 / 255)
        ZStack {
            Circle().fill(RadialGradient(stops: [.init(color: amber.opacity(0.22), location: 0), .init(color: amber.opacity(0.08), location: 0.6),
                                                 .init(color: .clear, location: 1)], center: .center, startRadius: 0, endRadius: 18 * u))
                .frame(width: 36 * u, height: 36 * u).opacity(mix)
            Circle().fill(Color(red: c[0] / 255, green: c[1] / 255, blue: c[2] / 255)).frame(width: 8 * u, height: 8 * u)
        }
        .accessibilityHidden(true)
        // position relative to the track: the name's right end + 14 u, 11 u above its baseline
        .position(x: (L.edge - L.tx) * u + nameW + 14 * u, y: (L.bh - L.edge - 11 - L.ty) * u)
    }
}

/// a ring of width w inside a rounded rect, filled even-odd
private struct EdgeRing: Shape {
    let r: Double, w: Double
    func path(in rect: CGRect) -> Path {
        var p = Path(roundedRect: rect, cornerRadius: r, style: .continuous)
        p.addPath(Path(roundedRect: rect.insetBy(dx: w, dy: w), cornerRadius: max(0, r - w), style: .continuous))
        return p
    }
}

private struct NameWidth: PreferenceKey {
    static var defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = max(value, nextValue()) }
}

/// iOS 16: the six panes projected on the CPU (wall point = window point − λ·τ), blurred 4 pt, and the dial's capsule shadow
struct SunFallbackWall: View {
    let s: SunlightToggleStyle.Sample
    let L: SunP.Layout
    let u: Double
    var body: some View {
        Canvas { ctx, size in
            let k = size.width / (L.tw / L.sc), H = L.th / L.sc
            ctx.fill(Path(CGRect(origin: .zero, size: size)), with: .color(Color(red: 0.30, green: 0.31, blue: 0.33)))
            func wallPt(_ qx: Double, _ qy: Double) -> CGPoint {
                let y = qy * (1 - SunP.K * s.ty) - s.ty * SunP.ZB, lam = (SunP.ZB + SunP.K * y) / (1 - SunP.K * s.ty)
                return CGPoint(x: (qx - lam * s.tx) * k, y: (H - y) * k)
            }
            let c1 = SunP.bar1, c2 = SunP.bar2
            let yc = SunP.yc, hb = SunP.bar / 2
            let xs = [(SunP.wx0, c1 - hb), (c1 + hb, c2 - hb), (c2 + hb, SunP.wx1)], ys = [(SunP.wy0, yc - hb), (yc + hb, SunP.wy1)]
            var light = ctx
            light.addFilter(.blur(radius: 4))
            light.opacity = s.g * min(1, s.kw)
            for (x0, x1) in xs { for (y0, y1) in ys {
                var p = Path()
                p.move(to: wallPt(x0, y0)); p.addLine(to: wallPt(x1, y0)); p.addLine(to: wallPt(x1, y1)); p.addLine(to: wallPt(x0, y1)); p.closeSubpath()
                light.fill(p, with: .color(Color(red: 0.93, green: 0.87, blue: 0.78)))
            } }
            let R = L.R / L.sc, cy = H - L.cy / L.sc
            var sh = ctx
            sh.addFilter(.blur(radius: 1.4 * k))
            sh.opacity = 0.55 * s.g
            // the gnomon shadow: the dial's disc swept 14 u along τ, as a filled capsule
            let len = 14 * (s.tx * s.tx + s.ty * s.ty).squareRoot() * k, ang = atan2(-s.ty, s.tx)
            let cap = Path(roundedRect: CGRect(x: -R * k, y: -R * k, width: 2 * R * k + len, height: 2 * R * k), cornerRadius: R * k)
                .applying(CGAffineTransform(rotationAngle: ang).concatenating(CGAffineTransform(translationX: s.dialX * k, y: cy * k)))
            sh.fill(cap, with: .color(.black))
            ctx.fill(Path(ellipseIn: CGRect(x: (s.dialX - R) * k, y: (cy - R) * k, width: 2 * R * k, height: 2 * R * k)),
                     with: .color(Color(red: 0.36 + 0.5 * s.g, green: 0.36 + 0.45 * s.g, blue: 0.37 + 0.38 * s.g)))
            // the 1 u inner rim along the capsule edge: white at 3%, about 6 levels over a dark wall
            var ring = Path(roundedRect: CGRect(origin: .zero, size: size), cornerRadius: size.height / 2)
            ring.addPath(Path(roundedRect: CGRect(origin: .zero, size: size).insetBy(dx: u, dy: u), cornerRadius: size.height / 2 - u))
            ctx.fill(ring, with: .color(.white.opacity(SunP.rim)), style: FillStyle(eoFill: true))
        }
    }
}

private extension View {
    /// Space / Return toggle, ← off, → on (iOS 17+); older systems use the accessibility action
    @ViewBuilder func onKeyPressCompat(model: SunModel) -> some View {
        if #available(iOS 17.0, *) {
            self.onKeyPress(.space) { model.userToggle(to: !model.checked); return .handled }
                .onKeyPress(.return) { model.userToggle(to: !model.checked); return .handled }
                .onKeyPress(.leftArrow) { model.userToggle(to: false); return .handled }
                .onKeyPress(.rightArrow) { model.userToggle(to: true); return .handled }
        } else {
            self
        }
    }
}
