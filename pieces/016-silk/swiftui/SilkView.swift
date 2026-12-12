// Lumen 016 · Silk — SwiftUI (iOS 17+). A silk tab bar that turns over to the light.
// Source only: not compiled, not run on a device.
//
// The strip is drawn by SilkShader.metal (.colorEffect), a line-for-line port of the WebGL fragment shader in
// silk.js: a base ripple, the travelling fold, a small curl at each resting edge, drape folds with a soft core
// and a long glow on the bright face, a broad sheen on the dark face and a static blue-noise dither. Edge motion,
// the fixed 240 Hz step, the light, the guide and the sound follow silk.js number for number.

import SwiftUI
import AVFoundation
import GameController
import os

// MARK: - Parameters (synced with silk.js)

enum SilkP {
    static let tabs = ["Songs", "Albums", "Artists", "Radio"]
    struct Rect { let x, y, w, h, r: Double }
    struct Layout { let bw, bh, br, edge, g: Double; let recess, silk: Rect; let labelBase, labelSize, dotY, over, spRef: Double }
    static let land = Layout(bw: 720, bh: 432, br: 28, edge: 28, g: 1,
                             recess: Rect(x: 52, y: 128, w: 616, h: 120, r: 26), silk: Rect(x: 60, y: 136, w: 600, h: 104, r: 18),
                             labelBase: 284, labelSize: 15, dotY: 304, over: 3, spRef: 900)
    static let port = Layout(bw: 360, bh: 440, br: 24, edge: 24, g: 0.6,
                             recess: Rect(x: 12, y: 150, w: 336, h: 88, r: 22), silk: Rect(x: 20, y: 158, w: 320, h: 72, r: 14),
                             labelBase: 270, labelSize: 13, dotY: 288, over: 2, spRef: 540)
    // motion: cubic-bezier(0.55, 0, 0.25, 1) over 560 / 720 / 880 ms for 1 / 2 / 3 tabs, 3 u past the target and back
    static let ease = SilkBezier(0.55, 0, 0.25, 1), back = SilkBezier(0.45, 0, 0.55, 1)
    static let D1 = 0.56, Dn = 0.16, backS = 0.18, trail = 0.07, trailN = 0.03, trailExtra = 0.06, tauSp = 0.04, fastV = 20.0
    static let dt = 1.0 / 240, maxSteps = 48
    static let kf = 0.60
    static let wavePeriod = 7.5, waveCentre = 0.55, weavePitch = 3.0
    static let lightFollow = 0.22, lightK = 170.0, lightC = 22.0, demoAmp = 0.10, demoPeriod = 9.0
    static let entryPush = 0.240, demoHold = 1.2, demoEvery = 2.4
    static let keyDelay = 0.400, keyEvery = 0.160
    static let reducedFade = 0.160, nearFade = 0.12
    // sound
    static let rustleSeed: UInt32 = 0x016, rustleFc = 2600.0, rustleFcSpan = 1800.0, rustleQ = 0.9, rustleGain = 0.030
    static let settleFrom = 220.0, settleTo = 165.0, settleTau = 0.04, settleAttack = 0.002, settleEnd = 0.14, settlePeak = 0.08
    static let settleNoiseHz = 3200.0, settleNoiseQ = 1.2, settleNoiseTau = 0.006, settleNoiseGain = 0.35, settleGap = 0.12, settleTrim = 0.78
    static let limit = 1.2, out = 1.0, offRamp = 0.02
    // colours
    static let page = Color(red: 11 / 255, green: 11 / 255, blue: 12 / 255)
    static let body = Color(red: 21 / 255, green: 21 / 255, blue: 23 / 255)
    static let recessFill = Color(red: 10 / 255, green: 10 / 255, blue: 11 / 255)
    static let ink = Color(red: 232 / 255, green: 230 / 255, blue: 225 / 255)
    static let muted = Color(red: 138 / 255, green: 138 / 255, blue: 138 / 255)
    static let amber = Color(red: 1, green: 181 / 255, blue: 71 / 255)   // #FFB547
    static let cRest: [Double] = [138, 138, 138], cNear: [Double] = [180, 178, 173], cOn: [Double] = [232, 230, 225]
    // Inter: ascender 0.96875 em above the baseline, cap height 0.727 em
    static let ascent = 0.96875, capH = 0.727
}

// MARK: - Math

@inline(__always) fileprivate func clampD(_ v: Double, _ a: Double, _ b: Double) -> Double { min(b, max(a, v)) }
@inline(__always) fileprivate func signD(_ v: Double) -> Double { v > 0 ? 1 : (v < 0 ? -1 : 0) }

/// cubic-bezier timing, solved by bisection like silk.js
struct SilkBezier {
    let x1, y1, x2, y2: Double
    init(_ x1: Double, _ y1: Double, _ x2: Double, _ y2: Double) { self.x1 = x1; self.y1 = y1; self.x2 = x2; self.y2 = y2 }
    func callAsFunction(_ x: Double) -> Double {
        if x <= 0 { return 0 }
        if x >= 1 { return 1 }
        var lo = 0.0, hi = 1.0, t = x
        for _ in 0..<40 {
            t = (lo + hi) / 2
            let bx = 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t
            if bx < x { lo = t } else { hi = t }
        }
        t = (lo + hi) / 2
        return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t
    }
}

/// One edge move. Lead edges go past the target by `over` and come back; trailing edges start late and take longer.
/// x(τ) = p + (to − p)·E(τ) + v·D·τ(1−τ)² keeps the speed continuous when a move interrupts another.
struct SilkMove {
    var t0, p, v, target, sigma, D, delay, over: Double
    var lead: Bool
    init(t0: Double, p: Double, v: Double, target: Double, sigma: Double, n: Int, lead: Bool, over: Double, fast: Bool) {
        let dur = SilkP.D1 + SilkP.Dn * Double(n - 1)
        self.t0 = t0; self.p = p; self.v = v; self.target = target; self.sigma = sigma; self.lead = lead
        D = lead ? dur : dur + SilkP.trailExtra
        delay = lead || fast ? 0 : SilkP.trail + SilkP.trailN * Double(n - 1)
        self.over = lead ? over * sigma : 0
    }
    func pos(_ t: Double) -> Double {
        let r = t - t0 - delay
        if r <= 0 { return p }
        if r < D { let s = r / D; return p + (target + over - p) * SilkP.ease(s) + v * D * s * (1 - s) * (1 - s) }
        if over != 0 && r < D + SilkP.backS { return target + over * (1 - SilkP.back((r - D) / SilkP.backS)) }
        return target
    }
    var end: Double { t0 + delay + D + (over != 0 ? SilkP.backS : 0) }
}

fileprivate func coverage(_ eL: Double, _ eR: Double, _ seg: Double) -> [Double] {
    (0..<4).map { k in clampD((min(eR, seg * Double(k) + seg) - max(eL, seg * Double(k))) / seg, 0, 1) }
}
fileprivate func panOf(_ e: Double, _ w: Double) -> Double { clampD(0.5 * (e - w / 2) / (w / 2), -1, 1) }
fileprivate func sigmaOf(_ a: Double, _ moveSign: Double, _ side: Double) -> Double { a > 0.02 && moveSign != 0 ? moveSign : side }

// MARK: - Synthesis (same voices as silk.js)

enum SilkSynth {
    /// xorshift32 noise in −1…1, the same sequence as silk.js
    static func noise(_ n: Int, seed: UInt32) -> [Float] {
        var x = seed == 0 ? 1 : seed
        var out = [Float](repeating: 0, count: n)
        for i in 0..<n { x ^= x << 13; x ^= x >> 17; x ^= x << 5; out[i] = Float(Double(x) / 4294967296 * 2 - 1) }
        return out
    }
    /// RBJ band-pass with 0 dB peak, as the Web Audio BiquadFilterNode
    struct Biquad {
        var b0 = 0.0, b2 = 0.0, a1 = 0.0, a2 = 0.0, x1 = 0.0, x2 = 0.0, y1 = 0.0, y2 = 0.0
        mutating func bandpass(_ f: Double, q: Double, sr: Double) {
            let w = 2 * Double.pi * f / sr, al = sin(w) / (2 * q), a0 = 1 + al
            b0 = al / a0; b2 = -al / a0; a1 = -2 * cos(w) / a0; a2 = (1 - al) / a0
        }
        mutating func run(_ x: Double) -> Double {
            let y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2
            x2 = x1; x1 = x; y2 = y1; y1 = y
            return y
        }
    }
    /// the settle note: a short low sine that falls a fourth, with a tiny band of noise on its front (trim included)
    static func settle(sr: Double) -> [Float] {
        let n = Int((SilkP.settleEnd + 0.01) * sr)
        var out = [Float](repeating: 0, count: n)
        let nz = noise(Int(0.05 * sr), seed: 0x16ab)
        var bp = Biquad(); bp.bandpass(SilkP.settleNoiseHz, q: SilkP.settleNoiseQ, sr: sr)
        let P = SilkP.settlePeak, at = SilkP.settleAttack, tau = SilkP.settleTau, end = SilkP.settleEnd
        let tail = P * exp(-(end - 0.02 - at) / tau)
        var ph = 0.0
        for i in 0..<n {
            let t = Double(i) / sr
            let f = SilkP.settleTo + (SilkP.settleFrom - SilkP.settleTo) * exp(-t / tau)
            ph += 2 * Double.pi * f / sr
            var g: Double
            if t < at { g = P * t / at } else if t < end - 0.02 { g = P * exp(-(t - at) / tau) } else if t < end { g = tail * (end - t) / 0.02 } else { g = 0 }
            var y = sin(ph) * g
            if i < nz.count {
                let ng = t < at ? P * SilkP.settleNoiseGain * t / at : P * SilkP.settleNoiseGain * exp(-(t - at) / SilkP.settleNoiseTau)
                y += bp.run(Double(nz[i])) * ng
            }
            out[i] = Float(y * SilkP.settleTrim)
        }
        return out
    }
}

// MARK: - Audio: one source node mixes the rustle and the settle notes through the soft limiter

final class SilkAudio {
    private let engine = AVAudioEngine()
    private var source: AVAudioSourceNode!
    let sr: Double
    private let settleBuf: [Float]
    private struct Play { var start: Int64; var gl: Float; var gr: Float }
    private var plays: [Play] = []
    private var lock = os_unfair_lock()
    private var frames: Int64 = 0
    // rustle: looped noise through a band-pass that opens with the lead fold's speed (τ 12 ms on all three controls)
    private let rustleNoise: [Float]
    private var rPos = 0, rustleOn = true
    private var fc = SilkP.rustleFc, fcT = SilkP.rustleFc, rg = 0.0, rgT = 0.0, rp = 0.0, rpT = 0.0
    private var bp = SilkSynth.Biquad()
    private var master: Float = 1, masterT: Float = 1
    private var started = false
    private let norm = Float(tanh(SilkP.limit))

    init() {
        let s = AVAudioSession.sharedInstance().sampleRate
        sr = s > 0 ? s : 48000
        settleBuf = SilkSynth.settle(sr: sr)
        rustleNoise = SilkSynth.noise(Int(2 * sr), seed: SilkP.rustleSeed)
        bp.bandpass(SilkP.rustleFc, q: SilkP.rustleQ, sr: sr)
        let format = AVAudioFormat(standardFormatWithSampleRate: sr, channels: 2)!
        source = AVAudioSourceNode(format: format) { [unowned self] _, _, count, abl in
            self.render(Int(count), UnsafeMutableAudioBufferListPointer(abl))
            return noErr
        }
        engine.attach(source)
        engine.connect(source, to: engine.mainMixerNode, format: format)
    }

    private func render(_ n: Int, _ abl: UnsafeMutableAudioBufferListPointer) {
        os_unfair_lock_lock(&lock)
        let base = frames, ps = plays, on = rustleOn, fct = fcT, rgt = rgT, rpt = rpT, mt = masterT
        os_unfair_lock_unlock(&lock)
        let a = 1 - exp(-1 / (sr * 0.012)), mStep = Float(1 / (SilkP.offRamp * sr))
        let L = abl.count > 0 ? abl[0].mData?.assumingMemoryBound(to: Float.self) : nil
        let R = abl.count > 1 ? abl[1].mData?.assumingMemoryBound(to: Float.self) : L
        for i in 0..<n {
            let gf = base + Int64(i)
            var l: Float = 0, r: Float = 0
            if on {
                fc += (fct - fc) * a; rg += (rgt - rg) * a; rp += (rpt - rp) * a
                if i % 32 == 0 { bp.bandpass(fc, q: SilkP.rustleQ, sr: sr) }
                let y = bp.run(Double(rustleNoise[rPos])) * rg
                rPos += 1; if rPos >= rustleNoise.count { rPos = 0 }
                let x = (rp + 1) / 2 * Double.pi / 2   // equal-power pan, as StereoPannerNode
                l += Float(y * cos(x)); r += Float(y * sin(x))
            }
            for p in ps { let k = Int(gf - p.start); if k >= 0 && k < settleBuf.count { l += settleBuf[k] * p.gl; r += settleBuf[k] * p.gr } }
            l = tanh(Float(SilkP.limit) * l) / norm * Float(SilkP.out)
            r = tanh(Float(SilkP.limit) * r) / norm * Float(SilkP.out)
            if master < mt { master = min(mt, master + mStep) } else if master > mt { master = max(mt, master - mStep) }
            L?[i] = l * master; R?[i] = r * master
        }
        os_unfair_lock_lock(&lock)
        frames = base + Int64(n)
        let done = frames, len = settleBuf.count
        plays.removeAll { p in Int(done - p.start) > len }
        os_unfair_lock_unlock(&lock)
    }

    func start(rustle: Bool, soundOn: Bool) {
        guard !started else { return }
        os_unfair_lock_lock(&lock); rustleOn = rustle; masterT = soundOn ? 1 : 0; master = masterT; os_unfair_lock_unlock(&lock)
        try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
        try? AVAudioSession.sharedInstance().setActive(true)
        engine.prepare()
        started = (try? engine.start()) != nil
    }
    var isRunning: Bool { started }
    func stop() { engine.stop(); started = false }
    func setSound(_ on: Bool) { os_unfair_lock_lock(&lock); masterT = on ? 1 : 0; os_unfair_lock_unlock(&lock) }
    /// lead fold amount 0…1 and its edge position as a pan −1…1
    func setRustle(_ a: Double, pan: Double) {
        os_unfair_lock_lock(&lock)
        rgT = SilkP.rustleGain * a * a; fcT = SilkP.rustleFc + SilkP.rustleFcSpan * a; rpT = pan
        os_unfair_lock_unlock(&lock)
    }
    func settle(pan: Double, delay: Double = 0.003) {
        let x = (clampD(pan, -1, 1) + 1) / 2 * Double.pi / 2
        os_unfair_lock_lock(&lock)
        plays.append(Play(start: frames + Int64(delay * sr), gl: Float(cos(x)), gr: Float(sin(x))))
        os_unfair_lock_unlock(&lock)
    }
}

// MARK: - Model: edges, light, guide, sound

final class SilkModel: ObservableObject {
    struct Frame {
        var eL = 0.0, eR = 150.0, aL = 0.0, aR = 0.0, sL = -1.0, sR = 1.0, phi1 = 0.0, phi2 = 0.0, lx = 0.0
        var mix = 1.0, oL = 0.0, oR = 150.0, dotC = 75.0
        var labels: [Color] = Array(repeating: SilkP.muted, count: 4)
        var sel = 0, shown = false
    }
    var sel = 0   // read each frame; the TimelineView redraws
    @Published var soundOn = true
    var reduced = false
    var hasMouse = false
    var haptic: () -> Void = {}
    private(set) var layout = SilkP.land
    private var seg = 150.0
    private var Ed: [SilkMove] = []
    private var t = 0.0, acc = 0.0, sp = [0.0, 0.0], lx = 0.0, lxv = 0.0, phiT = 0.0
    var lxTarget = 0.0
    private var leadI = 1, sigma = 0.0, quiet = false, settleDone = true
    private var entryAt: Double? = nil, demoPlan = false
    private struct Demo { var t0, next: Double; var dir: Int; var guide: Bool; var staged = false }
    private var demo: Demo? = nil
    private var rm: (t0: Double, oL: Double, oR: Double)? = nil
    private var near = [0.0, 0.0, 0.0, 0.0]
    var nearK = -1
    private var shown = false
    private var last: CFTimeInterval = 0
    private var booted = false
    private var audio: SilkAudio? = nil
    private var lastSettle = -1e9
    private var keyTimer: Timer? = nil

    func boot(now: CFTimeInterval, reduced r: Bool, layout L: SilkP.Layout) {
        guard !booted else { return }
        booted = true; reduced = r; layout = L; seg = L.silk.w / 4
        let start = reduced ? 1 : 0
        sel = start
        Ed = [SilkMove(t0: 0, p: seg * Double(start), v: 0, target: seg * Double(start), sigma: -1, n: 1, lead: false, over: 0, fast: true),
              SilkMove(t0: 0, p: seg * Double(start) + seg, v: 0, target: seg * Double(start) + seg, sigma: 1, n: 1, lead: false, over: 0, fast: true)]
        leadI = 1; sigma = 0
        if !reduced { entryAt = SilkP.entryPush; demoPlan = !hasMouse }
        last = now
    }
    /// layout changes (rotation, split view): edges keep their tab, scaled to the new segment
    func setLayout(_ L: SilkP.Layout) {
        guard L.silk.w != layout.silk.w else { return }
        let k = (L.silk.w / 4) / seg
        layout = L; seg = L.silk.w / 4
        for i in Ed.indices { Ed[i].p *= k; Ed[i].target *= k; Ed[i].v *= k; Ed[i].over = Ed[i].over != 0 ? signD(Ed[i].over) * L.over : 0 }
    }
    func teardown() { keyTimer?.invalidate(); keyTimer = nil; audio?.stop(); audio = nil; booted = false }

    private func edgeAt(_ i: Int, _ t: Double) -> Double { Ed[i].pos(t) }
    private func edgeVel(_ i: Int, _ t: Double) -> Double { let h = 1.0 / 960; return (Ed[i].pos(t + h) - Ed[i].pos(t - h)) / (2 * h) }

    func ensureAudio() {
        if audio == nil { audio = SilkAudio() }
        audio?.start(rustle: !reduced, soundOn: soundOn)
    }
    func setSound(_ on: Bool) { ensureAudio(); soundOn = on; audio?.setSound(on) }
    private func settleSound(_ e: Double) {
        let now = CACurrentMediaTime()
        if now - lastSettle < SilkP.settleGap { return }
        lastSettle = now
        if let a = audio, a.isRunning { a.settle(pan: panOf(e, layout.silk.w)) }
        haptic()
    }

    func stopAuto() { demo = nil; entryAt = nil }
    func select(_ k0: Int, src: String) {
        let k = max(0, min(3, k0))
        if k == sel || Ed.isEmpty { return }
        let sg = signD(Double(k - sel)), n = abs(k - sel)
        sel = k
        if reduced {
            rm = (t, Ed[0].target, Ed[1].target)
            Ed = [SilkMove(t0: t, p: seg * Double(k), v: 0, target: seg * Double(k), sigma: -1, n: 1, lead: false, over: 0, fast: true),
                  SilkMove(t0: t, p: seg * Double(k) + seg, v: 0, target: seg * Double(k) + seg, sigma: 1, n: 1, lead: false, over: 0, fast: true)]
            if src != "demo" && src != "entry" { settleSound(seg * Double(k) + seg / 2) }
            return
        }
        var nx: [SilkMove] = []
        for i in 0..<2 {
            let p = edgeAt(i, t), v = edgeVel(i, t), lead = (i == 1) == (sg > 0)
            nx.append(SilkMove(t0: t, p: p, v: v, target: seg * Double(k) + seg * Double(i), sigma: sg, n: n, lead: lead, over: layout.over, fast: abs(v) > SilkP.fastV))
        }
        Ed = nx; leadI = sg > 0 ? 1 : 0; sigma = sg; quiet = src == "demo" || src == "entry"; settleDone = false
    }
    func tap(_ k: Int) { ensureAudio(); stopAuto(); select(k, src: "click") }
    // keys: ← → move one tab, held keys repeat every 160 ms after 400 ms; Home and End
    func keyDown(_ d: Int) {
        ensureAudio(); stopAuto(); keyUp()
        select(sel + d, src: "key")
        keyTimer = Timer.scheduledTimer(withTimeInterval: SilkP.keyDelay, repeats: false) { [weak self] _ in
            guard let self else { return }
            self.keyTimer = Timer.scheduledTimer(withTimeInterval: SilkP.keyEvery, repeats: true) { [weak self] _ in self?.select((self?.sel ?? 0) + d, src: "key") }
        }
    }
    func keyUp() { keyTimer?.invalidate(); keyTimer = nil }
    func jump(_ k: Int) { ensureAudio(); stopAuto(); select(k, src: "key") }

    private func step(_ dt: Double) {
        t += dt
        let a = dt / (SilkP.tauSp + dt)
        for i in 0..<2 { sp[i] += a * (abs(edgeVel(i, t)) - sp[i]) }
        if !reduced { phiT += dt }
        if reduced { lx = 0 }
        else if let d = demo { lx = SilkP.demoAmp * sin(2 * Double.pi * (t - d.t0) / SilkP.demoPeriod) }
        else { lxv += (SilkP.lightK * (lxTarget - lx) - SilkP.lightC * lxv) * dt; lx += lxv * dt }
        for k in 0..<4 { near[k] = clampD(near[k] + (nearK == k ? 1 : -1) * dt / SilkP.nearFade, 0, 1) }
    }

    func frame(now: CFTimeInterval) -> Frame {
        var f = Frame()
        guard booted, !Ed.isEmpty else { return f }
        let el = min(0.1, now - last); last = now
        acc += el
        var n = 0
        while acc >= SilkP.dt && n < SilkP.maxSteps { step(SilkP.dt); acc -= SilkP.dt; n += 1 }
        if n == SilkP.maxSteps { acc = 0 }
        // entrance push, then the guide when there is no mouse or trackpad
        if let at = entryAt, t >= at {
            entryAt = nil; select(1, src: "entry")
            if demoPlan { demo = Demo(t0: t, next: max(Ed[0].end, Ed[1].end) + 0.02, dir: 1, guide: true) }
        }
        if var d = demo, t >= d.next {
            if d.guide && sel == 1 && !d.staged { d.staged = true; select(3, src: "demo"); d.next = max(Ed[0].end, Ed[1].end) + SilkP.demoHold; d.dir = -1 }
            else { if sel + d.dir < 0 || sel + d.dir > 3 { d.dir *= -1 }; select(sel + d.dir, src: "demo"); d.next = t + SilkP.demoEvery }
            demo = d
        }
        shown = true
        let eL = edgeAt(0, t), eR = edgeAt(1, t)
        let aL = reduced ? 0 : clampD(sp[0] / layout.spRef, 0, 1), aR = reduced ? 0 : clampD(sp[1] / layout.spRef, 0, 1)
        f.eL = eL; f.eR = eR; f.aL = aL; f.aR = aR
        f.sL = sigmaOf(aL, sigma, -1); f.sR = sigmaOf(aR, sigma, 1)
        f.phi1 = 2 * Double.pi * phiT / SilkP.wavePeriod + SilkP.waveCentre * ((eL + eR) / 2 - 1.5 * seg) / seg
        f.phi2 = -2 * Double.pi * phiT / SilkP.wavePeriod
        f.lx = lx
        f.oL = eL; f.oR = eR; f.dotC = (eL + eR) / 2
        var cv = coverage(eL, eR, seg)
        if let r = rm {
            let m = clampD((t - r.t0) / SilkP.reducedFade, 0, 1)
            f.mix = m; f.oL = r.oL; f.oR = r.oR
            f.dotC = (r.oL + r.oR) / 2 + ((eL + eR) / 2 - (r.oL + r.oR) / 2) * m
            let o = coverage(r.oL, r.oR, seg); cv = cv.indices.map { o[$0] + (cv[$0] - o[$0]) * m }
            if m >= 1 { rm = nil }
        }
        f.labels = (0..<4).map { k in
            let c = cv[k], nk = near[k] * (1 - c)
            let rgb = (0..<3).map { i -> Double in let a = SilkP.cRest[i] + (SilkP.cNear[i] - SilkP.cRest[i]) * nk; return a + (SilkP.cOn[i] - a) * c }
            return Color(red: rgb[0].rounded() / 255, green: rgb[1].rounded() / 255, blue: rgb[2].rounded() / 255)
        }
        f.sel = sel; f.shown = shown
        // settle note (and a soft haptic) when the lead edge reaches the top of its overshoot
        if !reduced && !settleDone && t >= Ed[leadI].t0 + Ed[leadI].D {
            settleDone = true
            if !quiet { settleSound(edgeAt(leadI, t)) }
        }
        if let a = audio, a.isRunning, !reduced {
            let al = quiet ? 0 : (leadI == 1 ? aR : aL)
            a.setRustle(al, pan: panOf(leadI == 1 ? eR : eL, layout.silk.w))
        }
        return f
    }
}

// MARK: - Blue noise and grain

enum SilkTextures {
    /// 64×64 blue noise by void and cluster (toroidal Gaussian energy, σ 1.5), seeded like silk.js; ranks as 0…1
    static let blueNoise: [Float] = {
        let n = 64, N = n * n
        var ker = [Float](repeating: 0, count: N)
        for y in 0..<n { for x in 0..<n { let dx = min(x, n - x), dy = min(y, n - y); ker[y * n + x] = Float(exp(-Double(dx * dx + dy * dy) / 4.5)) } }
        var on = [UInt8](repeating: 0, count: N), E = [Float](repeating: 0, count: N), rank = [Int](repeating: 0, count: N)
        func put(_ p: Int, _ sg: Float) {
            let px = p % n, py = p / n; on[p] = sg > 0 ? 1 : 0
            for y in 0..<n { let ry = ((y - py + n) % n) * n, row = y * n; for x in 0..<n { E[row + x] += sg * ker[ry + (x - px + n) % n] } }
        }
        func pick(_ want: UInt8, _ best: Bool) -> Int {
            var b = -1, bv: Float = best ? -.infinity : .infinity
            for p in 0..<N where on[p] == want { if best ? E[p] > bv : E[p] < bv { bv = E[p]; b = p } }
            return b
        }
        var seed: UInt32 = 0x016b1e
        // the web version computes seed·1103515245 in doubles (so the low bits round) before ToUint32; do the same
        func rnd() -> Double { let d = Double(seed) * 1103515245 + 12345; seed = UInt32(d.truncatingRemainder(dividingBy: 4294967296)); return Double(seed) / 4294967296 }
        var ones = 0
        while ones < N / 10 { let p = Int(rnd() * Double(N)); if on[p] == 0 { put(p, 1); ones += 1 } }
        while true { let c = pick(1, true); put(c, -1); let v = pick(0, false); if v == c { put(c, 1); break }; put(v, 1) }
        let start = on, E0 = E
        var r = ones - 1
        while r >= 0 { let c = pick(1, true); put(c, -1); rank[c] = r; r -= 1 }
        on = start; E = E0
        for r in ones..<N { let v = pick(0, false); put(v, 1); rank[v] = r }
        return rank.map { Float($0 * 256 / N) / 255 }
    }()

    /// 128 px monochrome noise tile, same seed as the web grain
    static func grainTile() -> Image {
        let n = 128
        var s: UInt32 = 0x9e37
        var px = [UInt8](repeating: 0, count: n * n * 4)
        for i in 0..<(n * n) {
            s ^= s << 13; s ^= s >> 17; s ^= s << 5
            let v: UInt8 = s > UInt32.max / 2 ? 255 : 0
            px[i * 4] = v; px[i * 4 + 1] = v; px[i * 4 + 2] = v; px[i * 4 + 3] = 255
        }
        let cs = CGColorSpaceCreateDeviceRGB()
        let ctx = CGContext(data: &px, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n * 4, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        return Image(decorative: ctx.makeImage()!, scale: 1)
    }
}

// MARK: - View

public struct SilkView: View {
    @StateObject private var model = SilkModel()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.displayScale) private var displayScale
    @FocusState private var focused: Bool
    @State private var hasMouse = GCMouse.current != nil
    @State private var grain: Image?
    @State private var shown = false

    public init() {}

    public var body: some View {
        GeometryReader { geo in
            let portrait = geo.size.width < 600 && geo.size.height > geo.size.width
            let L = portrait ? SilkP.port : SilkP.land
            let u = portrait ? min(min(720, geo.size.width * 0.92) / L.bw, geo.size.height * 0.80 / L.bh)
                             : min(min(720, geo.size.width * 0.92) / L.bw, geo.size.height * 0.86 / L.bh)
            ZStack {
                SilkP.page.ignoresSafeArea()
                grain.map { g in Rectangle().fill(ImagePaint(image: g, scale: 1 / displayScale)).opacity(0.03).ignoresSafeArea().allowsHitTesting(false) }
                TimelineView(.animation) { _ in
                    let f = model.frame(now: CACurrentMediaTime())
                    VStack(spacing: 24) {
                        device(L: L, u: u, f: f)
                        Text(hasMouse ? "Click a tab or use ← →" : "Tap a tab")
                            .font(.custom("Inter", size: 13)).foregroundStyle(SilkP.muted)
                            .opacity(shown ? 1 : 0)
                            .animation(reduceMotion ? nil : .easeOut(duration: 0.3).delay(0.12), value: shown)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                VStack {
                    HStack {
                        Spacer()
                        Button { model.setSound(!model.soundOn) } label: {
                            (Text("Sound ").foregroundStyle(SilkP.muted) + Text(model.soundOn ? "On" : "Off").foregroundStyle(SilkP.ink))
                                .font(.custom("Inter", size: 13))
                        }
                        .accessibilityAddTraits(model.soundOn ? .isSelected : [])
                    }
                    Spacer()
                }
                .padding(.top, 20).padding(.trailing, 24)
            }
            .onAppear {
                if grain == nil { grain = SilkTextures.grainTile() }
                _ = SilkTextures.blueNoise
                model.hasMouse = hasMouse
                model.haptic = { UIImpactFeedbackGenerator(style: .soft).impactOccurred(intensity: 0.6) }
                model.boot(now: CACurrentMediaTime(), reduced: reduceMotion, layout: L)
                shown = true
            }
            .onChange(of: portrait) { _, p in model.setLayout(p ? SilkP.port : SilkP.land) }
            .onChange(of: reduceMotion) { _, r in model.reduced = r }
            .onReceive(NotificationCenter.default.publisher(for: .GCMouseDidConnect)) { _ in hasMouse = true; model.hasMouse = true }
            .onDisappear { model.teardown() }
        }
    }

    @ViewBuilder private func device(L: SilkP.Layout, u: Double, f: SilkModel.Frame) -> some View {
        let W = L.bw * u, H = L.bh * u
        ZStack(alignment: .topLeading) {
            // contact shadow
            Ellipse()
                .fill(RadialGradient(colors: [Color.black.opacity(0.75), .clear], center: .center, startRadius: 0, endRadius: W * 0.39))
                .frame(width: W * 0.78, height: 22 * u)
                .blur(radius: 14)
                .offset(x: W * 0.11, y: H - 11 * u + 6 * u)
            bodyFace(L: L, u: u, f: f)
        }
        .frame(width: W, height: H + 20 * u, alignment: .topLeading)
        .opacity(shown ? 1 : 0)
        .animation(reduceMotion ? nil : .linear(duration: 0.16), value: shown)
    }

    /// CSS-style angle (0° up, clockwise) to unit points across the box
    private func line(_ deg: Double) -> (UnitPoint, UnitPoint) {
        let a = deg * .pi / 180, dx = sin(a) / 2, dy = -cos(a) / 2
        return (UnitPoint(x: 0.5 - dx, y: 0.5 - dy), UnitPoint(x: 0.5 + dx, y: 0.5 + dy))
    }

    /// a ring between two rounded rectangles, filled even-odd (used for the body edge and the focus ring)
    private func ring(_ w: Double, _ h: Double, r: Double, width lw: Double) -> Path {
        var p = Path(roundedRect: CGRect(x: 0, y: 0, width: w, height: h), cornerRadius: r, style: .continuous)
        p.addPath(Path(roundedRect: CGRect(x: lw, y: lw, width: w - 2 * lw, height: h - 2 * lw), cornerRadius: max(0, r - lw), style: .continuous))
        return p
    }

    @ViewBuilder private func bodyFace(L: SilkP.Layout, u: Double, f: SilkModel.Frame) -> some View {
        let W = L.bw * u, H = L.bh * u, S = L.silk, R = L.recess, seg = S.w / 4
        let shape = RoundedRectangle(cornerRadius: L.br * u, style: .continuous)
        let l115 = line(115), l135 = line(135), l160 = line(160)
        let e = L.edge * u
        let textAnim: Animation? = reduceMotion ? nil : .easeOut(duration: 0.3).delay(0.12)
        let pitch = (L.g == 1 ? SilkP.weavePitch * u : SilkP.weavePitch) * displayScale
        ZStack(alignment: .topLeading) {
            // matte body: base, narrow light band, top-left oblique light, bottom-right vignette, grain
            shape.fill(SilkP.body)
            shape.fill(LinearGradient(stops: [.init(color: .clear, location: 0.20), .init(color: .white.opacity(0.035), location: 0.34), .init(color: .clear, location: 0.48)], startPoint: l115.0, endPoint: l115.1))
            shape.fill(LinearGradient(stops: [.init(color: .white.opacity(0.055), location: 0), .init(color: .clear, location: 0.42)], startPoint: l135.0, endPoint: l135.1))
            shape.fill(RadialGradient(stops: [.init(color: .black.opacity(0.25), location: 0), .init(color: .clear, location: 0.6)], center: .bottomTrailing, startRadius: 0, endRadius: max(W, H) * 1.2))
            if let grain { shape.fill(ImagePaint(image: grain, scale: 1 / displayScale)).opacity(0.03) }

            Text("LUMEN")
                .font(.custom("Inter", size: 13).weight(.semibold)).tracking(13 * 0.12).foregroundStyle(SilkP.muted)
                .fixedSize()
                .offset(x: e, y: e + SilkP.capH * 13 - SilkP.ascent * 13)   // cap tops on the inner edge
                .opacity(shown ? 1 : 0).offset(y: shown || reduceMotion ? 0 : 4).animation(textAnim, value: shown)

            // recess with its bevel, the silk, and the lip shadow
            RoundedRectangle(cornerRadius: (R.r + 2) * u)
                .fill(LinearGradient(stops: [.init(color: .white.opacity(0.10), location: 0), .init(color: .clear, location: 0.6)], startPoint: l160.0, endPoint: l160.1))
                .frame(width: (R.w + 4) * u, height: (R.h + 4) * u)
                .offset(x: (R.x - 2) * u, y: (R.y - 2) * u)
                .allowsHitTesting(false)
            ZStack(alignment: .topLeading) {
                SilkP.recessFill
                Rectangle().fill(.white)
                    .colorEffect(ShaderLibrary.silk(
                        .float2(Float(S.w), Float(S.h)),
                        .float4(Float(f.eL), Float(f.eR), Float(f.oL), Float(f.oR)),
                        .float4(Float(f.aL), Float(f.aR), Float(f.sL), Float(f.sR)),
                        .float4(Float(f.mix), Float(f.lx), Float(SilkP.kf), Float(S.r)),
                        .float4(Float(u), Float(displayScale), Float(pitch), Float(L.g)),
                        .float2(Float(f.phi1), Float(f.phi2)),
                        .floatArray(SilkTextures.blueNoise)))
                    .frame(width: S.w * u, height: S.h * u)
                    .offset(x: (S.x - R.x) * u, y: (S.y - R.y) * u)
                LinearGradient(colors: [.black.opacity(0.55), .clear], startPoint: .top, endPoint: .bottom).frame(height: 10 * u)
                VStack(spacing: 0) { Spacer(minLength: 0); Color.white.opacity(0.06).frame(height: 1) }
            }
            .frame(width: R.w * u, height: R.h * u)
            .clipShape(RoundedRectangle(cornerRadius: R.r * u))
            .offset(x: R.x * u, y: R.y * u)
            .allowsHitTesting(false)

            // amber dot: glow under the pip, both at the middle of the bright face
            let dx = (S.x + f.dotC) * u, dy = L.dotY * u, gr = 36 * u, d = 6 * u
            Circle()
                .fill(RadialGradient(stops: [.init(color: SilkP.amber.opacity(0.22), location: 0), .init(color: SilkP.amber.opacity(0.08), location: 0.6), .init(color: SilkP.amber.opacity(0), location: 1)], center: .center, startRadius: 0, endRadius: gr / 2))
                .frame(width: gr, height: gr)
                .offset(x: dx - gr / 2, y: dy - gr / 2)
                .allowsHitTesting(false)
            Circle().fill(SilkP.amber)
                .frame(width: d, height: d)
                .offset(x: dx - d / 2, y: dy - d / 2)
                .allowsHitTesting(false)

            // tab labels, coloured by how much of each segment shows the bright face
            ForEach(0..<4, id: \.self) { k in
                Text(SilkP.tabs[k])
                    .font(.custom("Inter", size: L.labelSize).weight(.medium)).tracking(-0.01 * L.labelSize)
                    .foregroundStyle(f.labels[k])
                    .fixedSize()
                    .frame(width: seg * u, alignment: .center)
                    .offset(x: (S.x + seg * Double(k)) * u, y: L.labelBase * u - SilkP.ascent * L.labelSize)
                    .opacity(shown ? 1 : 0).offset(y: shown || reduceMotion ? 0 : 4).animation(textAnim, value: shown)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }

            // the tabs: segment plus label
            ForEach(0..<4, id: \.self) { k in
                Button { model.tap(k) } label: { Color.clear.contentShape(Rectangle()) }
                    .buttonStyle(.plain)
                    .frame(width: seg * u, height: (L.dotY + 8 - S.y) * u)
                    .offset(x: (S.x + seg * Double(k)) * u, y: S.y * u)
                    .onContinuousHover { phase in
                        switch phase {
                        case .active: model.nearK = k
                        case .ended: if model.nearK == k { model.nearK = -1 }
                        }
                    }
                    .accessibilityLabel(SilkP.tabs[k])
                    .accessibilityAddTraits(f.sel == k ? [.isButton, .isSelected] : .isButton)
            }

            // keyboard focus ring round the selected segment, 3 pt outside
            ring(seg * u + 6, S.h * u + 6, r: S.r * u + 3, width: 2)
                .fill(SilkP.ink.opacity(0.6), style: FillStyle(eoFill: true))
                .frame(width: seg * u + 6, height: S.h * u + 6)
                .offset(x: (S.x + seg * Double(f.sel)) * u - 3, y: S.y * u - 3)
                .opacity(focused ? 1 : 0)
                .allowsHitTesting(false)

            let nfs = min(32, max(22, 32 * u))
            Text("Silk")
                .font(.custom("Inter", size: nfs).weight(.medium)).tracking(-0.03 * nfs).foregroundStyle(SilkP.ink)
                .fixedSize()
                .offset(x: e, y: H - e - SilkP.ascent * nfs)
                .opacity(shown ? 1 : 0).offset(y: shown || reduceMotion ? 0 : 4).animation(textAnim, value: shown)
            Text("Nº 016")
                .font(.custom("Inter", size: 13).monospacedDigit()).foregroundStyle(SilkP.muted)
                .fixedSize()
                .frame(width: W - e, alignment: .trailing)
                .offset(y: H - e - SilkP.ascent * 13)
                .opacity(shown ? 1 : 0).offset(y: shown || reduceMotion ? 0 : 4).animation(textAnim, value: shown)
        }
        .frame(width: W, height: H, alignment: .topLeading)
        .clipShape(shape)
        .overlay(ring(W, H, r: L.br * u, width: 1)
            .fill(LinearGradient(stops: [.init(color: .white.opacity(0.14), location: 0), .init(color: .white.opacity(0.03), location: 0.4), .init(color: .white.opacity(0.02), location: 1)], startPoint: l160.0, endPoint: l160.1), style: FillStyle(eoFill: true))
            .allowsHitTesting(false))
        .shadow(color: .black.opacity(0.7), radius: 3, y: 2)
        .onContinuousHover { phase in
            // with a mouse or trackpad the light leans a little towards it
            switch phase {
            case .active(let p): if !reduceMotion { model.lxTarget = SilkP.lightFollow * clampD((p.x / u - L.bw / 2) / (L.bw * 300 / 720), -1, 1) }
            case .ended: model.lxTarget = 0
            }
        }
        .focusable()
        .focused($focused)
        .onKeyPress(phases: [.down, .up]) { press in
            if press.phase == .up { if press.key == .leftArrow || press.key == .rightArrow { model.keyUp() }; return .ignored }
            if press.phase == .repeat { return .handled }
            switch press.key {
            case .rightArrow: model.keyDown(1)
            case .leftArrow: model.keyDown(-1)
            case .home: model.jump(0)
            case .end: model.jump(3)
            default: return .ignored
            }
            return .handled
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Library")
    }
}

#Preview { SilkView() }
